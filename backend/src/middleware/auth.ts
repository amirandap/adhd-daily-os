import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { fromNodeHeaders } from 'better-auth/node';
import { auth } from '../services/better-auth.js';
import { pool } from '../services/mysql.js';

// Augment Express Request type to include childId/organizationId from JWT
declare module 'express-serve-static-core' {
  interface Request {
    childId?: number;
    organizationId?: string;
    userId?: number;
    userRole?: 'child' | 'parent';
  }
}

// JWT_SECRET must be explicitly configured — no fallback. A guessable default
// would let anyone forge a token with an arbitrary childId/role/organizationId.
if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET env var is not configured. Refusing to start with an insecure default.');
}
const JWT_SECRET = process.env.JWT_SECRET;

/**
 * Resolves organizationId for a request with no legacy JWT, from the
 * better-auth session cookie (the real login path — parent signup/login via
 * email+password). Tries the session's activeOrganizationId first; if a
 * signed-in user has no active org set, falls back to their first
 * membership row. Returns undefined if there's no valid session at all.
 *
 * Deliberately NOT called from `extractChildId` (which runs on every API
 * request) — it does a better-auth session lookup (its own DB query), so
 * it's only worth paying for on routes that actually need organizationId.
 * Called lazily from `requireOrganization`, and directly from
 * browser-sessions.ts's anonymous POST handler as a best-effort lookup.
 */
export const resolveOrganizationIdFromSession = async (req: Request): Promise<string | undefined> => {
  try {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) return undefined;

    const activeOrgId = (session.session as { activeOrganizationId?: string | null }).activeOrganizationId;
    if (activeOrgId) return activeOrgId;

    const [rows] = await pool.execute(
      'SELECT organizationId FROM member WHERE userId = ? ORDER BY createdAt ASC LIMIT 1',
      [session.user.id]
    ) as any[];
    return rows[0]?.organizationId;
  } catch {
    // No valid session, or better-auth/db error — treat as unauthenticated.
    return undefined;
  }
};

/**
 * Extracts childId/organizationId/userId/role from a Bearer JWT (legacy PIN
 * login). Does NOT reject requests without one — falls through silently.
 * Runs on every API request, so it stays JWT-only/synchronous; the
 * better-auth session fallback is resolved lazily by `requireOrganization`.
 */
export const extractChildId = (req: Request, _res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as any;
      if (decoded.childId !== null && decoded.childId !== undefined) {
        req.childId = Number(decoded.childId);
      }
      if (decoded.organizationId !== null && decoded.organizationId !== undefined) {
        req.organizationId = String(decoded.organizationId);
      }
      req.userId = decoded.userId;
      req.userRole = decoded.role;
    } catch {
      // Invalid/expired JWT — ignore.
    }
  }
  next();
};

/**
 * Mounted in front of org-scoped routers (recetas, supermercado, stages,
 * browser-sessions admin actions). Falls back to the better-auth session
 * cookie when no legacy JWT set req.organizationId; 401s if neither
 * resolves one — there is no default-organization fallback anymore.
 */
export const requireOrganization = async (req: Request, res: Response, next: NextFunction) => {
  if (!req.organizationId) {
    req.organizationId = await resolveOrganizationIdFromSession(req);
  }
  if (!req.organizationId) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Debes iniciar sesión para acceder a este recurso.',
    });
  }
  next();
};

/**
 * Resolves childId for a request with no legacy JWT, from the better-auth
 * session (parent login via email+password). A better-auth session only
 * carries an organizationId, not a childId directly — so this resolves the
 * session's organization (active org, or first membership) and looks up its
 * active children. There is no default child: if the organization has zero
 * active children (not onboarded yet) or more than one (ambiguous — picking
 * one silently could show a parent the wrong kid's data), this returns
 * undefined rather than guessing, mirroring routes/family.ts's
 * defaultChildId. Only resolves automatically when exactly one exists.
 */
export const resolveChildIdFromSession = async (req: Request): Promise<number | undefined> => {
  try {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) return undefined;

    let organizationId = (session.session as { activeOrganizationId?: string | null }).activeOrganizationId;
    if (!organizationId) {
      const [memberRows] = await pool.execute(
        'SELECT organizationId FROM member WHERE userId = ? ORDER BY createdAt ASC LIMIT 1',
        [session.user.id]
      ) as any[];
      organizationId = memberRows[0]?.organizationId;
    }
    if (!organizationId) return undefined;

    const [childRows] = await pool.execute(
      'SELECT id FROM children WHERE organization_id = ? AND active = TRUE',
      [organizationId]
    ) as any[];
    if (childRows.length !== 1) return undefined;
    return childRows[0].id;
  } catch {
    // No valid session, or db error — treat as unauthenticated.
    return undefined;
  }
};

/**
 * Mounted in front of child-scoped routers (tasks, rewards, progress,
 * stats, timeline, papa, punishments, roulette). Resolves req.childId from
 * the legacy JWT (extractChildId, already run) or, failing that, from the
 * better-auth session's organization. 401s if neither resolves one — there
 * is no DEFAULT_CHILD_ID fallback here, since silently serving one child's
 * data to any unauthenticated caller defeats multi-tenant isolation.
 */
export const requireChild = async (req: Request, res: Response, next: NextFunction) => {
  if (req.childId === undefined || req.childId === null) {
    req.childId = await resolveChildIdFromSession(req);
  }
  if (req.childId === undefined || req.childId === null) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Debes iniciar sesión para acceder a este recurso.',
    });
  }
  next();
};

/**
 * Middleware de autenticación con API Key
 * Verifica que el request tenga el header X-API-Key correcto
 */
export const apiKeyAuth = (req: Request, res: Response, next: NextFunction) => {
  // Permitir health check sin autenticación
  if (req.path === '/health' || req.path === '/api/health') {
    return next();
  }

  const apiKey = req.headers['x-api-key'] as string;
  const expectedKey = process.env.API_SECRET;

  if (!apiKey) {
    return res.status(401).json({ 
      error: 'Unauthorized', 
      message: 'API key required. Include X-API-Key header.' 
    });
  }

  if (!expectedKey) {
    console.error('❌ API_SECRET env var is not configured');
    return res.status(500).json({ error: 'Server misconfigured' });
  }

  // Constant-time comparison prevents timing attacks
  const apiKeyBuf = Buffer.from(apiKey);
  const expectedKeyBuf = Buffer.from(expectedKey);
  const keysMatch =
    apiKeyBuf.length === expectedKeyBuf.length &&
    crypto.timingSafeEqual(apiKeyBuf, expectedKeyBuf);

  if (!keysMatch) {
    console.warn('⚠️ Invalid API key attempt from:', req.ip);
    return res.status(403).json({ 
      error: 'Forbidden', 
      message: 'Invalid API key' 
    });
  }

  // API key válida, continuar
  next();
};

/**
 * Middleware opcional para desarrollo
 * Permite bypass de autenticación en modo development
 */
export const devBypass = (req: Request, res: Response, next: NextFunction) => {
  if (process.env.NODE_ENV === 'development' && req.headers['x-dev-bypass'] === 'true') {
    console.log('⚠️ DEV BYPASS enabled for:', req.path);
    return next();
  }
  return apiKeyAuth(req, res, next);
};
