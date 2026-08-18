-- =====================================================
-- Migration: Flag por niño para forzar la hora máxima (endTime)
--            de las tareas.
-- Fecha: 2026-08-18
-- Propósito: Antes, endTime bloqueaba completar una tarea vencida
--            para todos, sin forma de desactivarlo salvo tocando
--            código. Ahora es un toggle en DB, apagado por defecto
--            (endTime deja de bloquear), prendible desde el panel
--            de admin sin redeploy.
-- =====================================================

CREATE TABLE IF NOT EXISTS task_settings (
  child_id BIGINT UNSIGNED PRIMARY KEY,
  enforce_task_deadline BOOLEAN NOT NULL DEFAULT FALSE
    COMMENT 'Si está prendido, endTime bloquea completar la tarea vencida',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  FOREIGN KEY (child_id) REFERENCES children(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Verificación
SELECT 'Tabla task_settings lista' AS check_1, COUNT(*) AS row_count FROM task_settings;
