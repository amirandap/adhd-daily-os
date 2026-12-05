import { describe, it, expect } from 'vitest';
import { TZ, localDate, localParts, todayInTz } from '../src/utils/tz.js';

describe('tz helpers', () => {
  it('usa Santo Domingo (UTC-4) y no la hora del servidor', () => {
    expect(TZ).toBe('America/Santo_Domingo');
    // 02:00Z del 13 = 22:00 del 12 en Santo Domingo
    expect(localDate(new Date('2026-10-13T02:00:00Z'))).toBe('2026-10-12');
    expect(localParts(new Date('2026-10-13T02:00:00Z'))).toEqual({ date: '2026-10-12', time: '22:00' });
  });

  it('todayInTz devuelve YYYY-MM-DD', () => {
    expect(todayInTz()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
