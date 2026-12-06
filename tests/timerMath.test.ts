import { describe, expect, it } from 'vitest';
import {
  coarseMinutes, dueWarning, isTimerActive, minutesLeft, remainingFraction,
  timerLabel, timerTone, warningMessage,
} from '../src/utils/timerMath';

const M = 60_000;
const start = new Date('2026-01-01T10:00:00Z');
const end = new Date('2026-01-01T10:30:00Z');

describe('remainingFraction', () => {
  it('clamps to 0..1', () => {
    expect(remainingFraction(start, end, new Date(+start - M))).toBe(1);
    expect(remainingFraction(start, end, new Date(+end + M))).toBe(0);
    expect(remainingFraction(start, end, new Date(+start + 15 * M))).toBeCloseTo(0.5);
  });
  it('is 0 for invalid windows', () => {
    expect(remainingFraction(end, start, start)).toBe(0);
    expect(remainingFraction(start, start, start)).toBe(0);
  });
});

describe('minutes and labels', () => {
  it('rounds up', () => {
    expect(minutesLeft(end, new Date(+end - 1000))).toBe(1);
    expect(minutesLeft(end, new Date(+end - 4 * M - 1))).toBe(5);
    expect(minutesLeft(end, new Date(+end + 5))).toBe(0);
  });
  it('coarsens above 10 minutes', () => {
    expect(coarseMinutes(7)).toBe(7);
    expect(coarseMinutes(11)).toBe(15);
    expect(coarseMinutes(15)).toBe(15);
  });
  it('writes calm Spanish labels', () => {
    expect(timerLabel(5)).toBe('Quedan 5 minutos');
    expect(timerLabel(1)).toBe('Queda 1 minuto');
    expect(timerLabel(0)).toBe('Ya casi termina');
    expect(timerLabel(12)).toBe('Quedan 15 minutos');
  });
  it('switches tone to amber, never red', () => {
    expect(timerTone(0.9)).toBe('teal');
    expect(timerTone(0.25)).toBe('amber');
    expect(timerTone(0)).toBe('amber');
  });
});

describe('isTimerActive', () => {
  it('only inside the window', () => {
    expect(isTimerActive(start, end, new Date(+start - 1))).toBe(false);
    expect(isTimerActive(start, end, start)).toBe(true);
    expect(isTimerActive(start, end, end)).toBe(false);
    expect(isTimerActive(end, start, start)).toBe(false);
  });
});

describe('dueWarning', () => {
  const hour = 60 * M;
  it('is null before T-5 and when disabled', () => {
    expect(dueWarning(6 * M, hour, [])).toBeNull();
    expect(dueWarning(4 * M, hour, [], false)).toBeNull();
  });
  it('fires 5 then 1, once each', () => {
    expect(dueWarning(5 * M, hour, [])).toBe(5);
    expect(dueWarning(4 * M, hour, [5])).toBeNull();
    expect(dueWarning(M, hour, [5])).toBe(1);
    expect(dueWarning(30_000, hour, [5, 1])).toBeNull();
  });
  it('opening late at T-1 fires only the 1 minute warning', () => {
    expect(dueWarning(M - 1, hour, [])).toBe(1);
  });
  it('never fires for ended blocks', () => {
    expect(dueWarning(0, hour, [])).toBeNull();
    expect(dueWarning(-5, hour, [])).toBeNull();
  });
  it('skips thresholds not shorter than the block', () => {
    expect(dueWarning(5 * M, 5 * M, [])).toBeNull();
    expect(dueWarning(M, 5 * M, [])).toBe(1);
    expect(dueWarning(M, M, [])).toBeNull();
  });
});

describe('warningMessage', () => {
  it('names the next step', () => {
    expect(warningMessage(5, 'Cepillarse')).toBe('En 5 minutos termina esto. Prepárate para lo siguiente: Cepillarse');
    expect(warningMessage(1)).toBe('En 1 minuto termina esto.');
  });
});
