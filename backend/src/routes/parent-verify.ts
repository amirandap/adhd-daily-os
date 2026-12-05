import { Router, Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2';
import bcrypt from 'bcryptjs';
import { pool } from '../services/database.js';
import { getLoginLockSeconds, recordLoginFailure, recordLoginSuccess } from '../services/loginThrottle.js';
import { logger } from '../utils/logger.js';

const router = Router();

/**
 * POST /api/child-auth/verify-parent  { pin: string }
 *
 * Gate for the "papá override" on the kid's tablet (long-press a task to
 * complete it out of schedule). Replaces a password that used to be hardcoded
 * in the JS bundle. The caller must already hold a valid session (mounted
 * behind requireChild + requireOrganization); the PIN is checked here, never
 * in the browser, against the bcrypt pin_hash of the ACTIVE PARENT users of
 * the caller's organization. No default/fallback secret exists: if the org has
 * no parent with a PIN, the answer is always 401.
 *
 * Wrong guesses share the login throttle (per organization + per IP), so the
 * 4-digit PIN cannot be brute-forced from the tablet.
 * Response is only { ok: true } - the override is a local UI gate.
 */
router.post('/', async (req: Request, res: Response) => {
  try {
    const pin = req.body?.pin;
    if (typeof pin !== 'string' || !/^\d{4,8}$/.test(pin)) {
      return res.status(400).json({ error: 'PIN inválido' });
    }
    const orgId = req.organizationId;
    if (!orgId) return res.status(401).json({ error: 'Unauthorized' });

    const ip = (req.headers['x-forwarded-for'] as string || req.ip || '').split(',')[0].trim() || 'unknown';
    const key = `parent-verify:${orgId}`;

    const lockSeconds = getLoginLockSeconds(key, ip);
    if (lockSeconds > 0) {
      res.setHeader('Retry-After', String(lockSeconds));
      return res.status(429).json({
        error: 'Demasiados intentos fallidos. Espera un momento e intenta de nuevo.',
        retryAfterSeconds: lockSeconds,
      });
    }

    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT pin_hash FROM users WHERE organization_id = ? AND role = 'parent' AND active = TRUE AND pin_hash IS NOT NULL`,
      [orgId]
    );
    let match = false;
    for (const row of rows) {
      if (typeof row.pin_hash === 'string' && row.pin_hash.length > 0 && await bcrypt.compare(pin, row.pin_hash)) {
        match = true;
        break;
      }
    }
    if (!match) {
      recordLoginFailure(key, ip);
      return res.status(401).json({ error: 'PIN incorrecto' });
    }
    recordLoginSuccess(key);
    return res.json({ ok: true });
  } catch (err) {
    logger.error('Error verifying parent PIN:', err);
    return res.status(500).json({ error: 'No se pudo verificar el PIN' });
  }
});

export default router;
