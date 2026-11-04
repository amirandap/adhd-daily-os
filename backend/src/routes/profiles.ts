import { Router, Request, Response, NextFunction } from 'express';
import type { RowDataPacket } from 'mysql2';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { fromNodeHeaders } from 'better-auth/node';
import { pool } from '../services/database.js';
import { auth } from '../services/better-auth.js';
import { requireParentOrg } from '../middleware/auth.js';
import { uploadAvatar, avatarPublicPath, deleteAvatarFile } from '../middleware/upload.js';

import { logger } from '../utils/logger.js';
/**
 * Netflix-style profile switcher. The router is mounted with requireOrganization
 * (server.ts), so BOTH a parent (better-auth session) and a child (PIN JWT) can
 * list profiles and switch to a sibling — always scoped to req.organizationId.
 * The avatar-upload routes additionally require a parent session
 * (requireParentOrg, applied per-route) so a child can't change photos; and
 * switching TO a parent is a password flow handled on the client.
 */
const router = Router();

if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET env var is not configured.');
}
const JWT_SECRET = process.env.JWT_SECRET;

/**
 * Runs multer for a single 'avatar' file and converts its errors (wrong type,
 * >2MB) into clean 400s instead of letting them hit the generic 500 handler.
 */
const handleAvatarUpload = (req: Request, res: Response, next: NextFunction) => {
  uploadAvatar(req, res, (err: unknown) => {
    if (err) {
      const message = err instanceof Error ? err.message : 'Error al subir la imagen';
      return res.status(400).json({ error: message });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No se recibió ninguna imagen' });
    }
    next();
  });
};

// GET /api/profiles — unified list for the switcher: active children + the
// org's parent members. Scoped to req.organizationId.
router.get('/', async (req: Request, res: Response) => {
  try {
    const [childRows] = await pool.execute<RowDataPacket[]>(
      `SELECT id, name, avatar_emoji, avatar_url
       FROM users
       WHERE role = 'child' AND active = TRUE AND organization_id = ?
       ORDER BY name ASC`,
      [req.organizationId]
    );

    const [parentRows] = await pool.execute<RowDataPacket[]>(
      `SELECT u.id, u.name, u.email, u.image
       FROM member m
       JOIN \`user\` u ON u.id = m.userId
       WHERE m.organizationId = ?
       ORDER BY u.name ASC`,
      [req.organizationId]
    );

    res.json({
      children: childRows.map(r => ({
        id: r.id,
        name: r.name,
        avatarEmoji: r.avatar_emoji,
        avatarUrl: r.avatar_url,
      })),
      parents: parentRows.map(r => ({
        id: r.id,
        name: r.name,
        email: r.email,
        image: r.image,
      })),
    });
  } catch (err) {
    logger.error('Error listing profiles:', err);
    res.status(500).json({ error: 'Failed to list profiles' });
  }
});

// POST /api/profiles/switch/child/:userId — mint a child session for the
// parent WITHOUT re-asking the PIN. The parent is already authenticated and
// has full control over this child's account, so a PIN prompt would be
// friction with no security benefit. Mirrors POST /api/child-auth/login
// exactly, minus the bcrypt PIN check.
router.post('/switch/child/:userId', async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId < 1) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT id, name, role, avatar_emoji, avatar_url, child_id, organization_id
       FROM users
       WHERE id = ? AND role = 'child' AND active = TRUE AND organization_id = ?`,
      [userId, req.organizationId]
    );

    const user = rows[0];
    if (!user) {
      return res.status(404).json({ error: 'Niño no encontrado en tu familia' });
    }

    // Server-side session so the (non-expiring) token stays revocable from the
    // parent panel — identical shape to the PIN login path.
    const sessionId = crypto.randomUUID();
    const ipAddress = (req.headers['x-forwarded-for'] as string || req.ip || '').split(',')[0].trim() || null;
    const userAgent = (req.headers['user-agent'] as string) || null;
    await pool.execute(
      `INSERT INTO child_sessions (id, user_id, child_id, organization_id, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [sessionId, user.id, user.child_id ?? null, user.organization_id ?? null, ipAddress, userAgent]
    );

    const token = jwt.sign(
      {
        userId: user.id,
        childId: user.child_id,
        organizationId: user.organization_id,
        role: user.role,
        name: user.name,
        sid: sessionId,
      },
      JWT_SECRET
    );

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        role: user.role,
        avatarEmoji: user.avatar_emoji,
        avatarUrl: user.avatar_url,
        childId: user.child_id,
        organizationId: user.organization_id,
      },
    });
  } catch (err) {
    logger.error('Error switching to child profile:', err);
    res.status(500).json({ error: 'Failed to switch profile' });
  }
});

// POST /api/profiles/child/:userId/avatar — upload/replace a child's photo.
// Org-scoped existence check first, then store file and update avatar_url,
// deleting the previous file if there was one.
router.post('/child/:userId/avatar', requireParentOrg, handleAvatarUpload, async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId < 1) {
      deleteAvatarFile(avatarPublicPath(req.file!.filename));
      return res.status(400).json({ error: 'Invalid user id' });
    }

    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT avatar_url FROM users WHERE id = ? AND role = 'child' AND organization_id = ?`,
      [userId, req.organizationId]
    );
    const existing = rows[0];
    if (!existing) {
      deleteAvatarFile(avatarPublicPath(req.file!.filename));
      return res.status(404).json({ error: 'Niño no encontrado en tu familia' });
    }

    const newUrl = avatarPublicPath(req.file!.filename);
    await pool.execute(
      `UPDATE users SET avatar_url = ?, updated_at = NOW() WHERE id = ?`,
      [newUrl, userId]
    );
    deleteAvatarFile(existing.avatar_url);

    res.json({ avatarUrl: newUrl });
  } catch (err) {
    if (req.file) deleteAvatarFile(avatarPublicPath(req.file.filename));
    logger.error('Error uploading child avatar:', err);
    res.status(500).json({ error: 'Failed to upload avatar' });
  }
});

// POST /api/profiles/me/avatar — the current parent uploads/replaces their own
// photo (better-auth user.image). Scoped to the session user's own id — a
// parent can only change their own picture, never another member's.
router.post('/me/avatar', requireParentOrg, handleAvatarUpload, async (req: Request, res: Response) => {
  try {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) {
      deleteAvatarFile(avatarPublicPath(req.file!.filename));
      return res.status(401).json({ error: 'No autenticado' });
    }

    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT image FROM \`user\` WHERE id = ?`,
      [session.user.id]
    );
    const existing = rows[0];

    const newUrl = avatarPublicPath(req.file!.filename);
    await pool.execute(
      `UPDATE \`user\` SET image = ?, updatedAt = NOW() WHERE id = ?`,
      [newUrl, session.user.id]
    );
    if (existing) deleteAvatarFile(existing.image);

    res.json({ image: newUrl });
  } catch (err) {
    if (req.file) deleteAvatarFile(avatarPublicPath(req.file.filename));
    logger.error('Error uploading parent avatar:', err);
    res.status(500).json({ error: 'Failed to upload avatar' });
  }
});

export default router;
