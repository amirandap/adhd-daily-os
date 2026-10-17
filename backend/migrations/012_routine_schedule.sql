-- 012_routine_schedule.sql — Run explicitly before enabling scheduled routines.
-- No seed data: families keep their existing app until a parent saves/enables a plan.
-- Blocks are JSON to retain a single authoritative, revisioned linear sequence.
-- Application validation additionally checks each block, child task ownership,
-- time_slot categories, ISO weekdays, time zones and strictly increasing times.
CREATE TABLE IF NOT EXISTS routine_schedules (
  child_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  enabled TINYINT(1) NOT NULL DEFAULT 0,
  name VARCHAR(120) NOT NULL,
  time_zone VARCHAR(100) NOT NULL DEFAULT 'America/Santo_Domingo',
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  blocks JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_routine_child FOREIGN KEY (child_id) REFERENCES children(id) ON DELETE CASCADE,
  CONSTRAINT chk_routine_enabled CHECK (enabled IN (0,1)),
  CONSTRAINT chk_routine_revision CHECK (revision >= 1),
  CONSTRAINT chk_routine_blocks CHECK (JSON_VALID(blocks) AND JSON_TYPE(blocks)='ARRAY' AND JSON_LENGTH(blocks)<=100),
  CONSTRAINT chk_routine_enabled_blocks CHECK (enabled=0 OR JSON_LENGTH(blocks)>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Revision scoping means changing a plan never reuses an unrelated shop visit.
-- A local date (in the schedule zone) isolates the day's progress across UTC midnight.
CREATE TABLE IF NOT EXISTS routine_block_progress (
  child_id BIGINT UNSIGNED NOT NULL,
  local_date DATE NOT NULL,
  schedule_revision INT UNSIGNED NOT NULL,
  block_id VARCHAR(100) NOT NULL,
  action ENUM('visited','skipped') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (child_id, local_date, schedule_revision, block_id),
  CONSTRAINT fk_routine_progress_child FOREIGN KEY (child_id) REFERENCES routine_schedules(child_id) ON DELETE CASCADE,
  CONSTRAINT chk_routine_progress_revision CHECK (schedule_revision >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
