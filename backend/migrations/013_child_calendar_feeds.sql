-- 013_child_calendar_feeds.sql — URL iCal (pública o secreta) por niño.
-- La descarga se hace en el servidor: el navegador no puede leer calendar.google.com por CORS.
-- feed_url puede ser una dirección secreta (cualquiera con ella ve el calendario): nunca se
-- devuelve completa por la API ni se escribe en logs.
CREATE TABLE IF NOT EXISTS child_calendar_feeds (
  child_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  feed_url VARCHAR(2048) NOT NULL,
  last_synced_at TIMESTAMP NULL DEFAULT NULL,
  last_error VARCHAR(255) NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_calendar_feed_child FOREIGN KEY (child_id) REFERENCES children(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
