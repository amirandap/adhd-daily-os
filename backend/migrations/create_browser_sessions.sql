-- Tabla para almacenar sesiones de navegador con dimensiones de pantalla
-- Permite debugear diferencias visuales entre dispositivos (tablet, desktop, etc.)

CREATE TABLE IF NOT EXISTS browser_sessions (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  fingerprint   VARCHAR(64)  NOT NULL UNIQUE,  -- hash único por navegador
  user_agent    TEXT,
  -- Dimensiones de pantalla física
  screen_width  INT,
  screen_height INT,
  -- Viewport (ventana del navegador)
  viewport_width  INT,
  viewport_height INT,
  -- Device pixel ratio (retina, etc.)
  device_pixel_ratio DECIMAL(4,2),
  -- Orientación
  orientation   VARCHAR(20),  -- 'portrait' | 'landscape'
  -- Touch support
  touch_support TINYINT(1) DEFAULT 0,
  max_touch_points INT DEFAULT 0,
  -- Nombre descriptivo (manual, para identificar: "Tablet sala", "PC papá")
  label         VARCHAR(100),
  -- Timestamps
  first_seen_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- Contador de visitas
  visit_count   INT          NOT NULL DEFAULT 1,

  INDEX idx_fingerprint (fingerprint),
  INDEX idx_last_seen (last_seen_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
