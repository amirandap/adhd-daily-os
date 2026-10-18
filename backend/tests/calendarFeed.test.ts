import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock('../src/services/database.js', () => ({ pool: { execute: mocks.execute } }));

import {
  CalendarFeedError, assertPublicHost, describeFeedHost, fetchIcs, getFeedIcs, isPrivateAddress, normalizeFeedUrl, saveFeed,
} from '../src/services/calendarFeed.js';

const ICS = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';
const publicLookup = async () => [{ address: '142.250.1.1' }];
const ok = (body = ICS, headers: Record<string, string> = {}) => new Response(body, { status: 200, headers });
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });
const codeOf = async (promise: Promise<unknown>) => promise.then(() => 'ok', (e: CalendarFeedError) => e.code);

beforeEach(() => { mocks.execute.mockReset(); mocks.execute.mockResolvedValue([[], []]); });

describe('normalizeFeedUrl', () => {
  it('convierte webcal a https', () => {
    expect(normalizeFeedUrl('webcal://calendar.google.com/a.ics')).toBe('https://calendar.google.com/a.ics');
  });
  it.each(['http://x.com/a.ics', 'https://user:pw@x.com/a.ics', 'https://x.com:8443/a.ics', 'no es url', 'ftp://x.com/a'])(
    'rechaza %s', value => expect(() => normalizeFeedUrl(value)).toThrow(CalendarFeedError));
});

describe('isPrivateAddress', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.100.16.22', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1'])(
    '%s es privada', ip => expect(isPrivateAddress(ip)).toBe(true));
  it.each(['142.250.1.1', '8.8.8.8', '172.32.0.1', '2607:f8b0:4005::1'])(
    '%s es pública', ip => expect(isPrivateAddress(ip)).toBe(false));
});

describe('assertPublicHost', () => {
  it('rechaza un nombre que resuelve a una IP privada', async () => {
    expect(await codeOf(assertPublicHost('evil.test', async () => [{ address: '10.0.0.5' }]))).toBe('CALENDAR_PRIVATE_HOST');
  });
  it('rechaza si CUALQUIER respuesta DNS es privada', async () => {
    expect(await codeOf(assertPublicHost('mix.test', async () => [{ address: '8.8.8.8' }, { address: '127.0.0.1' }]))).toBe('CALENDAR_PRIVATE_HOST');
  });
  it('rechaza una IP literal privada', async () => {
    expect(await codeOf(assertPublicHost('169.254.169.254'))).toBe('CALENDAR_PRIVATE_HOST');
  });
});

describe('fetchIcs', () => {
  it('devuelve el .ics de una dirección pública', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(ok());
    expect(await fetchIcs('https://calendar.google.com/a.ics', { fetchImpl, lookup: publicLookup })).toBe(ICS);
  });
  it('sigue redirecciones válidas', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(redirect('https://other.example.com/b.ics')).mockResolvedValueOnce(ok());
    expect(await fetchIcs('https://calendar.google.com/a.ics', { fetchImpl, lookup: publicLookup })).toBe(ICS);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  it('bloquea una redirección hacia una red privada (SSRF)', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(redirect('https://internal.example.com/x'));
    const lookup = vi.fn().mockResolvedValueOnce([{ address: '8.8.8.8' }]).mockResolvedValueOnce([{ address: '10.0.0.9' }]);
    expect(await codeOf(fetchIcs('https://calendar.google.com/a.ics', { fetchImpl, lookup }))).toBe('CALENDAR_PRIVATE_HOST');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('bloquea una redirección a http', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(redirect('http://calendar.google.com/a.ics'));
    expect(await codeOf(fetchIcs('https://calendar.google.com/a.ics', { fetchImpl, lookup: publicLookup }))).toBe('CALENDAR_INVALID_URL');
  });
  it('corta redirecciones infinitas', async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => redirect('https://calendar.google.com/loop'));
    expect(await codeOf(fetchIcs('https://calendar.google.com/a.ics', { fetchImpl, lookup: publicLookup }))).toBe('CALENDAR_BAD_REDIRECT');
  });
  it('rechaza respuestas que no son iCal', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(ok('<html>login</html>'));
    expect(await codeOf(fetchIcs('https://calendar.google.com/a.ics', { fetchImpl, lookup: publicLookup }))).toBe('CALENDAR_NOT_ICS');
  });
  it('rechaza archivos de más de 2 MB', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(ok(ICS + 'x'.repeat(2 * 1024 * 1024)));
    expect(await codeOf(fetchIcs('https://calendar.google.com/a.ics', { fetchImpl, lookup: publicLookup }))).toBe('CALENDAR_TOO_LARGE');
  });
  it('traduce un 404 a un error legible', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('no', { status: 404 }));
    expect(await codeOf(fetchIcs('https://calendar.google.com/a.ics', { fetchImpl, lookup: publicLookup }))).toBe('CALENDAR_HTTP_ERROR');
  });
});

describe('describeFeedHost', () => {
  it('muestra solo el servidor, nunca la ruta secreta', () => {
    const host = describeFeedHost('https://calendar.google.com/calendar/ical/x/private-abc123/basic.ics');
    expect(host).toBe('calendar.google.com');
    expect(host).not.toContain('abc123');
  });
});

describe('saveFeed y getFeedIcs', () => {
  it('no guarda en la DB una dirección que no funciona', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('no', { status: 404 }));
    await expect(saveFeed(2, 'https://calendar.google.com/a.ics', { fetchImpl, lookup: publicLookup })).rejects.toBeInstanceOf(CalendarFeedError);
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it('guarda tras validar y sirve desde cache sin volver a descargar', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(ok());
    await saveFeed(3, 'https://calendar.google.com/a.ics', { fetchImpl, lookup: publicLookup });
    expect(mocks.execute).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO child_calendar_feeds'), [3, 'https://calendar.google.com/a.ics']);
    expect(await getFeedIcs(3, false, { fetchImpl, lookup: publicLookup })).toBe(ICS);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('si la descarga falla sirve la última copia buena y registra el error', async () => {
    const good = vi.fn().mockResolvedValue(ok());
    await saveFeed(4, 'https://calendar.google.com/a.ics', { fetchImpl: good, lookup: publicLookup });
    mocks.execute.mockImplementation(async (sql: string) => sql.startsWith('SELECT')
      ? [[{ feed_url: 'https://calendar.google.com/a.ics', last_synced_at: null, last_error: null }], []] : [[], []]);
    const bad = vi.fn().mockResolvedValue(new Response('x', { status: 500 }));
    expect(await getFeedIcs(4, true, { fetchImpl: bad, lookup: publicLookup })).toBe(ICS);
    expect(mocks.execute).toHaveBeenCalledWith(expect.stringContaining('last_error=?'), [expect.any(String), 4]);
  });
  it('sin calendario conectado responde 404 claro', async () => {
    expect(await codeOf(getFeedIcs(99, true, {}))).toBe('CALENDAR_NOT_CONNECTED');
  });
});
