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
  /** Copia de «tiempo libre»: se repite un bloque abierto (o la tienda) justo donde está la persona. */
  free?: boolean;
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

const inWindow = (slot: TimelineSlot, nowHHMM: string) => nowHHMM >= slot.from && nowHHMM <= slot.to;

/**
 * Tiempo libre: cuando no queda ninguna tarea abierta ahora, los bloques de incentivos y las tiendas que
 * están abiertos en este momento se repiten justo antes de lo próximo pendiente (si no, quedarían arriba,
 * donde empezaron, lejos de donde está la persona). Si no hay ninguna tienda abierta se ofrece una general,
 * para que el tiempo libre se pueda usar para comprar.
 */
export function addFreeTimeEntries(entries: TimelineEntry[], nowHHMM: string, hasOpenTask: boolean): TimelineEntry[] {
  if (hasOpenTask) return entries;

  const copies: TimelineEntry[] = [];
  for (const entry of entries) {
    if (entry.kind === 'incentive' && inWindow(entry.incentive, nowHHMM)) {
      copies.push({ kind: 'incentive', incentive: { ...entry.incentive, id: `free-${entry.incentive.id}`, free: true } });
    }
  }
  const openShops = entries.filter((entry): entry is Extract<TimelineEntry, { kind: 'shop' }> =>
    entry.kind === 'shop' && inWindow(entry.shop, nowHHMM));
  if (openShops.length > 0) {
    for (const entry of openShops) copies.push({ kind: 'shop', shop: { ...entry.shop, id: `free-${entry.shop.id}`, free: true } });
  } else {
    copies.push({ kind: 'shop', shop: { id: 'free-shop', from: nowHHMM, to: nowHHMM, free: true } });
  }

  const nextPending = entries.findIndex(entry => entry.kind === 'task' && !entry.task.completed);
  const at = nextPending === -1 ? entries.length : nextPending;
  return [...entries.slice(0, at), ...copies, ...entries.slice(at)];
}
