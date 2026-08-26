-- =====================================================
-- Migration: Modelo de constancia — reemplaza el precio dinámico por escasez
-- Fecha: 2026-08-26
--
-- PROBLEMA QUE CORRIGE
-- --------------------
-- `services/dynamicPricing.ts` trataba las tareas como un bien escaso:
--   · completion_rate < 0.30  → el precio SUBÍA  (hasta 2.0× base_coins)
--   · completion_rate > 0.80  → el precio BAJABA (hasta 0.5× base_coins)
--   · idle_boost              → +precio cuantos más días sin completarla
-- La contingencia que el sistema enseñaba, entonces, era: evitar una tarea
-- paga más que hacerla. Lo contrario de lo que se quiere para un hábito.
--
-- Los rewards tenían el espejo de eso (×1.5 por canje, ÷1.5 nocturno). En
-- rewards la dirección SÍ era correcta como control de saciación, pero deja
-- el precio impredecible durante todo el día: se apaga también y se cambia
-- por límites de canje explícitos, que ya existen (daily/weekly/global).
--
-- QUÉ HACE
-- --------
--   1. Agrega 'consistency_bonus' al ENUM de activity_log.action.
--      ⚠️  CRÍTICO: sin esto, MySQL en modo NO estricto guarda action=''
--      en silencio en vez de fallar (mismo bug que
--      fix_activity_log_action_enum_missing_apply.sql). Por eso el backend
--      NO paga el bonus si la columna de config no existe: falla cerrado.
--   2. Apaga el ajuste automático de precios (tareas y rewards).
--   3. Enciende el bonus por constancia.
--   4. Devuelve los precios ya distorsionados a su valor base, con su fila
--      de auditoría en el histórico.
--
-- REVERSIBLE: los flags son columnas, no borrados. Para volver atrás:
--   UPDATE dynamic_pricing_config SET tasks_enabled = TRUE, rewards_enabled = TRUE;
-- =====================================================

-- ---------------------------------------------------------------
-- 1. Nuevo valor en el ENUM de acciones
-- ---------------------------------------------------------------
ALTER TABLE activity_log
  MODIFY COLUMN action
    ENUM('complete','uncomplete','redeem','apply','consistency_bonus') NOT NULL;

-- ---------------------------------------------------------------
-- 2. Nuevos flags de configuración por niño
-- ---------------------------------------------------------------
ALTER TABLE dynamic_pricing_config
  ADD COLUMN IF NOT EXISTS tasks_enabled BOOLEAN NOT NULL DEFAULT FALSE
    COMMENT 'Ajuste automático del precio de TAREAS. OFF por defecto: el modelo por escasez premiaba evitarlas',
  ADD COLUMN IF NOT EXISTS consistency_bonus_enabled BOOLEAN NOT NULL DEFAULT TRUE
    COMMENT 'Paga monedas extra al completar una tarea con buena constancia en la ventana móvil',
  ADD COLUMN IF NOT EXISTS consistency_window_days TINYINT UNSIGNED NOT NULL DEFAULT 7
    COMMENT 'Tamaño de la ventana móvil de constancia, en días';

-- ---------------------------------------------------------------
-- 3. Apagar la escalada de precios en las configs existentes
--    (`enabled` se deja ON: el cron sigue vivo para futuros usos y para
--     que reloadDynamicPricingScheduler() siga teniendo filas que leer)
-- ---------------------------------------------------------------
UPDATE dynamic_pricing_config
SET tasks_enabled   = FALSE,
    rewards_enabled = FALSE;

-- ---------------------------------------------------------------
-- 4. Auditoría del reset de precios (antes de tocarlos)
--
-- OJO con el esquema REAL de este servidor (verificado 2026-08-26, no asumido):
--   · task_price_history.reason   ES un ENUM y le faltan 4 valores que el
--     código YA escribe ('idle_boost','cooldown_to_base','high_redemption',
--     'low_redemption') — `add_dynamic_pricing_rewards_and_cooldown.sql` paso 3
--     nunca llegó a correr acá. Con sql_mode=IGNORE_SPACE (no estricto) esos
--     INSERT habrían guardado '' en silencio. Hoy no hay filas corruptas, pero
--     el agujero está abierto: se cierra agregándolos.
--   · reward_price_history.reason es VARCHAR(100), NO un enum. Convertirlo a
--     ENUM truncaría a '' cualquier valor fuera de la lista, en 792 filas.
--     Se deja como está: 'model_reset' entra como string sin migración.
-- ---------------------------------------------------------------
ALTER TABLE task_price_history
  MODIFY COLUMN reason ENUM(
    'low_completion','high_completion','difficult_feedback','easy_feedback',
    'high_redemption','low_redemption','idle_boost','cooldown_to_base',
    'combined','no_change','model_reset'
  ) NOT NULL;

INSERT INTO task_price_history (task_id, child_id, old_coins, new_coins, reason, delta)
SELECT id, child_id, coins, base_coins, 'model_reset',
       -- CAST obligatorio: ambas columnas son UNSIGNED y en las tareas
       -- infladas base_coins < coins, así que la resta hace underflow.
       (CAST(base_coins AS SIGNED) - CAST(coins AS SIGNED)) / NULLIF(coins, 0)
FROM tasks
WHERE base_coins IS NOT NULL AND base_coins <> coins;

INSERT INTO reward_price_history (reward_id, child_id, old_cost, new_cost, reason, delta)
SELECT id, child_id, cost, base_cost, 'model_reset',
       (CAST(base_cost AS SIGNED) - CAST(cost AS SIGNED)) / NULLIF(cost, 0)
FROM rewards
WHERE base_cost IS NOT NULL AND base_cost <> cost;

-- ---------------------------------------------------------------
-- 5. Devolver los precios distorsionados a su base
-- ---------------------------------------------------------------
UPDATE tasks
SET coins = base_coins, price_trend = 'stable', last_price_change = NOW()
WHERE base_coins IS NOT NULL AND base_coins <> coins;

UPDATE rewards
SET cost = base_cost, price_trend = 'stable', last_price_change = NOW()
WHERE base_cost IS NOT NULL AND base_cost <> cost;

-- ---------------------------------------------------------------
-- 6. Verificación
-- ---------------------------------------------------------------
SELECT 'ENUM de action incluye consistency_bonus' AS check_1,
       COLUMN_TYPE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'activity_log' AND COLUMN_NAME = 'action';

SELECT 'Configs con escalada apagada' AS check_2, COUNT(*) AS configs
FROM dynamic_pricing_config
WHERE tasks_enabled = FALSE AND rewards_enabled = FALSE;

SELECT 'Tareas fuera de su precio base (debe ser 0)' AS check_3, COUNT(*) AS fuera_de_base
FROM tasks WHERE base_coins IS NOT NULL AND coins <> base_coins;

SELECT 'Premios fuera de su precio base (debe ser 0)' AS check_4, COUNT(*) AS fuera_de_base
FROM rewards WHERE base_cost IS NOT NULL AND cost <> base_cost;
