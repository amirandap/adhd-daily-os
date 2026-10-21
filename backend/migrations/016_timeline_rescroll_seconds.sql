-- =====================================================
-- Migration: Segundos de inactividad antes de que el timeline vuelva
--            solo a la próxima tarea (pantalla de pared / iframe de HA).
-- Fecha: 2026-10-20
-- Propósito: El re-scroll era fijo (cada 60 s, aunque alguien estuviera
--            moviendo la vista). Ahora espera N segundos SIN interacción
--            y N se configura desde el panel de admin (pestaña Config).
-- Aditiva: DEFAULT 60, no cambia el comportamiento de filas existentes.
-- =====================================================

ALTER TABLE task_settings
  ADD COLUMN IF NOT EXISTS timeline_rescroll_seconds INT UNSIGNED NOT NULL DEFAULT 60
    COMMENT 'Segundos sin interacción antes de re-centrar el timeline en la próxima tarea';

-- Verificación
SELECT COLUMN_NAME, COLUMN_DEFAULT FROM information_schema.columns
 WHERE table_schema = DATABASE() AND table_name = 'task_settings' AND column_name = 'timeline_rescroll_seconds';
