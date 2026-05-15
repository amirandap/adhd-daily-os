-- =====================================================
-- Migration: Algoritmo de precios dinámicos diarios
-- Fecha: 2026-05-14
-- Propósito: Permitir que el valor en monedas (🪙) de cada tarea
--            se ajuste automáticamente cada día según el historial
--            de completaciones y feedback de dificultad.
--
-- Cambios:
--   1. tasks       → +base_coins, +last_price_change, +price_trend
--   2. task_price_history     (auditoría de cada cambio de precio)
--   3. dynamic_pricing_config (parámetros del algoritmo por niño,
--                              incluye la hora del cron)
-- =====================================================

-- ---------------------------------------------------------------
-- 1. Columnas nuevas en `tasks`
-- ---------------------------------------------------------------
ALTER TABLE tasks
  ADD COLUMN base_coins SMALLINT UNSIGNED NULL
    COMMENT 'Valor de referencia. NULL = no inicializado, se copia de coins en el primer run',
  ADD COLUMN last_price_change TIMESTAMP NULL
    COMMENT 'Timestamp del último ajuste dinámico aplicado',
  ADD COLUMN price_trend ENUM('up', 'down', 'stable') DEFAULT 'stable'
    COMMENT 'Tendencia visible en el frontend (badge 🔺/🔻)';

-- ---------------------------------------------------------------
-- 2. Historial de cambios de precio
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS task_price_history (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  task_id VARCHAR(50) NOT NULL,
  child_id BIGINT UNSIGNED NOT NULL,
  old_coins SMALLINT UNSIGNED NOT NULL,
  new_coins SMALLINT UNSIGNED NOT NULL,
  reason ENUM(
    'low_completion',
    'high_completion',
    'difficult_feedback',
    'easy_feedback',
    'combined',
    'no_change'
  ) NOT NULL,
  completion_rate_7d DECIMAL(5,2) NULL COMMENT '0.00 – 1.00',
  avg_difficulty DECIMAL(3,2) NULL COMMENT '-1.00 (angry) … +1.00 (happy)',
  delta DECIMAL(5,2) NULL COMMENT 'Variación normalizada aplicada',
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  INDEX idx_task_history (task_id, applied_at DESC),
  INDEX idx_child_history (child_id, applied_at DESC),

  FOREIGN KEY (task_id) REFERENCES tasks(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  FOREIGN KEY (child_id) REFERENCES children(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- 3. Configuración del algoritmo (fine-tuning por padre/niño)
--
--    Una fila por niño. Si no existe, el job usa los defaults
--    definidos en dynamicPricing.ts (DEFAULT_CONFIG).
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS dynamic_pricing_config (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  child_id BIGINT UNSIGNED NOT NULL UNIQUE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE
    COMMENT 'Si está apagado, el cron no toca las tareas de este niño',

  -- Ventana histórica
  lookback_days TINYINT UNSIGNED NOT NULL DEFAULT 7,

  -- Pesos del algoritmo (deben sumar ~1.0)
  weight_completion DECIMAL(3,2) NOT NULL DEFAULT 0.70
    COMMENT 'w1: peso del completion_rate',
  weight_difficulty DECIMAL(3,2) NOT NULL DEFAULT 0.30
    COMMENT 'w2: peso del feedback de dificultad',

  -- Umbrales de completion_rate
  completion_threshold_low  DECIMAL(3,2) NOT NULL DEFAULT 0.30
    COMMENT 'Por debajo → sube precio',
  completion_threshold_high DECIMAL(3,2) NOT NULL DEFAULT 0.80
    COMMENT 'Por encima → baja precio',

  -- Límites de seguridad
  min_multiplier   DECIMAL(3,2) NOT NULL DEFAULT 0.50
    COMMENT 'Piso: no baja más del 50% de base_coins',
  max_multiplier   DECIMAL(3,2) NOT NULL DEFAULT 2.00
    COMMENT 'Techo: no sube más del 200% de base_coins',
  max_daily_change DECIMAL(3,2) NOT NULL DEFAULT 0.20
    COMMENT 'Cambio máximo por ejecución (±20%)',

  -- Programación del cron
  cron_expression VARCHAR(50) NOT NULL DEFAULT '0 0 * * *'
    COMMENT 'Por defecto medianoche. Ej: "0 3 * * *" para las 3 AM',
  cron_timezone   VARCHAR(64) NOT NULL DEFAULT 'America/Santo_Domingo',

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  FOREIGN KEY (child_id) REFERENCES children(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- 4. Inicialización: copiar coins → base_coins para tareas existentes
-- ---------------------------------------------------------------
UPDATE tasks
SET base_coins = coins
WHERE base_coins IS NULL;

-- ---------------------------------------------------------------
-- 5. Seed: configuración default para todos los niños existentes
-- ---------------------------------------------------------------
INSERT INTO dynamic_pricing_config (child_id)
SELECT c.id
FROM children c
WHERE NOT EXISTS (
  SELECT 1 FROM dynamic_pricing_config dpc WHERE dpc.child_id = c.id
);

-- ---------------------------------------------------------------
-- 6. Verificación
-- ---------------------------------------------------------------
SELECT 'Tasks con base_coins inicializado' AS check_1, COUNT(*) AS rows
FROM tasks WHERE base_coins IS NOT NULL;

SELECT 'Configs creadas' AS check_2, COUNT(*) AS rows
FROM dynamic_pricing_config;

SELECT 'Tabla task_price_history lista' AS check_3,
       COUNT(*) AS initial_rows
FROM task_price_history;
