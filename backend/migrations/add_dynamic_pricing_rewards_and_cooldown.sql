-- =====================================================
-- Migration: Dynamic pricing — Rewards + Cooldown + Idle boost
-- Fecha: 2026-05-14 (follow-up de add_dynamic_pricing.sql)
-- Propósito:
--   1. Aplicar el mismo algoritmo dinámico a `rewards.cost`
--      (más redenciones → más caro, menos redenciones → más barato).
--   2. Añadir cooldown: si no hay señal por X días, el precio
--      "se relaja" hacia su valor base.
--   3. Añadir idle boost: si una tarea lleva mucho sin completarse,
--      su precio sube como urgencia adicional.
-- =====================================================

-- ---------------------------------------------------------------
-- 1. Columnas nuevas en `rewards` (espejo de `tasks`)
-- ---------------------------------------------------------------
ALTER TABLE rewards
  ADD COLUMN base_cost SMALLINT UNSIGNED NULL
    COMMENT 'Valor de referencia. NULL = no inicializado, se copia de cost en el primer run',
  ADD COLUMN last_price_change TIMESTAMP NULL
    COMMENT 'Timestamp del último ajuste dinámico aplicado',
  ADD COLUMN price_trend ENUM('up', 'down', 'stable') DEFAULT 'stable'
    COMMENT 'Tendencia visible en el frontend (badge 🔺/🔻)';

-- ---------------------------------------------------------------
-- 2. Histórico de precios para rewards
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reward_price_history (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  reward_id VARCHAR(50) NOT NULL,
  child_id BIGINT UNSIGNED NOT NULL,
  old_cost SMALLINT UNSIGNED NOT NULL,
  new_cost SMALLINT UNSIGNED NOT NULL,
  reason ENUM(
    'low_completion',
    'high_completion',
    'difficult_feedback',
    'easy_feedback',
    'high_redemption',
    'low_redemption',
    'idle_boost',
    'cooldown_to_base',
    'combined',
    'no_change'
  ) NOT NULL,
  redemption_rate_7d DECIMAL(5,2) NULL COMMENT 'Redenciones por día en la ventana',
  delta DECIMAL(5,2) NULL,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  INDEX idx_reward_history (reward_id, applied_at DESC),
  INDEX idx_child_history  (child_id, applied_at DESC),

  FOREIGN KEY (reward_id) REFERENCES rewards(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  FOREIGN KEY (child_id) REFERENCES children(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- 3. Extender el ENUM `reason` de task_price_history
--    (para que las nuevas razones de cooldown/idle también se puedan
--     registrar en tareas).
-- ---------------------------------------------------------------
ALTER TABLE task_price_history
  MODIFY COLUMN reason ENUM(
    'low_completion',
    'high_completion',
    'difficult_feedback',
    'easy_feedback',
    'high_redemption',
    'low_redemption',
    'idle_boost',
    'cooldown_to_base',
    'combined',
    'no_change'
  ) NOT NULL;

-- ---------------------------------------------------------------
-- 4. Nuevas columnas de configuración (cooldown, idle, rewards)
-- ---------------------------------------------------------------
ALTER TABLE dynamic_pricing_config
  ADD COLUMN rewards_enabled BOOLEAN NOT NULL DEFAULT TRUE
    COMMENT 'Si OFF, el cron no toca los rewards de este niño',
  ADD COLUMN weight_redemption DECIMAL(3,2) NOT NULL DEFAULT 1.00
    COMMENT 'w₃: peso de la señal de redemption_rate en rewards',
  ADD COLUMN reward_threshold_low  DECIMAL(3,2) NOT NULL DEFAULT 0.10
    COMMENT 'redenciones/día por debajo del cual el precio baja',
  ADD COLUMN reward_threshold_high DECIMAL(3,2) NOT NULL DEFAULT 0.50
    COMMENT 'redenciones/día por encima del cual el precio sube',
  ADD COLUMN cooldown_days TINYINT UNSIGNED NOT NULL DEFAULT 3
    COMMENT 'Días sin cambio antes de empezar a relajar hacia base',
  ADD COLUMN cooldown_strength DECIMAL(3,2) NOT NULL DEFAULT 0.10
    COMMENT 'Fracción del gap (base − current) que se cierra cada ejecución en cooldown',
  ADD COLUMN idle_boost_after_days TINYINT UNSIGNED NOT NULL DEFAULT 5
    COMMENT 'Días sin completar una tarea antes de aplicar idle boost',
  ADD COLUMN idle_boost_strength DECIMAL(3,2) NOT NULL DEFAULT 0.05
    COMMENT 'Magnitud base del idle boost (escala log con los días)';

-- ---------------------------------------------------------------
-- 5. Inicialización: copiar cost → base_cost para rewards existentes
-- ---------------------------------------------------------------
UPDATE rewards
SET base_cost = cost
WHERE base_cost IS NULL;

-- ---------------------------------------------------------------
-- 6. Verificación
-- ---------------------------------------------------------------
SELECT 'Rewards con base_cost inicializado' AS check_1, COUNT(*) AS rows
FROM rewards WHERE base_cost IS NOT NULL;

SELECT 'Tabla reward_price_history lista' AS check_2,
       COUNT(*) AS initial_rows
FROM reward_price_history;

SELECT 'Configs con cooldown/idle/rewards' AS check_3,
       COUNT(*) AS configs_updated
FROM dynamic_pricing_config
WHERE cooldown_days IS NOT NULL;
