import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { fromNodeHeaders } from 'better-auth/node';
import { auth } from '../services/better-auth.js';
import { pool } from '../services/mysql.js';

import { logger } from '../utils/logger.js';
// Augment Express Request type to include childId/organizationId from JWT
declare module 'express-serve-static-core' {
  interface Request {
    childId?: number;
    organizationId?: string;
    userId?: number;
    userRole?: 'child' | 'parent';
    childSessionId?: string;
    /** true cuando la petición se autenticó con X-Embed-Token (ver embedAuth). */
    embed?: boolean;
    /** Alcance del token de embed: `read` (solo GET del timeline) o `interactive` (+ completar/canjear). */
    embedScope?: 'read' | 'interactive';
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
      if (decoded.sid) {
        req.childSessionId = String(decoded.sid);
      }
    } catch (err) {
      // Invalid / expired / wrong-secret JWT. Previously swallowed silently,
      // which made a token rejected after a JWT_SECRET rotation (or a token
      // predating the July 2026 `sid` changes) impossible to diagnose — the
      // request just fell through and 401'd downstream with no trace. Log the
      // REASON only; the token itself is a secret and is never logged.
      logger.warn(
        `⚠️ [auth] Bearer token inválido: ${(err as Error)?.message ?? err} ` +
        `(${req.method} ${req.originalUrl}) → se ignora; la ruta protegida responderá 401`
      );
    }
  }
  next();
};

/** El token de embed nunca representa a un padre ni a una organización. */
const rejectEmbedIdentity = (res: Response) =>
  res.status(403).json({
    error: 'embed_read_only',
    message: 'El acceso embebido no puede administrar la cuenta.',
  });

/**
 * Mounted in front of org-scoped routers (recetas, supermercado, stages,
 * browser-sessions admin actions). Falls back to the better-auth session
 * cookie when no legacy JWT set req.organizationId; 401s if neither
 * resolves one — there is no default-organization fallback anymore.
 */
