-- 018_reward_price_history_created_at.sql
-- Normaliza reward_price_history: el código (prune + GET /settings/pricing) usa
-- `created_at`, que es lo que existe en producción. Reemplaza el CREATE TABLE
-- que antes corría al arrancar el scheduler (jobs/dailyPriceAdjustment.ts).
-- Idempotente: crea la tabla si falta y renombra applied_at -> created_at si aplica.

CREATE TABLE IF NOT EXISTS reward_price_history (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  reward_id VARCHAR(50) NOT NULL,
  child_id BIGINT UNSIGNED NOT NULL,
  old_cost SMALLINT UNSIGNED NOT NULL,
  new_cost SMALLINT UNSIGNED NOT NULL,
  reason VARCHAR(100) NOT NULL,
  redemption_rate_7d DECIMAL(5,2) NULL,
  delta DECIMAL(5,2) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_reward_history (reward_id, created_at),
  INDEX idx_child_history (child_id, created_at)
);

SET @has_applied := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reward_price_history' AND COLUMN_NAME = 'applied_at');
SET @sql := IF(@has_applied > 0,
  'ALTER TABLE reward_price_history CHANGE COLUMN applied_at created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
