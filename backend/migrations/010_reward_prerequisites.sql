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

-- Seed only the real Chichi (child_id 2); child_id 1 is demo.
INSERT INTO reward_prerequisites (child_id, reward_id, task_id, days_of_week, enabled)
SELECT 2, 'youtube-tv-30min', 'quitarse-uniforme', '1,2,3,4,5', 1
FROM DUAL
WHERE EXISTS (SELECT 1 FROM rewards WHERE id='youtube-tv-30min' AND child_id=2)
  AND EXISTS (SELECT 1 FROM tasks WHERE id='quitarse-uniforme' AND child_id=2)
  AND NOT EXISTS (
    SELECT 1 FROM reward_prerequisites
    WHERE child_id=2 AND reward_id='youtube-tv-30min' AND task_id='quitarse-uniforme'
  );

-- Record a pricing audit entry only on first application.
INSERT INTO task_price_history
  (task_id, child_id, old_coins, new_coins, reason, delta)
SELECT id, child_id, coins, 5, 'model_reset',
       ROUND((5 - coins) / NULLIF(coins, 0), 2)
FROM tasks
WHERE child_id = 2 AND id = 'comer-almuerzo' AND coins <> 5;

-- Only future completions earn the new coins. Never rewrite activity_log.
UPDATE tasks
   SET coins=5, base_coins=5, price_trend='stable',
       last_price_change=CURRENT_TIMESTAMP
 WHERE child_id=2 AND id='comer-almuerzo'
   AND (coins <> 5 OR base_coins IS NULL OR base_coins <> 5);
