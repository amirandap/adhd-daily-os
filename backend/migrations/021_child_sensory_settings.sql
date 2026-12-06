-- =====================================================
-- Migration: Perfil sensorial por niña ("control sensorial")
-- Fecha: 2026-12-06
-- Propósito: El padre elige cuánta estimulación tiene la app (nivel calmo /
--            normal / festivo + interruptores de sonido, confetti,
--            animaciones de celebración, vibración y texto grande).
-- Se guarda como JSON en task_settings (misma tabla por-niña que
-- timeline_rescroll_seconds). NULL = defaults ('normal'); el backend tolera
-- que la columna no exista (devuelve defaults).
-- Aditiva y nullable: no cambia filas existentes.
-- =====================================================

ALTER TABLE task_settings
  ADD COLUMN IF NOT EXISTS sensory_settings TEXT NULL DEFAULT NULL
    COMMENT 'JSON del perfil sensorial: {level, sounds, confetti, celebrations, haptics, largeText}';

-- Verificación
SELECT COLUMN_NAME, COLUMN_TYPE FROM information_schema.columns
 WHERE table_schema = DATABASE() AND table_name = 'task_settings' AND column_name = 'sensory_settings';
