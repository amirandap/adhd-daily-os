/**
 * Tipos para el estado y acciones de tareas
 */

import type { Task, ProgressRecord, DifficultyFeedback, CompleteTaskResponse } from '../../models/interfaces';

export type TaskWithCompleted = Task & { completed: boolean };

// Estado del contexto de tareas
export interface TaskState {
  // Colecciones principales
  tasks: Task[];
  filteredTasks: Task[];

  // filteredTasks con el flag `completed` derivado de todayProgress.
  // Identidad estable por task.id: la referencia solo cambia si la tarea
  // de origen o su flag cambian (habilita el React.memo de las tarjetas).
  tasksWithCompleted: TaskWithCompleted[];

  // Estado de loading y error
  loading: boolean;
  error: string | null;
  
  // Progreso de hoy (mapeado por taskId)
  todayProgress: Record<string, ProgressRecord>;
}

// Interfaz del contexto
export interface TaskContextType {
  // Estado actual
  state: TaskState;

  // Devuelve la respuesta completa (no sólo el ProgressRecord) porque la UI
  // necesita el bonus por constancia para explicarlo en la celebración.
  completeTask: (taskId: string, difficultyFeedback?: DifficultyFeedback) => Promise<CompleteTaskResponse>;
  uncompleteTask: (taskId: string) => Promise<void>;

  getTaskById: (taskId: string) => Task | undefined;
  reorderTasks: (reorderedTasks: Task[]) => void;
}
