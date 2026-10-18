import { describe, it, expect } from 'vitest';
import { computeGapsBefore, pickPreviewRewards } from '../src/utils/timelineGaps';
import type { Reward } from '../src/models/interfaces';

const task = (startTime?: string, endTime?: string) => ({ startTime, endTime });
const reward = (id: string, cost: number, timeSlotId?: string): Reward => ({ id, name: id, cost, emoji: '🎁', timeSlotId });

describe('computeGapsBefore', () => {
  it('no marca hueco antes de la primera tarea', () => {
    expect(computeGapsBefore([task('06:00', '10:00')])).toEqual([null]);
  });

  it('marca el hueco entre el fin de una tarea y el inicio de la siguiente', () => {
    const gaps = computeGapsBefore([task('06:00', '10:00'), task('14:00')]);
    expect(gaps[1]).toEqual({ from: '10:00', to: '14:00' });
  });

  it('ignora huecos menores al mínimo', () => {
    expect(computeGapsBefore([task('06:00', '10:00'), task('10:20', '11:00')])[1]).toBeNull();
  });

  it('usa el fin más tardío de todas las anteriores, no solo la vecina', () => {
    const gaps = computeGapsBefore([task('17:00', '19:00'), task('18:00', '19:30'), task('19:00', '20:00')]);
    expect(gaps).toEqual([null, null, null]);
  });

  it('una tarea sin hora de fin ocupa solo su inicio', () => {
    const gaps = computeGapsBefore([task('14:00'), task('14:15'), task('16:00', '19:00')]);
    expect(gaps[1]).toBeNull();
    expect(gaps[2]).toEqual({ from: '14:15', to: '16:00' });
  });

  it('recorta los segundos del formato HH:MM:SS', () => {
    expect(computeGapsBefore([task('06:00:00', '10:00:00'), task('14:00:00')])[1]).toEqual({ from: '10:00', to: '14:00' });
  });
});

describe('pickPreviewRewards', () => {
  const all = [reward('a', 30, 'premios'), reward('b', 10, 'premios'), reward('c', 20, 'merienda'), reward('d', 5, 'premios'), reward('e', 50)];

  it('devuelve 3 premios, los más baratos primero', () => {
    expect(pickPreviewRewards(all).map(r => r.id)).toEqual(['d', 'b', 'c']);
  });

  it('filtra por categoría', () => {
    expect(pickPreviewRewards(all, ['merienda']).map(r => r.id)).toEqual(['c']);
  });

  it('sin categoría coincidente no devuelve premios', () => {
    expect(pickPreviewRewards(all, ['inexistente'])).toEqual([]);
  });

  it('no muta el arreglo original', () => {
    const copy = [...all];
    pickPreviewRewards(all);
    expect(all).toEqual(copy);
  });
});
