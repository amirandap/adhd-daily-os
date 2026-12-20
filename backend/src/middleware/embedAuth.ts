import type { Request, Response, NextFunction, RequestHandler } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { EMBED_CHILD_ID, isEmbedEnabled, isEmbedReadAllowed, verifyEmbedToken } from '../services/embedToken.js';
import { logger } from '../utils/logger.js';

export const EMBED_TOKEN_HEADER = 'x-embed-token';

const FAILED_ATTEMPTS_WINDOW_MS = 15 * 60 * 1000;
const FAILED_ATTEMPTS_MAX = 20;

/**
 * Freno de fuerza bruta: solo cuentan las respuestas de error (401/403) de
 * peticiones con X-Embed-Token, por IP. Las lecturas válidas (2xx) no consumen cupo.
 */
export const embedFailureLimiter = rateLimit({
  windowMs: FAILED_ATTEMPTS_WINDOW_MS,
  max: FAILED_ATTEMPTS_MAX,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'too_many_embed_attempts', message: 'Demasiados intentos con un token inválido.' },
  keyGenerator: (req: Request) => `embed:${ipKeyGenerator(req.ip ?? 'unknown')}`,
});

const rejectEmbed = (res: Response, status: 401 | 403, error: string, message: string) =>
  res.status(status).json({ error, message });

const authenticateEmbed = (req: Request, res: Response, next: NextFunction) => {
  const header = req.headers[EMBED_TOKEN_HEADER];
  // Nunca se loguea el token: solo el motivo, la IP y la ruta.
  if (Array.isArray(header) || !isEmbedEnabled() || !verifyEmbedToken(header)) {
    logger.warn(`⚠️ [embed] token inválido o embed deshabilitado (${req.method} ${req.path}, ip=${req.ip})`);
    return rejectEmbed(res, 401, 'invalid_embed_token', 'Enlace de acceso inválido o revocado.');
  }

  // Un token de embed es de solo lectura y solo para el allowlist del timeline.
  if (!isEmbedReadAllowed(req.method, req.path)) {
    logger.warn(`⚠️ [embed] petición fuera del allowlist de solo lectura (${req.method} ${req.path})`);
    return rejectEmbed(res, 403, 'embed_read_only', 'El acceso embebido es de solo lectura.');
  }

  // La identidad embed NO se mezcla con un login: se descarta cualquier Bearer
  // (extractChildId correría después) y no se fija userRole ni organizationId.
  delete req.headers.authorization;
  req.embed = true;
  req.childId = EMBED_CHILD_ID;
  next();
};

/**
 * Autentica peticiones con `X-Embed-Token`. Sin ese header no hace nada (el resto
 * de la app sigue igual). Montar DESPUÉS de apiKeyAuth y ANTES de extractChildId.
 */
export const embedAuth: RequestHandler = (req, res, next) => {
  if (req.headers[EMBED_TOKEN_HEADER] === undefined) return next();
  embedFailureLimiter(req, res, (err?: unknown) => {
    if (err) return next(err);
    authenticateEmbed(req, res, next);
  });
};
