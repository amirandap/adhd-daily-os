/**
 * Sesión embed de solo lectura (iframe de Home Assistant → /embed/timeline#t=<token>):
 * el token sale del fragmento, se quita de la URL y viaja como X-Embed-Token
 * (nunca junto a un Bearer de login guardado en el navegador).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  extractTokenFromHash,
  getEmbedToken,
  initEmbedSession,
  resetEmbedSessionForTests,
} from '../src/services/embedSession';
import { apiFetch, AUTH_EXPIRED_EVENT } from '../src/services/apiFetch';

const TOKEN = 'cre_Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MDEyMzQ1Njc4OTA';

const fakeLocation = (pathname: string, hash = '', search = '') => ({ pathname, hash, search }) as Location;
const fakeHistory = () => {
  const replaceState = vi.fn();
  return { history: { state: null, replaceState } as unknown as History, replaceState };
};

beforeEach(() => resetEmbedSessionForTests());

describe('extractTokenFromHash', () => {
  it('lee #t= y devuelve el resto del hash sin el token', () => {
    expect(extractTokenFromHash(`#t=${TOKEN}`)).toEqual({ token: TOKEN, rest: '' });
    expect(extractTokenFromHash(`#t=${TOKEN}&x=1`)).toEqual({ token: TOKEN, rest: '#x=1' });
  });

  it('sin token devuelve null', () => {
    expect(extractTokenFromHash('')).toEqual({ token: null, rest: '' });
    expect(extractTokenFromHash('#t=').token).toBeNull();
    expect(extractTokenFromHash('#otro=1').token).toBeNull();
  });
});

describe('initEmbedSession', () => {
  it('guarda el token en memoria y lo borra de la URL con replaceState', () => {
    const { history, replaceState } = fakeHistory();
    expect(initEmbedSession(fakeLocation('/embed/timeline', `#t=${TOKEN}`, '?height=500'), history)).toBe(true);
    expect(getEmbedToken()).toBe(TOKEN);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/embed/timeline?height=500');
    expect(JSON.stringify(replaceState.mock.calls)).not.toContain(TOKEN);
  });

  it('fuera de /embed/ ignora el fragmento (la app normal no queda en modo embed)', () => {
    const { history, replaceState } = fakeHistory();
    expect(initEmbedSession(fakeLocation('/timeline', `#t=${TOKEN}`), history)).toBe(false);
    expect(getEmbedToken()).toBeNull();
    expect(replaceState).not.toHaveBeenCalled();
  });

  it('en /embed/ sin token no hay sesión de lectura', () => {
    const { history } = fakeHistory();
    expect(initEmbedSession(fakeLocation('/embed/timeline'), history)).toBe(true);
    expect(getEmbedToken()).toBeNull();
  });
});

describe('apiFetch en sesión embed', () => {
  const fetchMock = vi.fn();
  const dispatched: Event[] = [];

  beforeEach(() => {
    dispatched.length = 0;
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('localStorage', { getItem: () => 'login-jwt-guardado' });
    vi.stubGlobal('window', { dispatchEvent: (e: Event) => { dispatched.push(e); return true; } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('manda X-Embed-Token y NUNCA el Bearer de un login guardado', async () => {
    initEmbedSession(fakeLocation('/embed/timeline', `#t=${TOKEN}`), fakeHistory().history);
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    await apiFetch('/api/tasks');
    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.get('X-Embed-Token')).toBe(TOKEN);
    expect(headers.get('Authorization')).toBeNull();
  });

  it('un 401 en embed (token revocado) no dispara el cierre de sesión global', async () => {
    initEmbedSession(fakeLocation('/embed/timeline', `#t=${TOKEN}`), fakeHistory().history);
    fetchMock.mockResolvedValue(new Response('{"error":"invalid_embed_token"}', { status: 401 }));
    await apiFetch('/api/embed/status').catch(() => undefined);
    expect(dispatched.filter(e => e.type === AUTH_EXPIRED_EVENT)).toHaveLength(0);
  });

  it('fuera de embed sigue usando el Bearer y no manda X-Embed-Token', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    await apiFetch('/api/tasks');
    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer login-jwt-guardado');
    expect(headers.get('X-Embed-Token')).toBeNull();
  });
});
