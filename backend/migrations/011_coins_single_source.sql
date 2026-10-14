-- 011_coins_single_source.sql
-- CRITICAL: run under account with TRIGGER and CREATE VIEW privileges,
-- after DB backup and with a maintenance window. MariaDB DDL is non-transactional.
-- Only activity_log is authoritative for coin balances.
-- child_stats retains legacy statistics, but total_coins is DEPRECATED.
-- No historical balances are rewritten and no accounting entries are inserted.

-- v_parent_dashboard previously read a divergent total_coins column.
-- An aggregated ledger subquery retains the existing view's interface.
CREATE OR REPLACE VIEW v_parent_dashboard AS
SELECT
  u.id AS user_id,
  u.name AS parent_name,
  c.id AS child_id,
  c.name AS child_name,
  c.nickname AS child_nickname,
  COALESCE(balance.ledger_coins, 0) AS total_coins,
  cs.tasks_completed,
  cs.rewards_redeemed,
  cs.level,
  cs.current_streak,
  cs.best_streak,
  cs.last_activity_date
FROM users u
INNER JOIN children c ON u.id = c.user_id
LEFT JOIN child_stats cs ON cs.child_id = c.id
LEFT JOIN (
  SELECT child_id, SUM(coins_change) AS ledger_coins
  FROM activity_log
  GROUP BY child_id
) balance ON balance.child_id = c.id
WHERE c.active = TRUE;

-- Retain existing trigger functionality for other legacy counters.
-- Stop writing total_coins on inserts: a snapshot updated by only three
-- activity types cannot reflect manual adjustments, refunded/deleted rows,
-- consistency bonuses, or old historical actions.
DELIMITER //

DROP TRIGGER IF EXISTS trg_after_task_complete//
CREATE TRIGGER trg_after_task_complete
AFTER INSERT ON activity_log
FOR EACH ROW
BEGIN
  IF NEW.type = 'task' AND NEW.action = 'complete' THEN
    UPDATE child_stats
    SET tasks_completed = tasks_completed + 1,
        experience_points = experience_points + NEW.coins_change,
        last_activity_date = DATE(NEW.timestamp)
    WHERE child_id = NEW.child_id;

    UPDATE child_stats
    SET level = FLOOR(experience_points / 100) + 1
    WHERE child_id = NEW.child_id;

    UPDATE child_stats cs
    SET current_streak = CASE
          WHEN last_activity_date = DATE_SUB(DATE(NEW.timestamp), INTERVAL 1 DAY)
            THEN current_streak + 1
          WHEN last_activity_date = DATE(NEW.timestamp)
            THEN current_streak
          ELSE 1
        END,
        best_streak = GREATEST(best_streak, current_streak)
    WHERE cs.child_id = NEW.child_id;
  END IF;
END//

DROP TRIGGER IF EXISTS trg_after_task_uncomplete//
CREATE TRIGGER trg_after_task_uncomplete
AFTER INSERT ON activity_log
FOR EACH ROW
BEGIN
  IF NEW.type = 'task' AND NEW.action = 'uncomplete' THEN
    UPDATE child_stats
    SET tasks_completed = GREATEST(0, tasks_completed - 1),
        experience_points = GREATEST(0, experience_points + NEW.coins_change),
        last_activity_date = DATE(NEW.timestamp)
    WHERE child_id = NEW.child_id;

    UPDATE child_stats
    SET level = FLOOR(experience_points / 100) + 1
    WHERE child_id = NEW.child_id;
  END IF;
END//

DROP TRIGGER IF EXISTS trg_after_reward_redeem//
CREATE TRIGGER trg_after_reward_redeem
AFTER INSERT ON activity_log
FOR EACH ROW
BEGIN
  IF NEW.type = 'reward' AND NEW.action = 'redeem' THEN
    UPDATE child_stats
    SET rewards_redeemed = rewards_redeemed + 1,
        last_activity_date = DATE(NEW.timestamp)
    WHERE child_id = NEW.child_id;
  END IF;
END//

DELIMITER ;

-- Verify without changing data:
-- SELECT child_id, SUM(coins_change) FROM activity_log GROUP BY child_id;
-- SELECT child_id,total_coins FROM v_parent_dashboard WHERE child_id=2;
-- SELECT child_id,total_coins FROM child_stats WHERE child_id=2;
-- Last query may remain stale (deprecated); never use it to authorize purchases.
