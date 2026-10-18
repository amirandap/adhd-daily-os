import dns from 'node:dns/promises';
import net from 'node:net';
import { pool } from './database.js';

const MAX_ICS_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_URL_LENGTH = 2048;

export class CalendarFeedError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = 'CalendarFeedError';
  }
}

/** Convierte webcal:// a https:// y rechaza todo lo que no sea una URL HTTPS pública sin credenciales. */
export function normalizeFeedUrl(raw: string): string {
  if (typeof raw !== 'string' || raw.length > MAX_URL_LENGTH) {
    throw new CalendarFeedError(400, 'CALENDAR_INVALID_URL', 'La dirección del calendario no es válida.');
  }
  let url: URL;
  try { url = new URL(raw.trim().replace(/^webcal:/i, 'https:')); }
  catch { throw new CalendarFeedError(400, 'CALENDAR_INVALID_URL', 'La dirección del calendario no es válida.'); }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
    throw new CalendarFeedError(400, 'CALENDAR_INVALID_URL', 'Usa una dirección HTTPS o webcal, sin usuario, contraseña ni puerto.');
  }
  return url.toString();
}

/** Loopback, redes privadas, link-local (incluye el metadata de nube 169.254.x) y rangos reservados. */
export function isPrivateAddress(address: string): boolean {
  if (net.isIPv4(address)) {
    const [a, b] = address.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127)
      || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (net.isIPv6(address)) {
    const value = address.toLowerCase();
    if (value === '::1' || value === '::') return true;
    const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return /^f[cd]/.test(value) || /^fe[89ab]/.test(value);
  }
  return true; // lo que no es una IP válida no se considera público
}

type Lookup = (hostname: string) => Promise<Array<{ address: string }>>;
const defaultLookup: Lookup = hostname => dns.lookup(hostname, { all: true });

export async function assertPublicHost(hostname: string, lookup: Lookup = defaultLookup): Promise<void> {
  if (net.isIP(hostname)) {
    if (isPrivateAddress(hostname)) throw new CalendarFeedError(400, 'CALENDAR_PRIVATE_HOST', 'Esa dirección no es pública.');
    return;
  }
  let addresses: Array<{ address: string }>;
  try { addresses = await lookup(hostname); }
  catch { throw new CalendarFeedError(502, 'CALENDAR_UNREACHABLE', 'No se encontró el servidor del calendario.'); }
  if (!addresses.length || addresses.some(item => isPrivateAddress(item.address))) {
    throw new CalendarFeedError(400, 'CALENDAR_PRIVATE_HOST', 'Esa dirección no es pública.');
  }
}

export interface FetchDeps { fetchImpl?: typeof fetch; lookup?: Lookup }

