/**
 * GET  /api/supermercado/stages        — list all stages
 * PUT  /api/supermercado/stages/:name  — update a stage by name
 *
 * Allows editing WhatsApp group, phone tag, timing and message templates
 * without rebuilding the backend.
 */

import { Router, Request, Response } from 'express';
import { pool } from '../services/mysql.js';
import { getWhatsappEnabled, setWhatsappEnabled } from '../services/scheduler.js';
import { DEFAULT_ORGANIZATION_ID } from '../services/database.js';

const router = Router();

// ─── GET /scheduler-config ───────────────────────────────────
// NOTE: whatsappEnabled lives in an in-memory flag (services/scheduler.js),
// not in a DB table, so there is no organization_id to scope here. Left
// as a single process-wide setting.
router.get('/scheduler-config', (_req: Request, res: Response) => {
  res.json({ whatsappEnabled: getWhatsappEnabled() });
});

// ─── PUT /scheduler-config ───────────────────────────────────
router.put('/scheduler-config', (req: Request, res: Response) => {
  const { whatsappEnabled } = req.body as { whatsappEnabled?: boolean };
  if (typeof whatsappEnabled !== 'boolean') {
    return res.status(400).json({ error: 'whatsappEnabled debe ser boolean' });
  }
  setWhatsappEnabled(whatsappEnabled);
  res.json({ whatsappEnabled });
});

// ─── GET /stages ─────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const [rows] = await pool.execute(
      `SELECT * FROM supermercado_stages WHERE organization_id = ? ORDER BY id`,
      [organizationId]
    );
    res.json(rows);
  } catch (err) {
    console.error('[Stages] Error fetching stages:', err);
    res.status(500).json({ error: 'Failed to fetch stages' });
  }
});

// ─── GET /stages/:name ───────────────────────────────────────
router.get('/:name', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const [rows] = await pool.execute(
      `SELECT * FROM supermercado_stages WHERE name = ? AND organization_id = ?`,
      [req.params.name.toUpperCase(), organizationId]
    );
    const list = rows as any[];
    if (list.length === 0) return res.status(404).json({ error: 'Stage not found' });
    res.json(list[0]);
  } catch (err) {
    console.error('[Stages] Error fetching stage:', err);
    res.status(500).json({ error: 'Failed to fetch stage' });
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
  const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
  const name = req.params.name.toUpperCase();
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
    console.error('[Stages] Error updating stage:', err);
    res.status(500).json({ error: 'Failed to update stage' });
  }
});

export default router;
