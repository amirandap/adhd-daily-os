import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { pool } from '../services/database.js';
import { validateBody, schemas } from '../middleware/validation.js';

const router = Router();

// No insecure fallback: middleware/auth.ts already refuses to boot if this is unset.
if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET env var is not configured.');
}
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = '7d';

// GET /api/auth/users — list users for the login screen (NO detailed auth needed, but requires API key which is checked globally)
router.get('/users', async (_req: Request, res: Response) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id, name, role, avatar_emoji, child_id FROM users WHERE active = TRUE AND pin_hash IS NOT NULL ORDER BY role DESC, name ASC`
    );
    res.json(rows);
  } catch (err) {
    console.error('Error fetching users:', err);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// POST /api/auth/login — validate PIN, return JWT
router.post('/login', validateBody(schemas.loginData), async (req: Request, res: Response) => {
  try {
    const { userId, pin } = req.body;

    const [rows] = await pool.execute(
      `SELECT id, name, role, avatar_emoji, child_id, organization_id, pin_hash FROM users WHERE id = ? AND active = TRUE`,
      [userId]
    ) as any[];

    const user = (rows as any[])[0];
    if (!user) return res.status(401).json({ error: 'Usuario no encontrado' });

    const pinMatch = await bcrypt.compare(String(pin), user.pin_hash);
    if (!pinMatch) return res.status(401).json({ error: 'PIN incorrecto' });

    const payload = {
      userId: user.id,
      childId: user.child_id,
      organizationId: user.organization_id,
      role: user.role,
      name: user.name,
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        role: user.role,
        avatarEmoji: user.avatar_emoji,
        childId: user.child_id,
        organizationId: user.organization_id,
      },
    });
  } catch (err) {
    console.error('Error during login:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

// GET /api/auth/me — validate current JWT
router.get('/me', async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'No token provided' });
    }
    const token = authHeader.slice(7);
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    res.json({ user: decoded });
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
});

export default router;