/** Descarga el .ics validando cada salto de redirección, con tope de tiempo y de tamaño. */
export async function fetchIcs(feedUrl: string, deps: FetchDeps = {}): Promise<string> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  let current = normalizeFeedUrl(feedUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHost(new URL(current).hostname, deps.lookup);
    let response: Response;
    try {
      response = await fetchImpl(current, {
        redirect: 'manual', headers: { Accept: 'text/calendar' }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch {
      throw new CalendarFeedError(502, 'CALENDAR_UNREACHABLE', 'No se pudo conectar con el calendario.');
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new CalendarFeedError(502, 'CALENDAR_BAD_REDIRECT', 'El calendario redirigió sin destino.');
      current = normalizeFeedUrl(new URL(location, current).toString());
      continue;
    }
    if (!response.ok) {
      throw new CalendarFeedError(502, 'CALENDAR_HTTP_ERROR', `El calendario respondió con error ${response.status}. Revisa que la dirección sea pública.`);
    }
    if (Number(response.headers.get('content-length')) > MAX_ICS_BYTES) {
      throw new CalendarFeedError(413, 'CALENDAR_TOO_LARGE', 'El calendario supera el límite de 2 MB.');
    }
    const body = Buffer.from(await response.arrayBuffer());
    if (body.byteLength > MAX_ICS_BYTES) throw new CalendarFeedError(413, 'CALENDAR_TOO_LARGE', 'El calendario supera el límite de 2 MB.');
    const text = body.toString('utf8');
    if (!text.trimStart().startsWith('BEGIN:VCALENDAR')) {
      throw new CalendarFeedError(422, 'CALENDAR_NOT_ICS', 'La dirección no devuelve un calendario iCal (.ics).');
    }
    return text;
  }
  throw new CalendarFeedError(502, 'CALENDAR_BAD_REDIRECT', 'Demasiadas redirecciones.');
}

/** Muestra solo el servidor, nunca la ruta: en direcciones secretas la ruta ES la contraseña. */
export function describeFeedHost(feedUrl: string): string {
  try { return new URL(feedUrl).hostname; } catch { return ''; }
}

export interface FeedStatus {
  connected: boolean;
  host?: string;
  lastSyncedAt?: string | null;
  lastError?: string | null;
}

interface FeedRow { feed_url: string; last_synced_at: Date | null; last_error: string | null }

async function readRow(childId: number): Promise<FeedRow | undefined> {
  const [rows] = await pool.execute(
    'SELECT feed_url, last_synced_at, last_error FROM child_calendar_feeds WHERE child_id=?', [childId],
  ) as [FeedRow[], unknown];
  return rows[0];
}

export async function getFeedStatus(childId: number): Promise<FeedStatus> {
  const row = await readRow(childId);
  if (!row) return { connected: false };
  return {
    connected: true, host: describeFeedHost(row.feed_url),
    lastSyncedAt: row.last_synced_at ? new Date(row.last_synced_at).toISOString() : null,
    lastError: row.last_error,
  };
}

const cache = new Map<number, { text: string; at: number }>();

/** Valida bajando el .ics ANTES de guardar: una dirección rota no reemplaza a una que funciona. */
export async function saveFeed(childId: number, rawUrl: string, deps: FetchDeps = {}): Promise<FeedStatus> {
  const url = normalizeFeedUrl(rawUrl);
  const text = await fetchIcs(url, deps);
  await pool.execute(
    `INSERT INTO child_calendar_feeds (child_id, feed_url, last_synced_at, last_error) VALUES (?, ?, NOW(), NULL)
     ON DUPLICATE KEY UPDATE feed_url=VALUES(feed_url), last_synced_at=NOW(), last_error=NULL`,
    [childId, url],
  );
  cache.set(childId, { text, at: Date.now() });
  return getFeedStatus(childId);
}

export async function deleteFeed(childId: number): Promise<void> {
  await pool.execute('DELETE FROM child_calendar_feeds WHERE child_id=?', [childId]);
  cache.delete(childId);
}

/** .ics del niño: cache de 5 min; si la descarga falla, sirve la última copia buena. */
export async function getFeedIcs(childId: number, refresh = false, deps: FetchDeps = {}): Promise<string> {
  const cached = cache.get(childId);
  if (cached && !refresh && Date.now() - cached.at < CACHE_TTL_MS) return cached.text;
  const row = await readRow(childId);
  if (!row) throw new CalendarFeedError(404, 'CALENDAR_NOT_CONNECTED', 'Este perfil no tiene un calendario conectado.');
  try {
    const text = await fetchIcs(row.feed_url, deps);
    await pool.execute('UPDATE child_calendar_feeds SET last_synced_at=NOW(), last_error=NULL WHERE child_id=?', [childId]);
    cache.set(childId, { text, at: Date.now() });
    return text;
  } catch (error) {
    const message = error instanceof CalendarFeedError ? error.message : 'No se pudo actualizar el calendario.';
    await pool.execute('UPDATE child_calendar_feeds SET last_error=? WHERE child_id=?', [message.slice(0, 255), childId]);
    if (cached) return cached.text;
    throw error;
  }
}
