/**
 * Sesión de embed de SOLO LECTURA (iframe de Home Assistant → /embed/timeline).
 *
 * El token viaja en el FRAGMENTO de la URL (`/embed/timeline#t=<token>`): el
 * navegador nunca lo envía al servidor, así que no queda en el access log de
 * nginx ni en el header Referer. Al arrancar se mueve a memoria (y a
 * sessionStorage, para sobrevivir a un reload dentro del iframe) y se borra de la
 * URL con `history.replaceState`. Cada petición lo manda como `X-Embed-Token`.
 *
 * Se resuelve UNA vez, antes de montar React (ver main.tsx), para que el primer
 * render ya sepa si es una sesión embed.
 */

export const EMBED_PATH_PREFIX = '/embed/';
export const EMBED_TOKEN_HEADER = 'X-Embed-Token';

const STORAGE_KEY = 'chichi:embedToken';
const HASH_PARAM = 't';

let embedToken: string | null = null;

const readStoredToken = (): string | null => {
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null; // storage bloqueado en un iframe de terceros
  }
};

const persistToken = (token: string): void => {
  try {
    sessionStorage.setItem(STORAGE_KEY, token);
  } catch {
    /* solo memoria */
  }
};

/** Lee `#t=<token>` y devuelve [token, hash restante sin el parámetro]. */
export function extractTokenFromHash(hash: string): { token: string | null; rest: string } {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const token = params.get(HASH_PARAM)?.trim() || null;
  params.delete(HASH_PARAM);
  const rest = params.toString();
  return { token, rest: rest ? `#${rest}` : '' };
}

/**
 * Inicializa la sesión embed si la ruta es /embed/*. Idempotente.
 * Devuelve true si hay una sesión embed activa (con o sin token todavía válido).
 */
export function initEmbedSession(location: Location = window.location, history: History = window.history): boolean {
  if (!location.pathname.startsWith(EMBED_PATH_PREFIX)) return false;

  const { token, rest } = extractTokenFromHash(location.hash);
  if (token) {
    embedToken = token;
    persistToken(token);
    // Fuera de la URL: ni historial, ni capturas, ni "copiar enlace" lo filtran.
    history.replaceState(history.state, '', `${location.pathname}${location.search}${rest}`);
  } else if (!embedToken) {
    embedToken = readStoredToken();
  }
  return true;
}

export const getEmbedToken = (): string | null => embedToken;

/** true en /embed/*: la app corre dentro de un iframe de solo lectura. */
export const isEmbedSession = (): boolean => embedToken !== null || window.location.pathname.startsWith(EMBED_PATH_PREFIX);

/** Solo para tests. */
export function resetEmbedSessionForTests(): void {
  embedToken = null;
  try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* noop */ }
}
