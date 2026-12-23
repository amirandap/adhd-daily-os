-- 010_reward_prerequisites.sql
-- Idempotent prerequisite rules for a child's reward.
-- Run before deploying backend code that reads this table.
CREATE TABLE IF NOT EXISTS reward_prerequisites (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  child_id BIGINT UNSIGNED NOT NULL,
  reward_id VARCHAR(50) NOT NULL,
  task_id VARCHAR(50) NOT NULL,
  days_of_week VARCHAR(30) NOT NULL DEFAULT '1,2,3,4,5,6,7',
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_prereq_child_reward_task (child_id, reward_id, task_id),
  KEY idx_prereq_child_reward_enabled (child_id, reward_id, enabled),
  CONSTRAINT fk_prereq_reward FOREIGN KEY (reward_id) REFERENCES rewards(id) ON DELETE CASCADE,
  CONSTRAINT fk_prereq_task FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sin datos semilla: las reglas de cada familia se crean desde la app.
