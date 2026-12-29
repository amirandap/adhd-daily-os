/**
 * GET  /api/supermercado/stages        — list all stages
 * PUT  /api/supermercado/stages/:name  — update a stage by name
 *
 * Allows editing WhatsApp group, phone tag, timing and message templates
 * without rebuilding the backend.
 */

import { Router, Request, Response } from 'express';
import { pool } from '../services/mysql.js';

import { logger } from '../utils/logger.js';
const router = Router();

// ─── GET /stages ─────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const [rows] = await pool.execute(
      `SELECT * FROM supermercado_stages WHERE organization_id = ? ORDER BY id`,
      [organizationId]
    );
    res.json(rows);
  } catch (err) {
    logger.error('[Stages] Error fetching stages:', err);
    res.status(500).json({ error: 'Failed to fetch stages' });
  }
});

// ─── PUT /stages/:name ───────────────────────────────────────
const ALLOWED_FIELDS = new Set([
  'display_name',
  'whatsapp_group_id',
  'phone_tag',
  'grace_minutes',
  'remind_frequency_minutes',
  'announce_message',
  'snooze_message',
  'remind_message',
  'remind_message_alt1',
  'remind_message_alt2',
  'remind_message_alt3',
  'operating_hours_start',
  'operating_hours_end',
  'active',
]);

router.put('/:name', async (req: Request, res: Response) => {
  const organizationId = req.organizationId!;
  const name = (req.params.name as string).toUpperCase();
  const body = req.body as Record<string, unknown>;

  // Filter to only allowed fields
  const updates: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(body)) {
    if (ALLOWED_FIELDS.has(key)) updates[key] = val;
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'No valid fields to update' });
  }

  try {
    const setClauses = Object.keys(updates).map(k => `\`${k}\` = ?`).join(', ');
    const values = [...Object.values(updates), name, organizationId];

    const [result] = await pool.execute(
      `UPDATE supermercado_stages SET ${setClauses} WHERE name = ? AND organization_id = ?`,
      values
    ) as any[];

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Stage not found' });
    }

    const [updated] = await pool.execute(
      `SELECT * FROM supermercado_stages WHERE name = ? AND organization_id = ?`,
      [name, organizationId]
    );
    res.json((updated as any[])[0]);
  } catch (err) {
    logger.error('[Stages] Error updating stage:', err);
    res.status(500).json({ error: 'Failed to update stage' });
  }
});

export default router;
