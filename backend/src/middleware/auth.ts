import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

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
