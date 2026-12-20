import crypto from 'crypto';
import { logger } from '../utils/logger.js';

/**
 * Token de embed de SOLO LECTURA para mostrar el timeline (/embed/timeline) en un
 * iframe de Home Assistant sin pedir el PIN.
 *
 * Modelo: el token real vive únicamente en la tarjeta de HA. El servidor guarda
 * SOLO su hash SHA-256 en `EMBED_TOKEN_SHA256` (Doppler `CHICHIRUTINAS_BACKEND_ENV`),
 * así que una fuga del .env no revela el token. Acepta varios hashes separados por
 * coma para rotar sin corte (hash viejo + nuevo un rato). Quitar el hash = revocar.
 * Generar/rotar: `npm run embed:token` (backend/scripts/embed-token.ts).
 */

/** Niña a la que da acceso el token (producción real: child_id = 2). */
export const EMBED_CHILD_ID = (() => {
  const parsed = Number.parseInt(process.env.EMBED_CHILD_ID ?? '2', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 2;
})();

const TOKEN_MIN_LENGTH = 32;
const TOKEN_MAX_LENGTH = 256;
const HASH_HEX_PATTERN = /^[a-f0-9]{64}$/;

export const hashEmbedToken = (token: string): Buffer =>
  crypto.createHash('sha256').update(token, 'utf8').digest();

let cachedRaw: string | undefined;
let cachedHashes: Buffer[] = [];

/** Hashes válidos configurados (cacheados mientras el valor del env no cambie). */
export const getEmbedTokenHashes = (): Buffer[] => {
  const raw = process.env.EMBED_TOKEN_SHA256 ?? '';
  if (raw === cachedRaw) return cachedHashes;

  cachedRaw = raw;
  cachedHashes = raw
    .split(',')
    .map(entry => entry.trim().toLowerCase())
    .filter(entry => entry.length > 0)
    .flatMap(entry => {
      if (HASH_HEX_PATTERN.test(entry)) return [Buffer.from(entry, 'hex')];
      logger.warn('⚠️ [embed] EMBED_TOKEN_SHA256 contiene una entrada que no es un SHA-256 hex de 64 caracteres; se ignora');
      return [];
    });
  return cachedHashes;
};

export const isEmbedEnabled = (): boolean => getEmbedTokenHashes().length > 0;

/**
 * Compara en tiempo constante el hash del token recibido contra TODOS los hashes
 * configurados (sin salir en el primer acierto, para no filtrar cuál coincidió).
 */
export const verifyEmbedToken = (token: unknown): boolean => {
  if (typeof token !== 'string') return false;
  if (token.length < TOKEN_MIN_LENGTH || token.length > TOKEN_MAX_LENGTH) return false;

  const hashes = getEmbedTokenHashes();
  if (hashes.length === 0) return false;

  const candidate = hashEmbedToken(token);
  let matched = false;
  for (const expected of hashes) {
    if (crypto.timingSafeEqual(candidate, expected)) matched = true;
  }
  return matched;
};

/**
 * Lo único que el token puede LEER (GET/HEAD) — exactamente lo que consume
 * TimelineView. Cualquier otra ruta o método responde 403 aunque el token sea válido.
 */
const EMBED_READ_ALLOWLIST: readonly RegExp[] = [
  /^\/api\/embed\/status\/?$/,
  /^\/api\/tasks\/?$/,
  /^\/api\/tasks\/consistency\/?$/,
  /^\/api\/progress\/?$/,
  /^\/api\/stats\/?$/,
  /^\/api\/routine\/?$/,
  /^\/api\/rewards\/?$/,
  /^\/api\/settings\/(task-deadline|timeline-rescroll|sensory)\/?$/,
];

const READ_METHODS = new Set(['GET', 'HEAD']);

export const isEmbedReadAllowed = (method: string, path: string): boolean =>
  READ_METHODS.has(method.toUpperCase()) && EMBED_READ_ALLOWLIST.some(pattern => pattern.test(path));
