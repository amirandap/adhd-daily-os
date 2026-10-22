import type { Task } from '../models/interfaces';

export type TimelineTask = Task & { completed: boolean };

/**
 * Una tarea de incentivo con categoría no es un paso de la ruta: vive dentro de un bloque
 * «Incentivos» del Horario (que ofrece las de sus categorías). Sin categoría sigue siendo una tarea suelta.
 */
export const isIncentiveInBlock = (task: Pick<Task, 'taskTypeId' | 'timeSlotId'>): boolean =>
  task.taskTypeId === 'incentivos' && !!task.timeSlotId;

/** Tareas de incentivo con categoría que tocan hoy, con su estado de hoy: lo que ofrecen los bloques de incentivos. */
export function buildIncentiveBlockTasks(
  tasks: Task[],
  todayProgress: Record<string, { completed?: boolean } | undefined>,
  isActiveToday: (task: Task) => boolean,
): TimelineTask[] {
  return tasks
    .filter(task => isIncentiveInBlock(task) && isActiveToday(task))
    .map(task => ({ ...task, completed: !!todayProgress[task.id]?.completed }));
}

/**
 * Ruta cronológica del día: TODAS las tareas con horario que tocan hoy,
 * ordenadas por hora. No se parte de la lista filtrada de la vista de tarjetas
 * (TaskProvider.filteredTasks): esa deja solo ~12 rutinas "en ventana" para no
 * abrumar y, usada aquí, cortaba la ruta después del almuerzo.
 *
 * Una tarea sin startTime ni endTime es "siempre visible" en las tarjetas pero
 * no tiene lugar en una ruta cronológica, así que se excluye.
 */
export function buildTimelineTasks(
  tasks: Task[],
  todayProgress: Record<string, { completed?: boolean } | undefined>,
  isActiveToday: (task: Task) => boolean,
): TimelineTask[] {
  return tasks
    .filter(task => isActiveToday(task) && (task.startTime || task.endTime) && !isIncentiveInBlock(task))
    .map(task => ({ ...task, completed: !!todayProgress[task.id]?.completed }))
    .sort((a, b) => (a.startTime || a.endTime || '00:00').localeCompare(b.startTime || b.endTime || '00:00'));
}
