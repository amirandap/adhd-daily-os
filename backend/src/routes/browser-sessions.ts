import { Router, Request, Response } from 'express';
import { pool } from '../services/mysql.js';
import { requireOrganization, resolveOrganizationIdFromSession } from '../middleware/auth.js';
import { RowDataPacket, ResultSetHeader } from 'mysql2';

import { logger } from '../utils/logger.js';
interface DbBrowserSession extends RowDataPacket {
  id: number;
  fingerprint: string;
  user_agent: string | null;
  screen_width: number | null;
  screen_height: number | null;
  viewport_width: number | null;
  viewport_height: number | null;
  device_pixel_ratio: number | null;
  orientation: string | null;
  touch_support: number;
  max_touch_points: number;
  label: string | null;
  first_seen_at: string;
  last_seen_at: string;
  visit_count: number;
}

interface SessionPayload {
  fingerprint: string;
  userAgent?: string;
  screenWidth?: number;
  screenHeight?: number;
  viewportWidth?: number;
  viewportHeight?: number;
  devicePixelRatio?: number;
  orientation?: string;
  touchSupport?: boolean;
  maxTouchPoints?: number;
}

const router = Router();

// POST /api/browser-sessions — Upsert a browser session.
// Reached anonymously (kid device on the home screen, before any login), so
// organizationId may genuinely be absent — organization_id is nullable in
// the schema for exactly this case. Best-effort resolves from a better-auth
// session (a logged-in parent's browser should still tie to their real org),
// but does not require one. Uses MySQL's null-safe `<=>` so the lookup
// matches NULL-to-NULL correctly (`=` never matches NULL).
router.post('/', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? (await resolveOrganizationIdFromSession(req)) ?? null;
    const body = req.body as SessionPayload;

    if (!body.fingerprint || typeof body.fingerprint !== 'string' || body.fingerprint.length > 64) {
      res.status(400).json({ error: 'fingerprint is required (max 64 chars)' });
      return;
    }

    // Check if session already exists for this org.
    // NOTE: `fingerprint` has a table-wide UNIQUE constraint (not scoped by
    // organization_id, see create_browser_sessions.sql) — a device fingerprint
    // is expected to belong to exactly one household/org, so this shouldn't
    // collide in practice, but if the same fingerprint were ever seen under a
    // different org the INSERT below would still fail on the unique key.
    const [existing] = await pool.execute<DbBrowserSession[]>(
      'SELECT id FROM browser_sessions WHERE fingerprint = ? AND organization_id <=> ?',
      [body.fingerprint, organizationId]
    );

    if (existing.length > 0) {
      // Update existing session
      await pool.execute<ResultSetHeader>(
        `UPDATE browser_sessions SET
          user_agent = ?,
          screen_width = ?,
          screen_height = ?,
          viewport_width = ?,
          viewport_height = ?,
          device_pixel_ratio = ?,
          orientation = ?,
          touch_support = ?,
          max_touch_points = ?,
          last_seen_at = UTC_TIMESTAMP(),
          visit_count = visit_count + 1
        WHERE fingerprint = ? AND organization_id <=> ?`,
        [
          body.userAgent ?? null,
          body.screenWidth ?? null,
          body.screenHeight ?? null,
          body.viewportWidth ?? null,
          body.viewportHeight ?? null,
          body.devicePixelRatio ?? null,
          body.orientation ?? null,
          body.touchSupport ? 1 : 0,
          body.maxTouchPoints ?? 0,
          body.fingerprint,
          organizationId
        ]
      );

      res.json({ status: 'updated', id: existing[0].id });
    } else {
      // Insert new session
      const [result] = await pool.execute<ResultSetHeader>(
        `INSERT INTO browser_sessions
          (fingerprint, user_agent, screen_width, screen_height, viewport_width, viewport_height,
           device_pixel_ratio, orientation, touch_support, max_touch_points, organization_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          body.fingerprint,
          body.userAgent ?? null,
          body.screenWidth ?? null,
          body.screenHeight ?? null,
          body.viewportWidth ?? null,
          body.viewportHeight ?? null,
          body.devicePixelRatio ?? null,
          body.orientation ?? null,
          body.touchSupport ? 1 : 0,
          body.maxTouchPoints ?? 0,
          organizationId
        ]
      );

      res.status(201).json({ status: 'created', id: result.insertId });
    }
  } catch (err) {
    logger.error('Error upserting browser session:', err);
    res.status(500).json({ error: 'Failed to save browser session' });
  }
});

// GET /api/browser-sessions — List all sessions (debug/admin) — requires a
// resolved organization; unlike POST this reads/enumerates device data.
router.get('/', requireOrganization, async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const [rows] = await pool.execute<DbBrowserSession[]>(
      `SELECT * FROM browser_sessions WHERE organization_id = ? ORDER BY last_seen_at DESC`,
      [organizationId]
    );
    res.json(rows);
  } catch (err) {
    logger.error('Error fetching browser sessions:', err);
    res.status(500).json({ error: 'Failed to fetch browser sessions' });
  }
});

// PATCH /api/browser-sessions/:id/label — Set a descriptive label (admin action).
router.patch('/:id/label', requireOrganization, async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const { label } = req.body as { label: string };
    if (!label || typeof label !== 'string' || label.length > 100) {
      res.status(400).json({ error: 'label is required (max 100 chars)' });
      return;
    }

    const [result] = await pool.execute<ResultSetHeader>(
      'UPDATE browser_sessions SET label = ? WHERE id = ? AND organization_id = ?',
      [label, req.params.id, organizationId]
    );

    if (result.affectedRows === 0) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    res.json({ status: 'updated' });
  } catch (err) {
    logger.error('Error updating session label:', err);
    res.status(500).json({ error: 'Failed to update label' });
  }
});

export default router;
