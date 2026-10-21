import type { Task } from '../models/interfaces';

export type TimelineTask = Task & { completed: boolean };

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
    .filter(task => isActiveToday(task) && (task.startTime || task.endTime))
    .map(task => ({ ...task, completed: !!todayProgress[task.id]?.completed }))
    .sort((a, b) => (a.startTime || a.endTime || '00:00').localeCompare(b.startTime || b.endTime || '00:00'));
}
