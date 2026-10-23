import type { RoutineBlock } from '../types/routine';
import { computeGapsBefore } from './timelineGaps';
import type { TimelineTask } from './timelineTasks';

/** Un momento de la ruta que no es una tarea: tienda de premios o bloque de incentivos. */
export interface TimelineSlot {
  id: string;
  /** HH:MM */
  from: string;
  /** HH:MM */
  to: string;
  /** Categorías que ofrece (premios o tareas de incentivo); sin valor: todas. */
  categoryIds?: string[];
  /** Bloque de incentivos que se abre antes de su hora cuando las tareas anteriores ya están hechas. */
  earlyUnlock?: boolean;
}

export type TimelineEntry =
  | { kind: 'task'; task: TimelineTask }
  | { kind: 'shop'; shop: TimelineSlot }
  | { kind: 'incentive'; incentive: TimelineSlot };

type SlotEntry = Exclude<TimelineEntry, { kind: 'task' }>;

const taskTime = (task: TimelineTask): string => (task.startTime || task.endTime || '00:00').slice(0, 5);
const slotStart = (entry: SlotEntry): string => (entry.kind === 'shop' ? entry.shop.from : entry.incentive.from);

const toSlot = (block: RoutineBlock): TimelineSlot => ({
  id: block.id,
  from: block.startTime.slice(0, 5),
  to: block.endTime.slice(0, 5),
  categoryIds: block.categoryIds,
  earlyUnlock: block.earlyUnlock,
});

/**
 * Ruta del día con las tiendas y los bloques de incentivos intercalados entre las tareas.
 *
 * `blocks` son los bloques de tienda/incentivos del Horario; se dibujan los de hoy (`isoDay`:
 * lunes=1 … domingo=7) a su hora. Si el Horario no tiene ninguna tienda, las tiendas caen al
 * comportamiento anterior: una por cada hueco libre entre tareas.
 * Cada bloque va antes de la primera tarea que empieza después que él.
 */
export function buildTimelineEntries(
  tasks: TimelineTask[],
  blocks: RoutineBlock[],
  isoDay: number,
): TimelineEntry[] {
  const today = blocks.filter(block => block.daysOfWeek.includes(isoDay));
  const hasShopBlocks = blocks.some(block => block.kind === 'shop');

  const shops: SlotEntry[] = hasShopBlocks
    ? today.filter(block => block.kind === 'shop').map(block => ({ kind: 'shop', shop: toSlot(block) }))
    : computeGapsBefore(tasks).flatMap((gap, index): SlotEntry[] =>
        gap ? [{ kind: 'shop', shop: { id: `gap-${tasks[index].id}`, from: gap.from, to: gap.to } }] : []);
  const incentives: SlotEntry[] = today
    .filter(block => block.kind === 'incentive')
    .map(block => ({ kind: 'incentive', incentive: toSlot(block) }));

  const slots = [...shops, ...incentives].sort((a, b) => slotStart(a).localeCompare(slotStart(b)));

  const entries: TimelineEntry[] = [];
  let next = 0;
  for (const task of tasks) {
    while (next < slots.length && slotStart(slots[next]) < taskTime(task)) entries.push(slots[next++]);
    entries.push({ kind: 'task', task });
  }
  for (; next < slots.length; next++) entries.push(slots[next]);
  return entries;
}
