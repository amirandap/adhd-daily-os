import { Router, Request, Response } from 'express';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { pool } from '../services/database.js';
import { validateBody, schemas } from '../middleware/validation.js';
import { getLoginLockSeconds, recordLoginFailure, recordLoginSuccess } from '../services/loginThrottle.js';

import { logger } from '../utils/logger.js';
const router = Router();

// No insecure fallback: middleware/auth.ts already refuses to boot if this is unset.
if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET env var is not configured.');
}
const JWT_SECRET = process.env.JWT_SECRET;
// No expiry: child PIN logins are infrequent (once every few weeks), and a
// silent 401 lockout on expiry — with no re-login prompt in the UI — left
// Chichi unable to use the app for over a week without anyone noticing
// (see activity_log gap 2026-07-02 to 2026-07-10). Revoking access now means
// rotating JWT_SECRET (invalidates all tokens) or adding a denylist, not a
// per-token expiry.

const DEFAULT_FAMILY_SLUG = process.env.DEFAULT_FAMILY_SLUG?.trim() || undefined;

// GET /api/auth/users — list users for the login screen (NO detailed auth needed, but requires API key which is checked globally)
router.get('/users', async (req: Request, res: Response) => {
  try {
    const familySlug = typeof req.query.familySlug === 'string' ? req.query.familySlug : undefined;
    let organizationId: string;

    if (familySlug) {
      const [orgRows] = await pool.execute<RowDataPacket[]>(
        `SELECT id FROM \`organization\` WHERE slug = ?`,
        [familySlug]
      );
      const org = orgRows[0];
      if (!org) return res.status(404).json({ error: 'Familia no encontrada' });
      organizationId = org.id;
    } else if (DEFAULT_FAMILY_SLUG) {
      // Este despliegue puede servir una familia principal (DEFAULT_FAMILY_SLUG). Un
      // marcador directo a /login no lleva slug, así que se resuelve el
      // configurado. Sigue siendo scoped a UNA organización: nunca devuelve
      // los usuarios de todas las familias.
      const [orgRows] = await pool.execute<RowDataPacket[]>(
        `SELECT id FROM \`organization\` WHERE slug = ?`,
        [DEFAULT_FAMILY_SLUG]
      );
      const org = orgRows[0];
      if (!org) return res.status(400).json({ error: 'familySlug es requerido' });
      organizationId = org.id;
    } else {
      // Sin slug ni default configurado: solo es seguro adivinar si existe
      // exactamente una familia en el despliegue.
      const [orgRows] = await pool.execute<RowDataPacket[]>(`SELECT id FROM \`organization\``);
      if (orgRows.length !== 1) {
        return res.status(400).json({ error: 'familySlug es requerido' });
      }
      organizationId = orgRows[0].id;
    }

    const [rows] = await pool.execute<RowDataPacket[]>(
      // avatar_url viene del profile-switcher; el filtro por organization_id
      // es el fix multi-tenant de cadedd9 y NO se toca: sin él, este endpoint
      // devuelve los hijos de TODAS las familias.
      `SELECT id, name, role, avatar_emoji, avatar_url, child_id FROM users WHERE active = TRUE AND pin_hash IS NOT NULL AND organization_id = ? ORDER BY role DESC, name ASC`,
      [organizationId]
    );
    res.json(rows);
  } catch (err) {
    logger.error('Error fetching users:', err);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// POST /api/auth/login — validate PIN, return JWT
router.post('/login', validateBody(schemas.loginData), async (req: Request, res: Response) => {
  try {
    const { userId, pin } = req.body;

    const ip = (req.headers['x-forwarded-for'] as string || req.ip || '').split(',')[0].trim() || 'unknown';

    // Brute-force throttle (per user + per IP), checked BEFORE touching bcrypt.
    const lockSeconds = getLoginLockSeconds(userId, ip);
    if (lockSeconds > 0) {
      res.setHeader('Retry-After', String(lockSeconds));
      return res.status(429).json({
        error: 'Demasiados intentos fallidos. Espera un momento e intenta de nuevo.',
        retryAfterSeconds: lockSeconds,
      });
    }

    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT id, name, role, avatar_emoji, avatar_url, child_id, organization_id, pin_hash FROM users WHERE id = ? AND active = TRUE`,
      [userId]
    );

    const user = rows[0];
    // Same response for unknown user, NULL pin_hash and wrong PIN so the
    // endpoint doesn't reveal which accounts exist/have a PIN. All count as failures.
    const pinMatch = user && typeof user.pin_hash === 'string' && user.pin_hash.length > 0
      ? await bcrypt.compare(String(pin), user.pin_hash)
      : false;
    if (!pinMatch) {
      recordLoginFailure(userId, ip);
      return res.status(401).json({ error: 'PIN incorrecto' });
    }
    recordLoginSuccess(userId);

    // Server-side session so this (non-expiring) token can be revoked later
    // from the parent panel. The session id travels in the JWT as `sid` and
    // is checked by requireChild on every child-scoped request.
    // The insert is conditional on pin_hash still being the one we verified:
    // if a parent changed the PIN mid-login (child-auth-manage revokes
    // sessions in a transaction), no session is created for the old PIN.
    const sessionId = crypto.randomUUID();
    const userAgent = (req.headers['user-agent'] as string) || null;
    const [insertResult] = await pool.execute<ResultSetHeader>(
      `INSERT INTO child_sessions (id, user_id, child_id, organization_id, ip_address, user_agent)
       SELECT ?, id, child_id, organization_id, ?, ? FROM users WHERE id = ? AND pin_hash = ? AND active = TRUE`,
      [sessionId, ip === 'unknown' ? null : ip, userAgent, user.id, user.pin_hash]
    );
    if (!insertResult.affectedRows) {
      return res.status(401).json({ error: 'PIN incorrecto' });
    }

    const payload = {
      userId: user.id,
      childId: user.child_id,
      organizationId: user.organization_id,
      role: user.role,
      name: user.name,
      sid: sessionId,
    };

    const token = jwt.sign(payload, JWT_SECRET);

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
    logger.error('Error during login:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

export default router;
