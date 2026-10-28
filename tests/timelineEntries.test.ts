import { describe, expect, it } from 'vitest';
import { buildTimelineEntries, addFreeTimeEntries } from '../src/utils/timelineEntries';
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
});

describe('addFreeTimeEntries', () => {
  const done = (id: string, startTime: string, endTime: string, completed: boolean): TimelineTask =>
    ({ id, startTime, endTime, completed } as unknown as TimelineTask);
  const entriesOf = (tasks: TimelineTask[], blocks: RoutineBlock[]) => buildTimelineEntries(tasks, blocks, 1);

  it('sin tareas abiertas repite el bloque de incentivos abierto y la tienda antes de lo próximo pendiente', () => {
    const entries = entriesOf([done('a', '18:00', '18:30', true), done('z', '21:00', '21:30', false)], [incentive('i', '18:30', '20:15'), shop('s', '14:00', '15:00')]);

    const result = addFreeTimeEntries(entries, '19:40', false);

    expect(labels(result)).toEqual(['shop:s', 'a', 'incentive:i', 'incentive:free-i', 'shop:free-shop', 'z']);
  });

  it('con una tarea abierta no cambia nada', () => {
    const entries = entriesOf([done('a', '18:00', '18:30', false)], [incentive('i', '18:30', '20:15')]);

    expect(addFreeTimeEntries(entries, '19:40', true)).toBe(entries);
  });

  it('usa la tienda abierta en vez de la general y no repite lo que está cerrado', () => {
    const entries = entriesOf([done('a', '08:00', '08:30', true)], [shop('s', '14:00', '16:00'), incentive('i', '18:30', '20:15')]);

    const result = addFreeTimeEntries(entries, '15:00', false);

    expect(labels(result)).toEqual(['a', 'shop:s', 'incentive:i', 'shop:free-s']);
  });
});

