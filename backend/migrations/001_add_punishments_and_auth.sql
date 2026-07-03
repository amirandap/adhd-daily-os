-- ============================================
-- PUNISHMENTS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS punishments (
  id VARCHAR(36) PRIMARY KEY,
  child_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(255) NOT NULL,
  emoji VARCHAR(10) NOT NULL DEFAULT '⚠️',
  cost INT NOT NULL DEFAULT 5,
  description TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (child_id) REFERENCES children(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT IGNORE INTO punishments (id, child_id, name, emoji, cost, description, display_order) VALUES
('punishment-bad-words', 1, 'Malas palabras', '🤬', 5, 'Decir palabras inapropiadas', 1),
('punishment-yelling', 1, 'Gritar', '📣', 3, 'Gritar en casa', 2),
('punishment-insult', 1, 'Insultar', '👊', 8, 'Insultar a alguien', 3),
('punishment-repeat', 1, 'Repetir lo mismo', '🔁', 2, 'Repetir la misma cosa insistentemente', 4),
('punishment-lying', 1, 'Mentir', '🤥', 10, 'Decir mentiras', 5),
('punishment-slam', 1, 'Portazo', '💥', 4, 'Dar portazos', 6);

-- ============================================
-- UPDATE activity_log FOR PUNISHMENTS
-- ============================================
ALTER TABLE activity_log
  ADD COLUMN IF NOT EXISTS punishment_id VARCHAR(36) DEFAULT NULL AFTER reward_id,
  ADD COLUMN IF NOT EXISTS punishment_name VARCHAR(255) DEFAULT NULL AFTER reward_name;

ALTER TABLE activity_log MODIFY COLUMN type ENUM('task', 'reward', 'punishment') NOT NULL;

-- ============================================
-- USERS TABLE (for login / multi-tenant)
-- ============================================
CREATE TABLE IF NOT EXISTS users (
  id INT PRIMARY KEY AUTO_INCREMENT,
  child_id BIGINT UNSIGNED DEFAULT NULL COMMENT 'NULL for parent users',
  name VARCHAR(100) NOT NULL,
  role ENUM('child', 'parent') NOT NULL,
  pin_hash VARCHAR(255) NOT NULL COMMENT 'bcrypt hash of 4-digit PIN',
  avatar_emoji VARCHAR(10) NOT NULL DEFAULT '👤',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (child_id) REFERENCES children(id) ON DELETE SET NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
