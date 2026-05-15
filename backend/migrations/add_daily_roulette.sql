-- =====================================================
-- Migration: Daily Roulette
-- Adds the table that tracks the daily incentive task chosen
-- by the roulette feature, along with completion bonus state.
-- =====================================================

CREATE TABLE IF NOT EXISTS daily_roulette (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  child_id      BIGINT UNSIGNED NOT NULL,
  task_id       VARCHAR(50) NOT NULL,
  date          DATE NOT NULL,
  spun_at       TIMESTAMP NULL DEFAULT NULL,
  completed_at  TIMESTAMP NULL DEFAULT NULL,
  multiplier    TINYINT UNSIGNED NOT NULL DEFAULT 3,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  UNIQUE KEY uq_child_date (child_id, date),
  INDEX idx_child_date (child_id, date),
  INDEX idx_task_id (task_id),

  CONSTRAINT fk_daily_roulette_child FOREIGN KEY (child_id)
    REFERENCES children(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  CONSTRAINT fk_daily_roulette_task FOREIGN KEY (task_id)
    REFERENCES tasks(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
