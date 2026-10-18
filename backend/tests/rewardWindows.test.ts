import { describe, it, expect } from 'vitest';
import {
  checkUnlockWindows,
  describeWindowBlock,
  localDayAndTime,
  parseUnlockWindows,
  validateUnlockWindows,
  type UnlockWindow,
} from '../src/utils/rewardWindows.js';

// Santo Domingo = UTC-4 todo el año (sin DST). Fechas fijas: 2026-08-24 fue lunes.
const at = (isoUtc: string) => new Date(isoUtc);
const MON_1400 = at('2026-08-24T18:00:00Z'); // 14:00 local
const MON_1415 = at('2026-08-24T18:15:00Z'); // 14:15 local
const MON_1959 = at('2026-08-24T23:59:00Z'); // 19:59 local
const MON_2000 = at('2026-08-25T00:00:00Z'); // 20:00 local (lunes)
const SUN_2100 = at('2026-08-31T01:00:00Z'); // domingo 21:00 local

const HELADO: UnlockWindow[] = [{ from: '14:15' }];
const YOUTUBE: UnlockWindow[] = [{ days: [7, 1, 2, 3, 4], until: '20:00' }];

describe('localDayAndTime', () => {
  it('usa la zona de la familia, no UTC', () => {
    expect(localDayAndTime(at('2026-08-25T00:00:00Z'))).toEqual({ day: 1, time: '20:00' });
  });
  it('domingo es 7', () => {
    expect(localDayAndTime(SUN_2100).day).toBe(7);
  });
});

describe('checkUnlockWindows', () => {
  it('sin ventanas siempre permite', () => {
    expect(checkUnlockWindows([], MON_2000).allowed).toBe(true);
  });
  it('helado: bloqueado a las 14:00, permitido desde las 14:15', () => {
    expect(checkUnlockWindows(HELADO, MON_1400).allowed).toBe(false);
    expect(checkUnlockWindows(HELADO, MON_1415).allowed).toBe(true);
  });
  it('youtube: permitido 19:59, bloqueado 20:00 de dom-jue', () => {
    expect(checkUnlockWindows(YOUTUBE, MON_1959).allowed).toBe(true);
    expect(checkUnlockWindows(YOUTUBE, MON_2000).allowed).toBe(false);
    expect(checkUnlockWindows(YOUTUBE, SUN_2100).allowed).toBe(false);
  });
  it('youtube: viernes y sábado sin restricción', () => {
    const friNight = at('2026-08-29T02:00:00Z'); // viernes 22:00 local
    expect(localDayAndTime(friNight).day).toBe(5);
    expect(checkUnlockWindows(YOUTUBE, friNight).allowed).toBe(true);
  });
  it('varias ventanas aplicables: basta con estar en una', () => {
    const w: UnlockWindow[] = [{ until: '09:00' }, { from: '14:00' }];
    expect(checkUnlockWindows(w, MON_1400).allowed).toBe(true);
    expect(checkUnlockWindows(w, at('2026-08-24T15:00:00Z')).allowed).toBe(false); // 11:00
  });
});

describe('describeWindowBlock', () => {
  it('antes de la apertura dice a qué hora se desbloquea', () => {
    expect(describeWindowBlock(HELADO, MON_1400)).toContain('2:15 PM');
  });
  it('después del cierre dice que vuelva mañana', () => {
    expect(describeWindowBlock(YOUTUBE, MON_2000)).toContain('mañana');
  });
});

describe('validateUnlockWindows / parseUnlockWindows', () => {
  it('rechaza desde >= hasta', () => {
    expect(validateUnlockWindows([{ from: '20:00', until: '14:00' }])).not.toBeNull();
  });
  it('rechaza ventana vacía', () => {
    expect(validateUnlockWindows([{}])).not.toBeNull();
  });
  it('acepta las ventanas de ejemplo', () => {
    expect(validateUnlockWindows([...HELADO, ...YOUTUBE])).toBeNull();
  });
  it('parse: null → [], string JSON → arreglo, objeto no-arreglo lanza', () => {
    expect(parseUnlockWindows(null)).toEqual([]);
    expect(parseUnlockWindows('[{"from":"14:15"}]')).toEqual(HELADO);
    expect(() => parseUnlockWindows('{"a":1}')).toThrow();
  });
});
