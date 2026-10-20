import type { Reward, Task } from '../models/interfaces';

/** Hueco mínimo (minutos) entre dos tarjetas para ofrecer la tienda. */
export const MIN_SHOP_GAP_MINUTES = 30;
export const SHOP_PREVIEW_COUNT = 3;
/** Cuántos premios caben en el carrusel horizontal de la tarjeta de tienda. */
export const SHOP_SCROLL_COUNT = 10;

export interface TimeGap {
  from: string;
  to: string;
}

const toMinutes = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + (m || 0);
};

const toHHMM = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/**
 * Para cada tarea (ya ordenada por hora), el hueco libre que la precede o null.
 * Se compara contra el fin más tardío de TODAS las anteriores: las ventanas se
 * solapan (cena 18:00–19:30 mientras baño termina a las 19:00), así que mirar
 * solo a la vecina inventaría huecos que no existen. Una tarea sin hora de fin
 * ocupa solo su inicio.
 */
export function computeGapsBefore(
  tasks: Pick<Task, 'startTime' | 'endTime'>[],
  minGapMinutes = MIN_SHOP_GAP_MINUTES,
): Array<TimeGap | null> {
  let latestEnd = -1;
  return tasks.map(task => {
    const start = task.startTime ?? task.endTime;
    const end = task.endTime ?? task.startTime;
    let gap: TimeGap | null = null;
    if (start && latestEnd >= 0 && toMinutes(start) - latestEnd >= minGapMinutes) {
      gap = { from: toHHMM(latestEnd), to: start.slice(0, 5) };
    }
    if (end) latestEnd = Math.max(latestEnd, toMinutes(end));
    return gap;
  });
}

/** Los más baratos primero: lo alcanzable es lo que motiva en un hueco corto. */
export function pickPreviewRewards(
  rewards: Reward[],
  categoryIds?: string[],
  count = SHOP_PREVIEW_COUNT,
): Reward[] {
  return rewards
    .filter(reward => !categoryIds?.length || (!!reward.timeSlotId && categoryIds.includes(reward.timeSlotId)))
    .sort((a, b) => a.cost - b.cost)
    .slice(0, count);
}
