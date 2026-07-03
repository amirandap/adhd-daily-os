-- Migration: 005_per_org_whatsapp_toggle.sql
-- The WhatsApp reminder on/off switch (GET/PUT /api/supermercado/stages/scheduler-config)
-- was a single process-wide in-memory flag — any organization's admin toggling it
-- off silently disabled WhatsApp reminders for every other organization on the
-- deployment too. Move it into a per-organization column so it matches the rest
-- of the scheduler, which already runs its reminder checks per-organization
-- (see services/scheduler.ts's getActiveOrganizationIds/runReminderCheckForOrg).
ALTER TABLE `organization` ADD COLUMN IF NOT EXISTS `whatsapp_enabled` BOOLEAN NOT NULL DEFAULT FALSE;
