import { describe, expect, it } from 'vitest';
import { formatClock12h, formatTime12h } from '../src/utils/timeHelpers';

describe('formatTime12h', () => {
  it.each([
    ['00:00', '12:00 AM'],
    ['06:05', '6:05 AM'],
    ['12:00', '12:00 PM'],
    ['15:15:00', '3:15 PM'],
    ['23:59', '11:59 PM'],
  ])('convierte %s a %s', (input, expected) => {
    expect(formatTime12h(input)).toBe(expected);
  });

  it('devuelve vacío para valores ausentes o inválidos', () => {
    expect(formatTime12h(null)).toBe('');
    expect(formatTime12h(undefined)).toBe('');
    expect(formatTime12h('abc')).toBe('');
  });
});

describe('formatClock12h', () => {
  it('formatea un instante en la zona indicada', () => {
    const instant = new Date('2026-10-18T19:30:00Z');
    expect(formatClock12h(instant, 'America/Santo_Domingo')).toBe('3:30 PM');
  });
});
