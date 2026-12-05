/**
 * Tests del cliente HTTP único (`src/services/apiFetch.ts`): parseo de errores
 * y manejo de 401 (evento con el token usado; sin evento en el login por PIN).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiFetch, ApiError, AUTH_EXPIRED_EVENT } from '../src/services/apiFetch';
import { ApiClient } from '../src/core/services/api/client';

const fetchMock = vi.fn();
const dispatched: Event[] = [];
let storedToken: string | null = null;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

beforeEach(() => {
  dispatched.length = 0;
  storedToken = 'tok-1';
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('localStorage', { getItem: () => storedToken });
  vi.stubGlobal('window', { dispatchEvent: (e: Event) => { dispatched.push(e); return true; } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiFetch errors', () => {
  it('keeps status, code and the Spanish message', async () => {
    fetchMock.mockResolvedValue(jsonResponse(409, { error: 'ROULETTE_ALREADY_COMPLETED', message: 'Ya reclamada' }));
    const err = await apiFetch('/api/x', { method: 'POST' }).catch(e => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(409);
    expect(err.message).toBe('Ya reclamada');
    expect(dispatched).toHaveLength(0);
  });

  it('dispatches AUTH_EXPIRED with the token that was sent on 401', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, { message: 'Sesión vencida' }));
    storedToken = 'tok-1';
    const p = apiFetch('/api/x');
    storedToken = 'tok-2'; // login nuevo mientras la petición vuela
    await p.catch(() => undefined);
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0].type).toBe(AUTH_EXPIRED_EVENT);
    expect((dispatched[0] as CustomEvent).detail.token).toBe('tok-1');
  });

  it('does not dispatch AUTH_EXPIRED for a wrong PIN on the login endpoint', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, { message: 'PIN incorrecto' }));
    const err = await ApiClient.post('/api/child-auth/login', { userId: 1, pin: '0000' }).catch(e => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(401);
    expect(dispatched).toHaveLength(0);
  });
});
