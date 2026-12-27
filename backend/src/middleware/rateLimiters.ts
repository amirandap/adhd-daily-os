import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import type { Request } from 'express';

const NODE_ENV = process.env.NODE_ENV || 'development';

// NOTE: Esta es una app familiar — múltiples dispositivos (niño + papá + mamá)
// pueden compartir la misma IP pública (NAT del router doméstico). Por eso
// usamos la API key como discriminador cuando está presente.
export const rateLimitKey = (req: Request): string => {
  const apiKey = req.header('X-API-Key');
  // Diferenciar por API key para no compartir cupo entre familias detrás del
  // mismo NAT. Caemos a IP si no hay key (debería ser raro).
  return apiKey ? `key:${apiKey}` : `ip:${ipKeyGenerator(req.ip ?? 'unknown')}`;
};

// Stricter rate limit SOLO para writes (POST/PUT/DELETE/PATCH).
// El niño puede tocar 5+ tareas seguidas → necesitamos margen amplio.
// 500 writes / 15 min = ~33 writes/min sostenido (más que suficiente).
//
// Se aplica en la DEFINICIÓN de cada ruta sensible (redeem, roulette/spin,
// roulette/complete, punishments/:id/apply) y no por path desde server.ts:
// montarlo por path duplicaba la ruta, así que renombrarla desactivaba el
// anti-binge en silencio.
export const strictLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: NODE_ENV === 'production' ? 500 : 2000,
  message: { error: 'Demasiadas acciones seguidas, espera un momento.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method === 'GET',
  keyGenerator: rateLimitKey
});
