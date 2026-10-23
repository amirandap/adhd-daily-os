import { describe, expect, it } from 'vitest';
import { buildTimelineEntries } from '../src/utils/timelineEntries';
import type { TimelineTask } from '../src/utils/timelineTasks';
import type { RoutineBlock } from '../src/types/routine';

const task = (id: string, startTime: string, endTime: string): TimelineTask =>
  ({ id, startTime, endTime, completed: false } as unknown as TimelineTask);

const shop = (id: string, startTime: string, endTime: string, daysOfWeek = [1, 2, 3, 4, 5, 6, 7]): RoutineBlock =>
  ({ id, kind: 'shop', title: 'Tienda', categoryIds: ['c1'], daysOfWeek, startTime, endTime });

const incentive = (id: string, startTime: string, endTime: string, daysOfWeek = [1, 2, 3, 4, 5, 6, 7]): RoutineBlock =>
  ({ id, kind: 'incentive', title: 'Incentivos', categoryIds: ['antes-de-dormir'], daysOfWeek, startTime, endTime });

const labels = (entries: ReturnType<typeof buildTimelineEntries>) =>
  entries.map(entry => (entry.kind === 'task' ? entry.task.id : entry.kind === 'shop' ? `shop:${entry.shop.id}` : `incentive:${entry.incentive.id}`));

describe('buildTimelineEntries', () => {
  const tasks = [task('a', '08:00', '08:30'), task('b', '10:00', '10:30')];

  it('sin momentos de tienda cae a los huecos libres entre tareas', () => {
    expect(labels(buildTimelineEntries(tasks, [], 1))).toEqual(['a', 'shop:gap-b', 'b']);
  });

  it('con momentos de tienda los intercala por hora de inicio', () => {
    const result = buildTimelineEntries(tasks, [shop('s', '09:00', '09:30')], 1);
    expect(labels(result)).toEqual(['a', 'shop:s', 'b']);
  });

  it('una tienda posterior a la última tarea va al final', () => {
    expect(labels(buildTimelineEntries(tasks, [shop('s', '18:00', '18:30')], 1))).toEqual(['a', 'b', 'shop:s']);
  });

  it('solo dibuja las tiendas del día de hoy y no inventa huecos si hay tiendas configuradas', () => {
    const result = buildTimelineEntries(tasks, [shop('s', '09:00', '09:30', [2])], 1);
    expect(labels(result)).toEqual(['a', 'b']);
  });

  it('conserva las categorías del bloque', () => {
    const [, entry] = buildTimelineEntries(tasks, [shop('s', '09:00', '09:30')], 1);
    expect(entry).toMatchObject({ kind: 'shop', shop: { from: '09:00', to: '09:30', categoryIds: ['c1'] } });
  });

  it('intercala los bloques de incentivos por hora, junto a las tiendas', () => {
    const result = buildTimelineEntries(tasks, [shop('s', '09:00', '09:30'), incentive('i', '18:00', '19:00')], 1);
    expect(labels(result)).toEqual(['a', 'shop:s', 'b', 'incentive:i']);
  });

  it('un bloque de incentivos no desactiva las tiendas por hueco', () => {
    const result = buildTimelineEntries(tasks, [incentive('i', '09:00', '09:30')], 1);
    expect(labels(result)).toEqual(['a', 'shop:gap-b', 'incentive:i', 'b']);
  });

  it('solo dibuja los bloques de incentivos de hoy', () => {
    expect(labels(buildTimelineEntries(tasks, [incentive('i', '09:00', '09:30', [2])], 1))).toEqual(['a', 'shop:gap-b', 'b']);
  });

  it('conserva la apertura anticipada del bloque de incentivos', () => {
    const entry = buildTimelineEntries(tasks, [{ ...incentive('i', '09:00', '09:30'), earlyUnlock: true }], 1).find(item => item.kind === 'incentive');
    expect(entry).toMatchObject({ kind: 'incentive', incentive: { id: 'i', earlyUnlock: true } });
  });
});
