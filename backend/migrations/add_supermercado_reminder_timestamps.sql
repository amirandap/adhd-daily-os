-- Migration: Add reminder tracking columns to supermercado_cycles
-- status_changed_at  → set whenever the cycle transitions to a new status
-- last_reminder_at   → updated each time a WhatsApp reminder is sent for this cycle

ALTER TABLE supermercado_cycles
  ADD COLUMN IF NOT EXISTS status_changed_at DATETIME NULL COMMENT 'Timestamp when status last changed',
  ADD COLUMN IF NOT EXISTS last_reminder_at  DATETIME NULL COMMENT 'Timestamp of last WhatsApp reminder sent';

-- Backfill: use created_at as approximate status_changed_at for existing rows
UPDATE supermercado_cycles
  SET status_changed_at = created_at
  WHERE status_changed_at IS NULL;
