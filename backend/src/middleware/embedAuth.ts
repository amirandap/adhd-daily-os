import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import {
  EMBED_CHILD_ID,
  findEmbedInteractiveWrite,
  isEmbedEnabled,
  isEmbedReadAllowed,
  isEmbedRequestAllowed,
  resolveEmbedScope,
  type EmbedScope,
} from '../services/embedToken.js';
import { logger } from '../utils/logger.js';

export const EMBED_TOKEN_HEADER = 'x-embed-token';

const FAILED_ATTEMPTS_WINDOW_MS = 15 * 60 * 1000;
const FAILED_ATTEMPTS_MAX = 20;

const WRITE_WINDOW_MS = 10 * 60 * 1000;
/** Chichi completa ~15 actividades al día; 60 escrituras/10 min cubre ráfagas legítimas y frena un script. */
const WRITE_MAX = 60;

const SAFE_METHODS = new Set(['GET', 'HEAD']);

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

/**
 * Límite propio de las ESCRITURAS del token interactivo (cuenta todas, también las
 * que fallan en la ruta: un script no gana nada reintentando), por IP. Es aparte del
 * `strictLimiter` de cada ruta, que se comparte con el resto de la app por API key.
 */
export const embedWriteLimiter = rateLimit({
  windowMs: WRITE_WINDOW_MS,
  max: WRITE_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'too_many_embed_writes', message: 'Demasiadas acciones seguidas desde esta pantalla, espera un momento.' },
  keyGenerator: (req: Request) => `embed-write:${ipKeyGenerator(req.ip ?? 'unknown')}`,
});

const rejectEmbed = (res: Response, status: 401 | 403, error: string, message: string) =>
  res.status(status).json({ error, message });

/** Ruta apta para un log: solo `[A-Za-z0-9_\-./]`, sin query ni saltos de línea. */
const safePath = (path: string): string => path.replace(/[^\w\-./]/g, '?').slice(0, 120);

/**
 * Auditoría de cada escritura hecha con el token interactivo: ruta, hora y resultado.
 * Nunca incluye el token, ni el body, ni la IP del token (solo la IP de la petición).
 */
const auditInteractiveWrite = (req: Request, res: Response, label: string) => {
  const path = safePath(req.path);
  res.on('finish', () => {
    logger.info(
      `📝 [embed-audit] scope=interactive ${label} path=${path} status=${res.statusCode} ` +
      `child=${EMBED_CHILD_ID} ip=${req.ip} at=${new Date().toISOString()}`
    );
  });
};

const authenticateEmbed = (req: Request, res: Response, next: NextFunction) => {
  const header = req.headers[EMBED_TOKEN_HEADER];
  const scope: EmbedScope | null = Array.isArray(header) || !isEmbedEnabled() ? null : resolveEmbedScope(header);
  // Nunca se loguea el token: solo el motivo, la IP y la ruta.
  if (!scope) {
    logger.warn(`⚠️ [embed] token inválido o embed deshabilitado (${req.method} ${req.path}, ip=${req.ip})`);
    return rejectEmbed(res, 401, 'invalid_embed_token', 'Enlace de acceso inválido o revocado.');
  }

  // Lista blanca explícita por alcance; todo lo demás es 403 aunque el token sea válido.
  if (!isEmbedRequestAllowed(scope, req.method, req.path)) {
    logger.warn(`⚠️ [embed] petición fuera del allowlist del alcance ${scope} (${req.method} ${req.path})`);
    if (scope === 'read') {
      return rejectEmbed(res, 403, 'embed_read_only', 'El acceso embebido es de solo lectura.');
    }
    return rejectEmbed(res, 403, 'embed_not_allowed', 'Este acceso embebido no permite esa acción.');
  }

  // La identidad embed NO se mezcla con un login: se descarta cualquier Bearer
  // (extractChildId correría después) y no se fija userRole ni organizationId.
  // childId es SIEMPRE el del token, nunca uno del cliente (body, query o headers).
  delete req.headers.authorization;
  req.embed = true;
  req.embedScope = scope;
  req.childId = EMBED_CHILD_ID;

  if (scope === 'interactive' && !SAFE_METHODS.has(req.method.toUpperCase())) {
    const rule = findEmbedInteractiveWrite(req.method, req.path);
    if (rule) auditInteractiveWrite(req, res, rule.label);
    return embedWriteLimiter(req, res, next);
  }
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

// Reexporta para quien prefiera importar el chequeo de solo lectura desde el middleware.
export { isEmbedReadAllowed };
