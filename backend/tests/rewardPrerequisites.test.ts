import { describe, expect, it } from 'vitest';
import {
  localCalendarDay,
  appliesOnWeekday,
  localMinutesOfDay,
  isTaskWindowExpired
} from '../src/services/rewardPrerequisites.js';

describe('prerequisite task expiry (ventana de 3 horas)', () => {
  // 18:00 UTC = 14:00 en Santo Domingo (UTC-4).
  const at1400 = new Date('2026-11-05T18:00:00Z');
  // 15:00 UTC = 11:00 local.
  const at1100 = new Date('2026-11-05T15:00:00Z');

  it('converts an instant to local minutes of day', () => {
    expect(localMinutesOfDay(at1400)).toBe(14 * 60);
    expect(localMinutesOfDay(new Date('2026-11-06T03:30:00Z'))).toBe(23 * 60 + 30);
  });

  it('drops a task whose window ended more than 3 hours ago', () => {
    expect(isTaskWindowExpired('09:30:00', localMinutesOfDay(at1400))).toBe(true);
  });

  it('keeps a task whose window ended less than 3 hours ago', () => {
    expect(isTaskWindowExpired('09:30:00', localMinutesOfDay(at1100))).toBe(false);
  });

  it('keeps a task exactly at the 3 hour boundary', () => {
    expect(isTaskWindowExpired('11:00:00', localMinutesOfDay(at1400))).toBe(false);
  });

  it('keeps tasks that have not ended yet or have no end time (fail closed)', () => {
    expect(isTaskWindowExpired('14:30:00', localMinutesOfDay(at1400))).toBe(false);
    expect(isTaskWindowExpired(null, localMinutesOfDay(at1400))).toBe(false);
    expect(isTaskWindowExpired('basura', localMinutesOfDay(at1400))).toBe(false);
  });
});

describe('reusable reward weekday prerequisites', () => {
  it('treats Monday through Friday as mandatory, Saturday and Sunday as optional', () => {
    const weekdays = '1,2,3,4,5';
    for (const day of [1,2,3,4,5]) expect(appliesOnWeekday(weekdays, day)).toBe(true);
    for (const day of [6,7]) expect(appliesOnWeekday(weekdays, day)).toBe(false);
  });

  it('supports everyday and custom rules', () => {
    expect(appliesOnWeekday('1,3,5', 3)).toBe(true);
    expect(appliesOnWeekday('1,3,5', 2)).toBe(false);
    expect(appliesOnWeekday(null, 7)).toBe(true);
  });

  it('uses Dominican local day rather than UTC for late night', () => {
    // Tue Oct 13 at 02:00 UTC is still Mon Oct 12 at 22:00 in Santo Domingo.
    const local = localCalendarDay(new Date('2026-10-13T02:00:00.000Z'));
    expect(local.isoDate).toBe('2026-10-12');
    expect(local.weekday).toBe(1);
    expect(local.startUtc).toBe('2026-10-12 04:00:00');
    expect(local.endUtc).toBe('2026-10-13 04:00:00');
  });

  it('does not apply the school-week rule on Saturday night', () => {
    const local = localCalendarDay(new Date('2026-10-11T02:00:00Z'));
    expect(local.isoDate).toBe('2026-10-10');
    expect(local.weekday).toBe(6);
    expect(appliesOnWeekday('1,2,3,4,5', local.weekday)).toBe(false);
  });
});
