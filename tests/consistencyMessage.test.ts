import { describe, expect, it } from 'vitest';
import { consistencyMessage } from '../src/utils/consistencyMessage';

const d = (date: string, scheduled: boolean, completed: boolean) => ({ date, scheduled, completed });
const TODAY = '2026-01-10';

describe('consistencyMessage', () => {
  it('sin días programados no dice nada', () => {
    expect(consistencyMessage([d('2026-01-09', false, false)], TODAY)).toBeNull();
  });

  it('tras un día sin completar invita a empezar de nuevo, sin culpa', () => {
    const msg = consistencyMessage([d('2026-01-08', true, true), d('2026-01-09', true, false), d(TODAY, true, false)], TODAY);
    expect(msg).toBe('Hoy empieza una nueva racha');
    expect(msg).not.toMatch(/perdiste|fallaste|rompiste/i);
  });

  it('sin nada completado todavía también empieza hoy', () => {
    expect(consistencyMessage([d(TODAY, true, false)], TODAY)).toBe('Hoy empieza una nueva racha');
  });

  it('con buen ritmo muestra el avance', () => {
    expect(consistencyMessage([d('2026-01-08', true, true), d('2026-01-09', true, true), d(TODAY, true, false)], TODAY))
      .toBe('Llevas 2 de 3 días');
  });

  it('ignora días no programados y futuros', () => {
    expect(consistencyMessage([d('2026-01-09', false, false), d('2026-01-08', true, true), d('2026-01-11', true, false)], TODAY))
      .toBe('Llevas 1 de 1 días');
  });
});
