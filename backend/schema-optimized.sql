-- =====================================================
-- ChichiRutinas - MySQL Schema OPTIMIZADO
-- Versión 2.0 - Normalizado y optimizado
-- =====================================================

CREATE DATABASE IF NOT EXISTS chichirutinas_db 
  CHARACTER SET utf8mb4 
  COLLATE utf8mb4_unicode_ci;

USE chichirutinas_db;

-- =====================================================
-- MULTI-TENANT: Usuarios y Niños
-- =====================================================

-- Tabla de usuarios/padres
CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  email VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  password_hash VARCHAR(255),              -- Para autenticación futura
  role ENUM('parent', 'admin') DEFAULT 'parent',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  
  INDEX idx_email (email),
  INDEX idx_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabla de niños (children profiles)
CREATE TABLE IF NOT EXISTS children (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  nickname VARCHAR(50),
  birthdate DATE,
  avatar_emoji VARCHAR(12) DEFAULT '👦',
  active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  
  FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  
  INDEX idx_user_id (user_id),
  INDEX idx_active (active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- 1. Categories (Unificada y normalizada)
-- =====================================================
CREATE TABLE IF NOT EXISTS categories (
  id VARCHAR(50) PRIMARY KEY,              -- Optimizado: Airtable IDs ~18 chars
  name VARCHAR(100) NOT NULL,              -- Optimizado: nombres cortos
  emoji VARCHAR(12) NOT NULL,              -- Optimizado: emojis máx 4 bytes UTF-8
  type ENUM('skill', 'task_type', 'reward_type', 'time_slot') NOT NULL,
  applicable_to ENUM('tasks', 'rewards', 'both') NOT NULL,
  order_index SMALLINT UNSIGNED DEFAULT 0, -- Optimizado: SMALLINT suficiente (0-65535)
  metadata JSON,                           -- Optimizado: JSON nativo en vez de TEXT
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  
  -- Índices optimizados
  INDEX idx_type_applicable (type, applicable_to), -- Compuesto para queries frecuentes
  INDEX idx_order (order_index)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- 2. Tasks (Tareas diarias - Normalizada + MULTI-TENANT)
-- =====================================================
CREATE TABLE IF NOT EXISTS tasks (
  id VARCHAR(50) PRIMARY KEY,
  child_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  skill_id VARCHAR(50),
  task_type_id VARCHAR(50),
  coins SMALLINT UNSIGNED NOT NULL,
  emoji VARCHAR(12) NOT NULL,
  start_time TIME,
  end_time TIME,
  bonus_time SMALLINT UNSIGNED,
  is_shared BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  
  CONSTRAINT chk_time_window CHECK (
    (start_time IS NULL AND end_time IS NULL) OR 
    (start_time IS NOT NULL AND end_time IS NOT NULL AND end_time > start_time)
  ),
  CONSTRAINT chk_bonus_time CHECK (bonus_time IS NULL OR bonus_time > 0),
  
  INDEX idx_child_id (child_id),
  INDEX idx_child_type (child_id, task_type_id),
  INDEX idx_child_coins (child_id, coins DESC),
  INDEX idx_time_window (start_time, end_time),
  INDEX idx_shared (is_shared),
  
  FOREIGN KEY (child_id) REFERENCES children(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  FOREIGN KEY (skill_id) REFERENCES categories(id) 
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  FOREIGN KEY (task_type_id) REFERENCES categories(id)
    ON DELETE RESTRICT
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- 3. Rewards (Recompensas - Normalizada + MULTI-TENANT)
-- =====================================================
CREATE TABLE IF NOT EXISTS rewards (
  id VARCHAR(50) PRIMARY KEY,
  child_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(150) NOT NULL,
  reward_type_id VARCHAR(50),
  time_slot_id VARCHAR(50),
  cost SMALLINT UNSIGNED NOT NULL,
  emoji VARCHAR(12) NOT NULL,
  ha_action JSON,
  is_shared BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  
  CONSTRAINT chk_cost CHECK (cost > 0),
  
  INDEX idx_child_id (child_id),
  INDEX idx_child_cost (child_id, cost DESC),
  INDEX idx_child_type (child_id, reward_type_id),
  INDEX idx_time_slot (time_slot_id),
  INDEX idx_shared (is_shared),
  
  FOREIGN KEY (child_id) REFERENCES children(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  FOREIGN KEY (reward_type_id) REFERENCES categories(id) 
    ON DELETE RESTRICT 
    ON UPDATE CASCADE,
  FOREIGN KEY (time_slot_id) REFERENCES categories(id) 
    ON DELETE RESTRICT 
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- 4. Activity Log (Timeline - NORMALIZADA + MULTI-TENANT)
-- =====================================================
CREATE TABLE IF NOT EXISTS activity_log (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  child_id BIGINT UNSIGNED NOT NULL,
  type ENUM('task', 'reward') NOT NULL,
  action ENUM('complete', 'uncomplete', 'redeem') NOT NULL,
  task_id VARCHAR(50),
  reward_id VARCHAR(50),
  task_name VARCHAR(150),
  reward_name VARCHAR(150),
  coins_change INT NOT NULL,
  difficulty_feedback ENUM('angry', 'neutral', 'happy'),
  timestamp TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  
  INDEX idx_child_timestamp (child_id, timestamp DESC),
  INDEX idx_child_type_timestamp (child_id, type, timestamp DESC),
  INDEX idx_timestamp (timestamp DESC),
  INDEX idx_task_timestamp (task_id, timestamp DESC),
  INDEX idx_reward_timestamp (reward_id, timestamp DESC),
  
  FOREIGN KEY (child_id) REFERENCES children(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  FOREIGN KEY (task_id) REFERENCES tasks(id)
    ON DELETE SET NULL
    ON UPDATE CASCADE,
  FOREIGN KEY (reward_id) REFERENCES rewards(id)
    ON DELETE SET NULL
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- 5. Child Stats (Por niño - MULTI-TENANT)
-- =====================================================
CREATE TABLE IF NOT EXISTS child_stats (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  child_id BIGINT UNSIGNED UNIQUE NOT NULL,   -- Un stat por niño
  total_coins INT NOT NULL DEFAULT 0,         -- INT para contadores grandes
  tasks_completed INT UNSIGNED NOT NULL DEFAULT 0,
  rewards_redeemed INT UNSIGNED NOT NULL DEFAULT 0,
  current_streak SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  best_streak SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  last_activity_date DATE,                    -- Para calcular streak
  level SMALLINT UNSIGNED NOT NULL DEFAULT 1, -- Gamificación: nivel del niño
  experience_points INT UNSIGNED NOT NULL DEFAULT 0, -- XP para subir nivel
  last_updated TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  
  -- Constraints
  CONSTRAINT chk_total_coins CHECK (total_coins >= 0),
  CONSTRAINT chk_tasks_completed CHECK (tasks_completed >= 0),
  CONSTRAINT chk_current_streak CHECK (current_streak >= 0),
  CONSTRAINT chk_level CHECK (level >= 1),
  
  -- Índices
  INDEX idx_child_id (child_id),
  INDEX idx_level (level DESC),
  INDEX idx_coins (total_coins DESC),
  
  -- Foreign Key
  FOREIGN KEY (child_id) REFERENCES children(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- VIEWS (Vistas desnormalizadas para queries comunes)
-- =====================================================

-- Vista de activity log con toda la info denormalizada
CREATE OR REPLACE VIEW v_activity_log_detail AS
SELECT 
  al.id,
  al.child_id,
  c.name as child_name,
  c.nickname as child_nickname,
  al.type,
  al.action,
  al.task_id,
  al.reward_id,
  COALESCE(al.task_name, t.name) as name,
  CASE 
    WHEN al.type = 'task' THEN t.emoji
    WHEN al.type = 'reward' THEN r.emoji
  END as emoji,
  al.coins_change,
  al.difficulty_feedback,
  al.timestamp,
  al.created_at
FROM activity_log al
INNER JOIN children c ON al.child_id = c.id
LEFT JOIN tasks t ON al.task_id = t.id
LEFT JOIN rewards r ON al.reward_id = r.id;

-- Vista de tasks con nombres de categorías y child info
CREATE OR REPLACE VIEW v_tasks_detail AS
SELECT 
  t.*,
  c.name as child_name,
  c.nickname as child_nickname,
  cs.name as skill_name,
  cs.emoji as skill_emoji,
  ct.name as task_type_name,
  ct.emoji as task_type_emoji
FROM tasks t
INNER JOIN children c ON t.child_id = c.id
LEFT JOIN categories cs ON t.skill_id = cs.id
LEFT JOIN categories ct ON t.task_type_id = ct.id;

-- Vista de rewards con nombres de categorías y child info
CREATE OR REPLACE VIEW v_rewards_detail AS
SELECT 
  r.*,
  c.name as child_name,
  c.nickname as child_nickname,
  cr.name as reward_type_name,
  cr.emoji as reward_type_emoji,
  ct.name as time_slot_name,
  ct.emoji as time_slot_emoji
FROM rewards r
INNER JOIN children c ON r.child_id = c.id
LEFT JOIN categories cr ON r.reward_type_id = cr.id
LEFT JOIN categories ct ON r.time_slot_id = ct.id;

-- Vista dashboard del padre (todos sus hijos)
CREATE OR REPLACE VIEW v_parent_dashboard AS
SELECT 
  u.id as user_id,
  u.name as parent_name,
  c.id as child_id,
  c.name as child_name,
  c.nickname as child_nickname,
  cs.total_coins,
  cs.tasks_completed,
  cs.rewards_redeemed,
  cs.level,
  cs.current_streak,
  cs.best_streak,
  cs.last_activity_date
FROM users u
INNER JOIN children c ON u.id = c.user_id
LEFT JOIN child_stats cs ON c.id = cs.child_id
WHERE c.active = TRUE;

-- =====================================================
-- TRIGGERS MULTI-TENANT (Auto-actualización de child_stats)
-- =====================================================

DELIMITER //

-- Trigger: Crear stats automáticamente al crear un niño
CREATE TRIGGER trg_after_child_insert
AFTER INSERT ON children
FOR EACH ROW
BEGIN
  INSERT INTO child_stats (child_id, total_coins, tasks_completed, rewards_redeemed, current_streak, level)
  VALUES (NEW.id, 0, 0, 0, 0, 1);
END//

-- Trigger: Actualizar stats al completar tarea
CREATE TRIGGER trg_after_task_complete
AFTER INSERT ON activity_log
FOR EACH ROW
BEGIN
  IF NEW.type = 'task' AND NEW.action = 'complete' THEN
    -- Actualizar stats
    UPDATE child_stats 
    SET 
      tasks_completed = tasks_completed + 1,
      total_coins = total_coins + NEW.coins_change,
      experience_points = experience_points + NEW.coins_change, -- XP = coins
      last_activity_date = DATE(NEW.timestamp)
    WHERE child_id = NEW.child_id;
    
    -- Calcular nuevo nivel (cada 100 XP = 1 nivel)
    UPDATE child_stats
    SET level = FLOOR(experience_points / 100) + 1
    WHERE child_id = NEW.child_id;
    
    -- Actualizar streak (si es actividad consecutiva)
    UPDATE child_stats cs
    SET 
      current_streak = CASE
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

-- Trigger: Revertir stats al descompletar tarea
CREATE TRIGGER trg_after_task_uncomplete
AFTER INSERT ON activity_log
FOR EACH ROW
BEGIN
  IF NEW.type = 'task' AND NEW.action = 'uncomplete' THEN
    UPDATE child_stats 
    SET 
      tasks_completed = GREATEST(0, tasks_completed - 1),
      total_coins = GREATEST(0, total_coins + NEW.coins_change),
      experience_points = GREATEST(0, experience_points + NEW.coins_change),
      last_activity_date = DATE(NEW.timestamp)
    WHERE child_id = NEW.child_id;
    
    -- Recalcular nivel
    UPDATE child_stats
    SET level = FLOOR(experience_points / 100) + 1
    WHERE child_id = NEW.child_id;
  END IF;
END//

-- Trigger: Actualizar coins al canjear reward
CREATE TRIGGER trg_after_reward_redeem
AFTER INSERT ON activity_log
FOR EACH ROW
BEGIN
  IF NEW.type = 'reward' AND NEW.action = 'redeem' THEN
    UPDATE child_stats 
    SET 
      rewards_redeemed = rewards_redeemed + 1,
      total_coins = GREATEST(0, total_coins + NEW.coins_change),
      last_activity_date = DATE(NEW.timestamp)
    WHERE child_id = NEW.child_id;
  END IF;
END//

DELIMITER ;

-- =====================================================
-- DATOS INICIALES (Demo user para desarrollo)
-- =====================================================

-- Usuario de prueba (desarrollo)
INSERT INTO users (id, email, name, role) VALUES
(1, 'demo@chichirutinas.com', 'Demo Parent', 'parent')
ON DUPLICATE KEY UPDATE email=email;

-- Niño de prueba (desarrollo)
INSERT INTO children (id, user_id, name, nickname, birthdate, avatar_emoji, active) VALUES
(1, 1, 'Demo Child', 'Chichi', '2018-05-15', '👧', TRUE)
ON DUPLICATE KEY UPDATE name=name;

-- ✅ Schema multi-tenant completado
-- Las tablas child_stats se crean automáticamente por trigger


