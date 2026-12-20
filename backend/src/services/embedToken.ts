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
 *
 * Dos alcances, cada uno con su propia lista de hashes (un token nunca sirve en el otro):
 *   - `read`        (EMBED_TOKEN_SHA256)             → solo GET del allowlist del timeline.
 *   - `interactive` (EMBED_INTERACTIVE_TOKEN_SHA256) → lo anterior + categorías (GET) + las
 *     3 escrituras que Chichi hace sola (completar tarea, canjear premio, deshacer su canje).
 * Si un mismo hash está en ambas listas se trata como `read` (mínimo privilegio).
 */

export type EmbedScope = 'read' | 'interactive';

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

const parseHashes = (raw: string, envName: string): Buffer[] =>
  raw
    .split(',')
    .map(entry => entry.trim().toLowerCase())
    .filter(entry => entry.length > 0)
    .flatMap(entry => {
      if (HASH_HEX_PATTERN.test(entry)) return [Buffer.from(entry, 'hex')];
      logger.warn(`⚠️ [embed] ${envName} contiene una entrada que no es un SHA-256 hex de 64 caracteres; se ignora`);
      return [];
    });

/** Lista de hashes de un env, cacheada mientras el valor del env no cambie. */
const makeHashReader = (envName: string) => {
  let cachedRaw: string | undefined;
  let cachedHashes: Buffer[] = [];
  return (): Buffer[] => {
    const raw = process.env[envName] ?? '';
    if (raw === cachedRaw) return cachedHashes;
    cachedRaw = raw;
    cachedHashes = parseHashes(raw, envName);
    return cachedHashes;
  };
};

/** Hashes válidos del token de SOLO LECTURA (`EMBED_TOKEN_SHA256`). */
export const getEmbedTokenHashes = makeHashReader('EMBED_TOKEN_SHA256');
/** Hashes válidos del token INTERACTIVO (`EMBED_INTERACTIVE_TOKEN_SHA256`). */
export const getEmbedInteractiveTokenHashes = makeHashReader('EMBED_INTERACTIVE_TOKEN_SHA256');

export const isEmbedEnabled = (): boolean =>
  getEmbedTokenHashes().length > 0 || getEmbedInteractiveTokenHashes().length > 0;

/**
 * Compara en tiempo constante el hash del candidato contra TODOS los hashes dados
 * (sin salir en el primer acierto, para no filtrar cuál coincidió).
 */
const matchesAny = (candidate: Buffer, hashes: readonly Buffer[]): boolean => {
  let matched = false;
  for (const expected of hashes) {
    if (crypto.timingSafeEqual(candidate, expected)) matched = true;
  }
  return matched;
};

/**
 * Alcance del token recibido, o null si no es válido. Evalúa SIEMPRE ambas listas
 * (tiempo constante) y, si el hash está en las dos, devuelve `read`.
 */
export const resolveEmbedScope = (token: unknown): EmbedScope | null => {
  if (typeof token !== 'string') return null;
  if (token.length < TOKEN_MIN_LENGTH || token.length > TOKEN_MAX_LENGTH) return null;

  const candidate = hashEmbedToken(token);
  const isRead = matchesAny(candidate, getEmbedTokenHashes());
  const isInteractive = matchesAny(candidate, getEmbedInteractiveTokenHashes());
  if (isRead) return 'read';
  return isInteractive ? 'interactive' : null;
};

export const verifyEmbedToken = (token: unknown): boolean => resolveEmbedScope(token) !== null;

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

/**
 * Lecturas extra del alcance `interactive`: las categorías (shared taxonomy, sin datos
 * de la niña) que necesitan la tienda y los incentivos para agrupar sus fichas.
 */
const EMBED_INTERACTIVE_EXTRA_READS: readonly RegExp[] = [
  /^\/api\/categories\/?$/,
  /^\/api\/categories\/type\/(skill|task_type|reward_type|time_slot)\/?$/,
];

/**
 * ÚNICAS escrituras del alcance `interactive`: exactamente lo que la niña hace sola en
 * la app (sin PIN de padre). Todo lo demás —CRUD de tareas/premios/categorías, ajustes,
 * supermercado, rutinas, perfiles, bonos/monedas manuales, uncomplete, ruleta,
 * castigos, unclaim/devoluciones de un padre— sigue en 403.
 */
export interface EmbedWriteRule {
  method: 'POST';
  path: RegExp;
  /** Etiqueta estable para el log de auditoría (sin ids). */
  label: string;
}

export const EMBED_INTERACTIVE_WRITE_ALLOWLIST: readonly EmbedWriteRule[] = [
  { method: 'POST', path: /^\/api\/progress\/complete\/?$/, label: 'POST /api/progress/complete' },
  { method: 'POST', path: /^\/api\/rewards\/[A-Za-z0-9_-]+\/redeem\/?$/, label: 'POST /api/rewards/:id/redeem' },
  { method: 'POST', path: /^\/api\/rewards\/redemptions\/\d+\/undo\/?$/, label: 'POST /api/rewards/redemptions/:id/undo' },
];

/** Regla de escritura que autoriza esta petición, o undefined si el alcance `interactive` no la permite. */
export const findEmbedInteractiveWrite = (method: string, path: string): EmbedWriteRule | undefined =>
  EMBED_INTERACTIVE_WRITE_ALLOWLIST.find(rule => rule.method === method.toUpperCase() && rule.path.test(path));

export const isEmbedInteractiveReadAllowed = (method: string, path: string): boolean =>
  isEmbedReadAllowed(method, path) ||
  (READ_METHODS.has(method.toUpperCase()) && EMBED_INTERACTIVE_EXTRA_READS.some(pattern => pattern.test(path)));

/** ¿Puede este alcance hacer esta petición? (lectura o escritura de la lista blanca). */
export const isEmbedRequestAllowed = (scope: EmbedScope, method: string, path: string): boolean => {
  if (scope === 'read') return isEmbedReadAllowed(method, path);
  return isEmbedInteractiveReadAllowed(method, path) || findEmbedInteractiveWrite(method, path) !== undefined;
};
