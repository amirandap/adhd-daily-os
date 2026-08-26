/**
 * Tests de `src/utils/schedule.ts`.
 *
 * Utilidad de calendario compartida entre el bonus de constancia
 * (`services/consistency.ts`, en caliente al completar una tarea) y el cron
 * de precios (`jobs/dailyPriceAdjustment.ts`).
 *
 * Formato de `days_of_week`: '1,2,3,4,5,6,7' con 1=Lunes … 7=Domingo
 * (el mismo que usa el frontend). NULL o vacío significa "todos los días".
 *
 * Todas las funciones reciben `today` explícito para que los tests no
 * dependan del día en que se corren.
 */

import { describe, it, expect } from 'vitest';
import {
  isScheduledOn,
  scheduledDaysInWindow,
  toISODate,
  windowDates,
} from '../src/utils/schedule.js';

// 2026-08-24 fue lunes. Fechas fijas para que los tests no dependan de "hoy".
const MON = new Date('2026-08-24T12:00:00Z');
const TUE = new Date('2026-08-25T12:00:00Z');
const SAT = new Date('2026-08-29T12:00:00Z');
const SUN = new Date('2026-08-30T12:00:00Z');

describe('isScheduledOn', () => {
  it('sin days_of_week (null) la tarea aplica todos los días', () => {
    expect(isScheduledOn(null, MON)).toBe(true);
    expect(isScheduledOn(null, SUN)).toBe(true);
  });

  it('string vacío o solo espacios se trata igual que null', () => {
    expect(isScheduledOn('', SAT)).toBe(true);
    expect(isScheduledOn('   ', SAT)).toBe(true);
  });

  it('reconoce lunes como 1 y domingo como 7 (no el 0 de JS)', () => {
    // El bug clásico: getDay() devuelve 0 para domingo. Si esa conversión se
    // rompe, las tareas de domingo dejan de contar en silencio.
    expect(isScheduledOn('1', MON)).toBe(true);
    expect(isScheduledOn('7', SUN)).toBe(true);
    expect(isScheduledOn('0', SUN)).toBe(false);
  });

  it('una tarea de martes y jueves no aplica el lunes', () => {
    expect(isScheduledOn('2,4', TUE)).toBe(true);
    expect(isScheduledOn('2,4', MON)).toBe(false);
  });

  it('tolera espacios alrededor de los números', () => {
    expect(isScheduledOn(' 2 , 4 ', TUE)).toBe(true);
  });

  it('ignora entradas basura sin reventar', () => {
    expect(isScheduledOn('abc,2', TUE)).toBe(true);
    expect(isScheduledOn('abc', TUE)).toBe(false);
  });
});

describe('windowDates', () => {
  it('devuelve exactamente windowDays fechas', () => {
    expect(windowDates(7, SUN)).toHaveLength(7);
    expect(windowDates(1, SUN)).toHaveLength(1);
  });

  it('va de la más vieja a la más reciente, terminando en hoy', () => {
    const dates = windowDates(3, SUN); // vie, sáb, dom
    expect(dates.map(toISODate)).toEqual(['2026-08-28', '2026-08-29', '2026-08-30']);
  });

  it('una ventana de 0 días es vacía (no negativa ni infinita)', () => {
    expect(windowDates(0, SUN)).toEqual([]);
    expect(windowDates(-5, SUN)).toEqual([]);
  });
});

describe('scheduledDaysInWindow', () => {
  it('sin restricción de días, todos los días de la ventana cuentan', () => {
    expect(scheduledDaysInWindow(null, 7, SUN)).toBe(7);
  });

  it('una tarea de martes y jueves cuenta 2 en una ventana de 7 días', () => {
    expect(scheduledDaysInWindow('2,4', 7, SUN)).toBe(2);
  });

  it('devuelve el conteo REAL, sin forzar un mínimo de 1', () => {
    // El helper viejo hacía Math.max(1, count) para no dividir por cero en el
    // cron. Acá el conteo honesto es load-bearing: `consistency.ts` usa
    // scheduledDays < 3 para NO dar bonus a tareas muy esporádicas, y un
    // piso artificial de 1 rompería esa decisión.
    // Ventana de 3 días terminando el lunes = sáb(6), dom(7), lun(1).
    // El miércoles (3) no cae ahí → 0, no 1.
    expect(scheduledDaysInWindow('3', 3, MON)).toBe(0);
  });

  it('nunca devuelve más días que el tamaño de la ventana', () => {
    expect(scheduledDaysInWindow('1,2,3,4,5,6,7', 3, SUN)).toBe(3);
  });

  it('una ventana de 0 días no tiene días programados', () => {
    expect(scheduledDaysInWindow(null, 0, SUN)).toBe(0);
  });
});