export const requireOrganization = async (req: Request, res: Response, next: NextFunction) => {
  if (req.embed) return rejectEmbedIdentity(res);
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
 * Parent-only guard for parent-scoped endpoints (change PIN, list/revoke
 * sessions, pricing config). Accepts EITHER parent login path:
 *   1. better-auth session cookie (email+password) — preferred, checked first.
 *   2. legacy PIN JWT whose role is exactly 'parent'.
 *
 * The role check is what keeps this closed: a child's PIN JWT also carries
 * organizationId, so accepting any JWT would let a logged-in child change
 * PINs or retune pricing. role==='child' never passes here. A parent JWT is
 * additionally checked against child_sessions so a revoked device is locked
 * out, matching requireChild.
 */
export const requireParentOrg = async (req: Request, res: Response, next: NextFunction) => {
  if (req.embed) return rejectEmbedIdentity(res);
  const orgId = await resolveOrganizationIdFromSession(req);
  if (orgId) {
    // Overwrite any JWT-derived org — the parent session is the source of truth.
    req.organizationId = orgId;
    return next();
  }

  if (req.userRole === 'parent' && req.organizationId) {
    // Legacy parent JWTs minted before child_sessions carry no `sid` and so
    // could never be revoked — reject them (same policy as requireChild).
    if (!req.childSessionId || !(await validateChildSession(req.childSessionId))) {
      return res.status(401).json({
        error: 'session_revoked',
        message: 'Tu sesión fue cerrada. Vuelve a iniciar sesión.',
      });
    }
    return next();
  }

  return res.status(401).json({
    error: 'Unauthorized',
    message: 'Debes iniciar sesión como padre/madre para gestionar accesos.',
  });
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
 * Validates a child PIN session id (the JWT's `sid`) against child_sessions:
 * the row must exist and not be revoked. Best-effort bumps last_seen_at.
 * Returns false on any miss so requireChild can 401. A DB error is treated
 * as invalid (fail closed) rather than silently granting access.
 */
const validateChildSession = async (sessionId: string): Promise<boolean> => {
  try {
    const [rows] = await pool.execute(
      'SELECT revoked_at FROM child_sessions WHERE id = ?',
      [sessionId]
    ) as any[];
    const row = rows[0];
    if (!row) {
      logger.warn(`⚠️ [auth] child_session no encontrada (sid=${sessionId}) → 401`);
      return false;
    }
    if (row.revoked_at !== null) {
      logger.warn(`⚠️ [auth] child_session revocada (sid=${sessionId}, revoked_at=${row.revoked_at}) → 401`);
      return false;
    }
    // Fire-and-forget activity bump — never block the request on it.
    pool.execute('UPDATE child_sessions SET last_seen_at = NOW() WHERE id = ?', [sessionId])
      .catch(() => { /* non-critical */ });
    return true;
  } catch (err) {
    // Fail-closed on a DB error — a legitimate child gets 401'd. THIS was the
    // invisible failure: a transient DB hiccup here silently logged Chichi out
    // with zero trace. Log it as an error so it's diagnosable and greppable.
    logger.error(`❌ [auth] Error de DB validando child_session (sid=${sessionId}) — fail-closed 401:`, err);
    return false;
  }
};

/**
 * Mounted in front of child-scoped routers (tasks, rewards, progress,
 * stats, timeline, papa, punishments, roulette). Resolves req.childId from
 * the legacy JWT (extractChildId, already run) or, failing that, from the
 * better-auth session's organization. 401s if neither resolves one — there
 * is no DEFAULT_CHILD_ID fallback here, since silently serving one child's
 * data to any unauthenticated caller defeats multi-tenant isolation.
 *
 * When childId came from a PIN JWT, the token's server-side session must
 * still be valid (exists + not revoked) — this is what makes the
 * non-expiring PIN token revocable from the parent panel. Tokens issued
 * before child_sessions existed carry no `sid` and are rejected, forcing a
 * single clean re-login that creates a tracked session.
 */
export const requireChild = async (req: Request, res: Response, next: NextFunction) => {
  // Token de embed: embedAuth ya validó el token, el alcance (método+ruta del
  // allowlist) y fijó childId. No hay sesión PIN que validar.
  if (req.embed) return next();

  // childId set by extractChildId means it came from a PIN JWT — that token
  // must have a valid, non-revoked server-side session.
  if (req.childId !== undefined && req.childId !== null) {
    if (!req.childSessionId) {
      // Token predates child_sessions (no `sid`) — rejected to force a clean
      // re-login. Logged so a stale-token burst is visible instead of silent.
      logger.warn(
        `⚠️ [auth] requireChild: JWT sin sid (token previo a jul-2026) ` +
        `childId=${req.childId} (${req.method} ${req.originalUrl}) → 401 (fuerza re-login)`
      );
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Tu sesión terminó. Vuelve a iniciar sesión.',
      });
    }
    if (!(await validateChildSession(req.childSessionId))) {
      // validateChildSession already logged the precise reason (missing row,
      // revoked, or DB error) — don't double-log here.
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Tu sesión terminó. Vuelve a iniciar sesión.',
      });
    }
    return next();
  }

  // No JWT childId — fall back to the parent's better-auth session.
  req.childId = await resolveChildIdFromSession(req);
  if (req.childId === undefined || req.childId === null) {
    logger.warn(
      `⚠️ [auth] requireChild: sin childId de JWT y sin sesión de padre válida ` +
      `(${req.method} ${req.originalUrl}) → 401`
    );
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Debes iniciar sesión para acceder a este recurso.',
    });
  }
  next();
};

/** Comparación en tiempo constante (evita ataques de temporización). */
const sameKey = (given: string, expected: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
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
    logger.error('❌ API_SECRET env var is not configured');
    return res.status(500).json({ error: 'Server misconfigured' });
  }

  let keysMatch = sameKey(apiKey, expectedKey);

  // Transición al rotar: apps ya abiertas siguen con la clave anterior hasta recargar.
  const previousKey = process.env.API_SECRET_PREVIOUS;
  if (!keysMatch && previousKey && sameKey(apiKey, previousKey)) {
    logger.warn('⚠️ Cliente con API_SECRET_PREVIOUS (recargar la app):', req.ip);
    keysMatch = true;
  }

  if (!keysMatch) {
    logger.warn('⚠️ Invalid API key attempt from:', req.ip);
    return res.status(403).json({ 
      error: 'Forbidden', 
      message: 'Invalid API key' 
    });
  }

  // API key válida, continuar
  next();
};
