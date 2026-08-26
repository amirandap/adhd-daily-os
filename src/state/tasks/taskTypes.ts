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
  
  // Filtros aplicados
  filters: {
    category?: string;
    searchQuery?: string;
    showCompleted: boolean;
    sortBy?: 'time' | 'name' | 'coins';
  };
}

// Acciones para el reducer
export type TaskAction =
  // Acciones para cargar tareas
  | { type: 'FETCH_TASKS_START' }
  | { type: 'FETCH_TASKS_SUCCESS'; payload: Task[] }
  | { type: 'FETCH_TASKS_FAILURE'; payload: string }
  
  // Acciones para completar tareas
  | { type: 'COMPLETE_TASK_START'; payload: string }
  | { type: 'COMPLETE_TASK_SUCCESS'; payload: { taskId: string; progress: ProgressRecord } }
  | { type: 'COMPLETE_TASK_FAILURE'; payload: { taskId: string; error: string } }
  
  // Acciones para descompletar tareas
  | { type: 'UNCOMPLETE_TASK_START'; payload: string }
  | { type: 'UNCOMPLETE_TASK_SUCCESS'; payload: string }
  | { type: 'UNCOMPLETE_TASK_FAILURE'; payload: { taskId: string; error: string } }
  
  // Acciones para progreso
  | { type: 'SET_TODAY_PROGRESS'; payload: Record<string, ProgressRecord> }
  | { type: 'FETCH_PROGRESS_SUCCESS'; payload: ProgressRecord[] }
  
  // Acciones para filtrado
  | { type: 'SET_CATEGORY_FILTER'; payload: string | undefined }
  | { type: 'SET_SEARCH_QUERY'; payload: string }
  | { type: 'TOGGLE_SHOW_COMPLETED' }
  | { type: 'SET_SORT_METHOD'; payload: 'time' | 'name' | 'coins' }
  | { type: 'APPLY_FILTERS' };

// Interfaz del contexto
export interface TaskContextType {
  // Estado actual
  state: TaskState;
  
  // Acciones para gestionar tareas
  fetchTasks: () => Promise<void>;
  // Devuelve la respuesta completa (no sólo el ProgressRecord) porque la UI
  // necesita el bonus por constancia para explicarlo en la celebración.
  completeTask: (taskId: string, difficultyFeedback?: DifficultyFeedback) => Promise<CompleteTaskResponse>;
  uncompleteTask: (taskId: string) => Promise<void>;
  toggleTask: (taskId: string, difficultyFeedback?: DifficultyFeedback) => Promise<ProgressRecord | undefined>;
  
  // Acciones para filtrado
  setCategoryFilter: (category?: string) => void;
  setSearchQuery: (query: string) => void;
  toggleShowCompleted: () => void;
  setSortMethod: (method: 'time' | 'name' | 'coins') => void;
  
  // Utilidades adicionales
  getTaskById: (taskId: string) => Task | undefined;
  isTaskCompleted: (taskId: string) => boolean;
  getTaskProgress: (taskId: string) => ProgressRecord | undefined;
  reorderTasks: (reorderedTasks: Task[]) => void;
  
  // Alias para compatibilidad
  refreshTasks?: () => Promise<void>;
  refreshProgress?: () => Promise<void>;
}