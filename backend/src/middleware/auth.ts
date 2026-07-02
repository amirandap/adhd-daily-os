import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';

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
 * Optional middleware: extracts childId/organizationId/userId/role from Bearer JWT.
 * Does NOT reject requests without a JWT — falls through silently.
 * Routes use `req.childId ?? DEFAULT_CHILD_ID` / `req.organizationId ?? DEFAULT_ORGANIZATION_ID`
 * to get the effective child/organization.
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
      // Invalid/expired JWT — ignore, continue with DEFAULT_CHILD_ID
    }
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
