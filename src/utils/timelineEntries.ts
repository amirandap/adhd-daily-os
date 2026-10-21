import type { RoutineBlock } from '../types/routine';
import { computeGapsBefore } from './timelineGaps';
import type { TimelineTask } from './timelineTasks';

export interface TimelineShop {
  id: string;
  /** HH:MM */
  from: string;
  /** HH:MM */
  to: string;
  /** Categorías de premios (time_slot) que ofrece; sin valor: todas. */
  categoryIds?: string[];
}

export type TimelineEntry =
  | { kind: 'task'; task: TimelineTask }
  | { kind: 'shop'; shop: TimelineShop };

const taskTime = (task: TimelineTask): string => task.startTime || task.endTime || '00:00';

/**
 * Ruta del día con las tiendas intercaladas entre las tareas.
 *
 * Si el Horario tiene momentos de tienda (`shopBlocks`), se dibujan los de hoy
 * (`isoDay`: lunes=1 … domingo=7) a su hora. Sin ninguno configurado se cae al
 * comportamiento anterior: una tienda en cada hueco libre entre tareas.
 * Una tienda va antes de la primera tarea que empieza después que ella.
 */
export function buildTimelineEntries(
  tasks: TimelineTask[],
  shopBlocks: RoutineBlock[],
  isoDay: number,
): TimelineEntry[] {
  const entries: TimelineEntry[] = [];

  if (shopBlocks.length === 0) {
    const gaps = computeGapsBefore(tasks);
    tasks.forEach((task, index) => {
      const gap = gaps[index];
      if (gap) entries.push({ kind: 'shop', shop: { id: `gap-${task.id}`, from: gap.from, to: gap.to } });
      entries.push({ kind: 'task', task });
    });
    return entries;
  }

  const shops = shopBlocks
    .filter(block => block.kind === 'shop' && block.daysOfWeek.includes(isoDay))
    .map((block): TimelineShop => ({
      id: block.id,
      from: block.startTime.slice(0, 5),
      to: block.endTime.slice(0, 5),
      categoryIds: block.categoryIds,
    }))
    .sort((a, b) => a.from.localeCompare(b.from));

  let next = 0;
  for (const task of tasks) {
    while (next < shops.length && shops[next].from < taskTime(task).slice(0, 5)) {
      entries.push({ kind: 'shop', shop: shops[next++] });
    }
    entries.push({ kind: 'task', task });
  }
  for (; next < shops.length; next++) entries.push({ kind: 'shop', shop: shops[next] });
  return entries;
}
