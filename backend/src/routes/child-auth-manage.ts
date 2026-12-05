import { Router, Request, Response } from 'express';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import bcrypt from 'bcryptjs';
import { pool } from '../services/database.js';
import { validateBody, schemas } from '../middleware/validation.js';

import { logger } from '../utils/logger.js';
/**
 * Parent-only management of child PIN access. Every route is scoped to
 * req.organizationId, which requireParentOrg (mounted in server.ts) resolves
 * exclusively from the better-auth parent session — a child's PIN JWT can
 * never reach here. All queries filter by organization_id so a parent can
 * only see/touch their own family's children and sessions.
 */
const router = Router();

// GET /api/child-auth/manage/children — children in the parent's org, with
// whether each already has a PIN set.
router.get('/children', async (req: Request, res: Response) => {
  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT id, name, avatar_emoji, avatar_url, child_id, active,
              (pin_hash IS NOT NULL) AS has_pin
       FROM users
       WHERE role = 'child' AND organization_id = ?
       ORDER BY name ASC`,
      [req.organizationId]
    );
    res.json(rows.map(r => ({
      id: r.id,
      name: r.name,
      avatarEmoji: r.avatar_emoji,
      avatarUrl: r.avatar_url,
      childId: r.child_id,
      active: !!r.active,
      hasPin: !!r.has_pin,
    })));
  } catch (err) {
    logger.error('Error listing children for PIN management:', err);
    res.status(500).json({ error: 'Failed to list children' });
  }
});

// PUT /api/child-auth/manage/children/:userId/pin — set/change a child's PIN.
// Revokes that child's existing sessions so the old PIN's tokens die.
router.put('/children/:userId/pin', validateBody(schemas.changePin), async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId < 1) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const { pin } = req.body as { pin: string };

    // Confirm the target child belongs to the parent's org before touching it.
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT id FROM users WHERE id = ? AND role = 'child' AND organization_id = ?`,
      [userId, req.organizationId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Niño no encontrado en tu familia' });
    }

    const pinHash = await bcrypt.hash(pin, 10);

    // PIN change + session revocation must be atomic: otherwise a crash (or a
    // concurrent login) between the two statements leaves old-PIN sessions alive.
    const conn = await pool.getConnection();
    let result: ResultSetHeader;
    try {
      await conn.beginTransaction();
      await conn.execute(
        `UPDATE users SET pin_hash = ?, updated_at = NOW() WHERE id = ?`,
        [pinHash, userId]
      );
      // Changing the PIN invalidates every active session for that child.
      [result] = await conn.execute<ResultSetHeader>(
        `UPDATE child_sessions SET revoked_at = NOW()
         WHERE user_id = ? AND revoked_at IS NULL`,
        [userId]
      );
      await conn.commit();
    } catch (txErr) {
      await conn.rollback().catch(() => { /* connection may be gone */ });
      throw txErr;
    } finally {
      conn.release();
    }

    res.json({
      message: 'PIN actualizado',
      revokedSessions: result.affectedRows ?? 0,
    });
  } catch (err) {
    logger.error('Error changing child PIN:', err);
    res.status(500).json({ error: 'Failed to change PIN' });
  }
});

// GET /api/child-auth/manage/sessions — active (non-revoked) child sessions in
// the parent's org, newest first.
router.get('/sessions', async (req: Request, res: Response) => {
  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT s.id, s.user_id, u.name AS child_name, u.avatar_emoji,
              s.ip_address, s.user_agent, s.created_at, s.last_seen_at
       FROM child_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.organization_id = ? AND s.revoked_at IS NULL
       ORDER BY s.last_seen_at DESC`,
      [req.organizationId]
    );
    res.json(rows.map(r => ({
      id: r.id,
      userId: r.user_id,
      childName: r.child_name,
      avatarEmoji: r.avatar_emoji,
      ipAddress: r.ip_address,
      userAgent: r.user_agent,
      createdAt: r.created_at,
      lastSeenAt: r.last_seen_at,
    })));
  } catch (err) {
    logger.error('Error listing child sessions:', err);
    res.status(500).json({ error: 'Failed to list sessions' });
  }
});

// DELETE /api/child-auth/manage/sessions/:id — revoke a single session. The
// org filter guarantees a parent can only revoke their own family's sessions.
router.delete('/sessions/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [result] = await pool.execute<ResultSetHeader>(
      `UPDATE child_sessions SET revoked_at = NOW()
       WHERE id = ? AND organization_id = ? AND revoked_at IS NULL`,
      [id, req.organizationId]
    );
    if ((result.affectedRows ?? 0) === 0) {
      return res.status(404).json({ error: 'Sesión no encontrada o ya revocada' });
    }
    res.json({ message: 'Sesión cerrada' });
  } catch (err) {
    logger.error('Error revoking child session:', err);
    res.status(500).json({ error: 'Failed to revoke session' });
  }
});

// DELETE /api/child-auth/manage/sessions — revoke ALL active sessions in the
// parent's org (panic button).
router.delete('/sessions', async (req: Request, res: Response) => {
  try {
    const [result] = await pool.execute<ResultSetHeader>(
      `UPDATE child_sessions SET revoked_at = NOW()
       WHERE organization_id = ? AND revoked_at IS NULL`,
      [req.organizationId]
    );
    res.json({
      message: 'Todas las sesiones cerradas',
      revokedSessions: result.affectedRows ?? 0,
    });
  } catch (err) {
    logger.error('Error revoking all child sessions:', err);
    res.status(500).json({ error: 'Failed to revoke sessions' });
  }
});

export default router;
