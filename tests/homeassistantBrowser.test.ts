/**
 * Tests de `executeHAAction` (`src/services/homeassistant.browser.ts`), el
 * fallback que dispara la acción de Home Assistant desde el navegador cuando
 * el backend no pudo.
 *
 * `script.turn_on` responde 200 apenas el script ARRANCA: si el fallback lo
 * usara, un script que falla a mitad de camino se daría por activado y nadie
 * le avisaría a papá. Igual que el backend, una entidad `script.<object_id>`
 * se llama como servicio propio, que bloquea hasta que el script termina.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  executeHAAction,
  HA_BROWSER_SCRIPT_TIMEOUT_MS,
  type HAAction,
} from '../src/services/homeassistant.browser';

const HA_URL = 'http://ha.example.test:8123';

const fetchMock = vi.fn();

const scriptAction: HAAction = {
  type: 'call_service',
  entity_id: 'script.chichi_youtube',
  service: 'script.turn_on',
};

function lastRequest(): { url: string; body: unknown } {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1] as [string, RequestInit];
  return { url, body: JSON.parse(String(init.body)) };
}

beforeEach(() => {
  const config = JSON.stringify({ enabled: true, url: HA_URL, token: 'test-ha-token-not-a-real-token' });
  vi.stubGlobal('localStorage', { getItem: () => config, setItem: () => {} });
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('executeHAAction (navegador) — script.turn_on sobre una entidad script', () => {
  it('llama al script como servicio propio (bloqueante), sin entity_id y con el timeout largo', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockResolvedValue(new Response('[]', { status: 200 }));

    const ok = await executeHAAction(scriptAction);

    expect(ok).toBe(true);
    const { url, body } = lastRequest();
    expect(url).toBe(`${HA_URL}/api/services/script/chichi_youtube`);
    expect(body).toEqual({});
    expect(timeoutSpy).toHaveBeenCalledWith(HA_BROWSER_SCRIPT_TIMEOUT_MS);
  });

  it('devuelve false cuando el script falla (500)', async () => {
    fetchMock.mockResolvedValue(new Response('error', { status: 500 }));

    const ok = await executeHAAction(scriptAction);

    expect(ok).toBe(false);
  });
});

describe('executeHAAction (navegador) — cualquier otro servicio', () => {
  it('sigue llamando a /api/services/<domain>/<service> con entity_id en el body', async () => {
    fetchMock.mockResolvedValue(new Response('[]', { status: 200 }));

    const ok = await executeHAAction({
      type: 'call_service',
      entity_id: 'light.cuarto',
      service: 'light.turn_on',
      data: { brightness: 200 },
    });

    expect(ok).toBe(true);
    const { url, body } = lastRequest();
    expect(url).toBe(`${HA_URL}/api/services/light/turn_on`);
    expect(body).toEqual({ entity_id: 'light.cuarto', brightness: 200 });
  });
});
