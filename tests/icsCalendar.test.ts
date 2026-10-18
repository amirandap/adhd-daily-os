import { describe, expect, it, vi } from 'vitest';
import { ICSCalendarService, MAX_ICS_BYTES, normalizeCalendarUrl } from '../src/services/icsCalendar.service';

function calendar(...events: string[]) {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Chichi//Calendar tests//ES', ...events, 'END:VCALENDAR'].join('\r\n');
}
function event(...lines: string[]) { return ['BEGIN:VEVENT', ...lines, 'END:VEVENT'].join('\r\n'); }
function parser(timezone = 'America/Santo_Domingo') { return new ICSCalendarService({ feedUrl: '', timezone }); }

describe('iCalendar integration', () => {
  it('expands recurrence, exclusions, moved instances and cancellations while preserving UID', () => {
    const text = calendar(
      event('UID:daily@chichi', 'DTSTART:20261017T120000Z', 'DTEND:20261017T123000Z', 'RRULE:FREQ=DAILY;COUNT=5', 'EXDATE:20261018T120000Z', 'SUMMARY:Ordenar'),
      event('UID:daily@chichi', 'RECURRENCE-ID:20261019T120000Z', 'DTSTART:20261019T140000Z', 'DTEND:20261019T143000Z', 'SUMMARY:Ordenar después'),
      event('UID:daily@chichi', 'RECURRENCE-ID:20261020T120000Z', 'STATUS:CANCELLED'),
      event('UID:cancelled@chichi', 'DTSTART:20261017T150000Z', 'SUMMARY:Cancelado', 'STATUS:CANCELLED'),
    );
    const results = parser().parseEvents(text, { startDate: '2026-10-17', endDate: '2026-10-21' });
    expect(results.map(value => [value.date, value.startTime])).toEqual([
      ['2026-10-17', '08:00'], ['2026-10-19', '10:00'], ['2026-10-21', '08:00'],
    ]);
    expect(results.every(value => value.originalEventId === 'daily@chichi')).toBe(true);
    expect(new Set(results.map(value => value.id)).size).toBe(3);
    expect(results[1].id).toContain('2026-10-19T12:00:00Z');
  });

  it('resolves IANA timezone and DST even when VTIMEZONE is absent', () => {
    const results = parser('America/New_York').parseEvents(calendar(event(
      'UID:new-york', 'DTSTART;TZID=America/New_York:20261031T090000', 'DTEND;TZID=America/New_York:20261031T100000',
      'RRULE:FREQ=DAILY;COUNT=3', 'SUMMARY:Escuela',
    )), { startDate: '2026-10-31', endDate: '2026-11-02' });
    expect(results.map(value => value.startAt)).toEqual(['2026-10-31T13:00:00.000Z', '2026-11-01T14:00:00.000Z', '2026-11-02T14:00:00.000Z']);
    expect(results.map(value => value.startTime)).toEqual(['09:00', '09:00', '09:00']);
  });

  it('filters by display day across UTC midnight and parses folded/escaped content', () => {
    const results = parser().parseEvents(calendar(event(
      'UID:night', 'DTSTART:20261018T020000Z', 'DTEND:20261018T023000Z', 'RRULE:FREQ=DAILY;COUNT=2',
      'SUMMARY:Leer una historia', ' larga\\, con calma', 'DESCRIPTION:Primero\\nDespués',
    )), { date: '2026-10-17' });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ date: '2026-10-17', startTime: '22:00', name: 'Leer una historialarga, con calma', description: 'Primero\nDespués' });
  });

  it('uses RFC 5545 semantics for ambiguous and nonexistent DST wall times', () => {
    const results = parser('America/New_York').parseEvents(calendar(
      event('UID:spring-gap', 'DTSTART;TZID=America/New_York:20260308T023000', 'SUMMARY:Salto de hora'),
      event('UID:fall-repeat', 'DTSTART;TZID=America/New_York:20261101T013000', 'SUMMARY:Hora repetida'),
    ));
    expect(results.map(value => value.startAt)).toEqual(['2026-03-08T07:30:00.000Z', '2026-11-01T05:30:00.000Z']);
  });

  it('keeps all-day dates and accepts an omitted DTEND', () => {
    const results = parser().parseEvents(calendar(event('UID:holiday', 'DTSTART;VALUE=DATE:20261017', 'SUMMARY:Día libre')), { date: '2026-10-17' });
    expect(results[0]).toMatchObject({ originalEventId: 'holiday', date: '2026-10-17', allDay: true, startTime: '00:00', startAt: '2026-10-17T04:00:00.000Z', endAt: '2026-10-18T04:00:00.000Z' });
  });

  it('includes an exception moved into the requested day from a later recurrence', () => {
    const results = parser().parseEvents(calendar(
      event('UID:moved', 'DTSTART:20261017T120000Z', 'RRULE:FREQ=DAILY;COUNT=30', 'SUMMARY:Original'),
      event('UID:moved', 'RECURRENCE-ID:20261101T120000Z', 'DTSTART:20261017T140000Z', 'SUMMARY:Adelantado'),
    ), { date: '2026-10-17' });
    expect(results.map(value => value.name)).toEqual(['Original', 'Adelantado']);
  });

  it('matches a UTC recurrence exception against an IANA master without VTIMEZONE', () => {
    const results = parser('America/New_York').parseEvents(calendar(
      event('UID:mixed-zone', 'DTSTART;TZID=America/New_York:20261017T090000', 'RRULE:FREQ=DAILY;COUNT=3', 'SUMMARY:Original'),
      event('UID:mixed-zone', 'RECURRENCE-ID:20261018T130000Z', 'DTSTART:20261018T150000Z', 'SUMMARY:Movido'),
      event('UID:mixed-zone', 'RECURRENCE-ID:20261019T130000Z', 'STATUS:CANCELLED'),
    ), { startDate: '2026-10-17', endDate: '2026-10-19' });
    expect(results.map(value => [value.name, value.startTime])).toEqual([['Original', '09:00'], ['Movido', '11:00']]);
  });

  it('handles cancellations from an occurrence onward and standalone exceptions', () => {
    const results = parser().parseEvents(calendar(
      event('UID:future', 'DTSTART:20261017T120000Z', 'RRULE:FREQ=DAILY;COUNT=5', 'SUMMARY:Original'),
      event('UID:future', 'RECURRENCE-ID;RANGE=THISANDFUTURE:20261018T120000Z', 'STATUS:CANCELLED'),
      event('UID:standalone', 'RECURRENCE-ID:20261017T130000Z', 'DTSTART:20261017T140000Z', 'SUMMARY:Excepción sola'),
    ), { startDate: '2026-10-17', endDate: '2026-10-21' });
    expect(results.map(value => value.name)).toEqual(['Original', 'Excepción sola']);
  });

  it('rejects malformed and oversized files and unsafe URL protocols', () => {
    expect(() => parser().parseEvents('<html>Not a calendar</html>')).toThrow('iCalendar válido');
    expect(() => parser().parseEvents('x'.repeat(MAX_ICS_BYTES + 1))).toThrow('2 MB');
    expect(normalizeCalendarUrl('webcal://example.test/private.ics')).toBe('https://example.test/private.ics');
    expect(() => normalizeCalendarUrl('http://example.test/private.ics')).toThrow('HTTPS');
    expect(() => normalizeCalendarUrl('https://user:pass@example.test/private.ics')).toThrow('contraseña');
  });

  it('fetches directly without leaking subscription URLs to a proxy and explains CORS failures', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(new ICSCalendarService({ feedUrl: 'https://example.test/secret.ics' }).fetchEvents()).rejects.toThrow('CORS');
    expect(fetchMock).toHaveBeenCalledWith('https://example.test/secret.ics', expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
