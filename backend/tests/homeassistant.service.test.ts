/**
 * Tests de `HomeAssistantService.executeAction` para acciones `call_service`
 * (`src/services/homeassistant.service.ts`).
 *
 * El caso que motiva estos tests: `script.turn_on` responde 200 apenas el
 * script ARRANCA, así que un script que fallaba a mitad de camino quedaba
 * reportado como ejecutado. Llamar al script como servicio propio
 * (`/api/services/script/<object_id>`) bloquea hasta que termina y devuelve
 * no-2xx si un paso falla.
 *
 * Todo el I/O está mockeado: `fetch` global y el pool de MySQL que usa
 * `getNetworkMode`. Nada toca Home Assistant ni la base.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../src/services/mysql.js', () => ({
  pool: {
    execute: vi.fn(async () => [[{ config_value: 'external' }], []]),
  },
}));

import {
  HomeAssistantService,
  HA_REQUEST_TIMEOUT_MS,
  HA_SCRIPT_TIMEOUT_MS,
} from '../src/services/homeassistant.service.js';

const HA_URL = 'https://ha.example.test';

const fetchMock = vi.fn();

function haResponse(status: number): Response {
  return new Response(status === 200 ? '[]' : 'error', {
    status,
    statusText: status === 200 ? 'OK' : 'Internal Server Error',
  });
}

function lastRequest(): { url: string; body: unknown } {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1] as [string, RequestInit];
  return { url, body: JSON.parse(String(init.body)) };
}

beforeEach(() => {
  vi.stubEnv('HA_TOKEN', 'test-ha-token-not-a-real-token');
  vi.stubEnv('HA_URL_EXTERNAL', HA_URL);
  vi.stubEnv('HA_URL_INTERNAL', '');
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('HomeAssistantService.executeAction — script.turn_on sobre una entidad script', () => {
  const scriptAction = {
    type: 'call_service' as const,
    entity_id: 'script.chichi_youtube',
    service: 'script.turn_on',
  };

  it('llama al script como servicio propio (bloqueante), sin entity_id en el body', async () => {
    fetchMock.mockResolvedValue(haResponse(200));

    await HomeAssistantService.executeAction(scriptAction);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const { url, body } = lastRequest();
    expect(url).toBe(`${HA_URL}/api/services/script/chichi_youtube`);
    expect(body).toEqual({});
  });

  it('devuelve true cuando Home Assistant responde 200', async () => {
    fetchMock.mockResolvedValue(haResponse(200));

    const executed = await HomeAssistantService.executeAction(scriptAction);

    expect(executed).toBe(true);
  });

  it('devuelve false y loguea servicio, entidad y status cuando Home Assistant responde 500', async () => {
    fetchMock.mockResolvedValue(haResponse(500));

    const executed = await HomeAssistantService.executeAction(scriptAction);

    expect(executed).toBe(false);
    const logged = vi.mocked(console.error).mock.calls
      .map(args => args.map(String).join(' '))
      .join('\n');
    expect(logged).toContain('script.turn_on');
    expect(logged).toContain('script.chichi_youtube');
    expect(logged).toContain('500');
  });

  it('devuelve false cuando la llamada se corta por timeout', async () => {
    fetchMock.mockRejectedValue(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));

    const executed = await HomeAssistantService.executeAction(scriptAction);

    expect(executed).toBe(false);
  });

  it('usa el timeout largo para la llamada bloqueante', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockResolvedValue(haResponse(200));

    await HomeAssistantService.executeAction(scriptAction);

    expect(HA_SCRIPT_TIMEOUT_MS).toBeGreaterThan(HA_REQUEST_TIMEOUT_MS);
    expect(timeoutSpy).toHaveBeenCalledTimes(1);
    expect(timeoutSpy).toHaveBeenCalledWith(HA_SCRIPT_TIMEOUT_MS);
  });

  it('manda las variables del script como body', async () => {
    fetchMock.mockResolvedValue(haResponse(200));

    await HomeAssistantService.executeAction({ ...scriptAction, data: { variables: { minutes: 30 } } });

    expect(lastRequest().body).toEqual({ minutes: 30 });
  });
});

describe('HomeAssistantService.executeAction — cualquier otro servicio', () => {
  const lightAction = {
    type: 'call_service' as const,
    entity_id: 'light.cuarto',
    service: 'light.turn_on',
    data: { brightness: 200 },
  };

  it('sigue llamando a /api/services/<domain>/<service> con entity_id en el body', async () => {
    fetchMock.mockResolvedValue(haResponse(200));

    const executed = await HomeAssistantService.executeAction(lightAction);

    expect(executed).toBe(true);
    const { url, body } = lastRequest();
    expect(url).toBe(`${HA_URL}/api/services/light/turn_on`);
    expect(body).toEqual({ entity_id: 'light.cuarto', brightness: 200 });
  });

  it('mantiene el timeout corto por defecto', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockResolvedValue(haResponse(200));

    await HomeAssistantService.executeAction(lightAction);

    expect(timeoutSpy).toHaveBeenCalledTimes(1);
    expect(timeoutSpy).toHaveBeenCalledWith(HA_REQUEST_TIMEOUT_MS);
  });

  it('script.turn_on sobre una entidad que no es un script no usa la llamada bloqueante', async () => {
    fetchMock.mockResolvedValue(haResponse(200));

    await HomeAssistantService.executeAction({
      type: 'call_service',
      entity_id: 'group.scripts_tele',
      service: 'script.turn_on',
    });

    const { url, body } = lastRequest();
    expect(url).toBe(`${HA_URL}/api/services/script/turn_on`);
    expect(body).toEqual({ entity_id: 'group.scripts_tele' });
  });
});
