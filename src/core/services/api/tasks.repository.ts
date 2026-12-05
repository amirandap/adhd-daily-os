import type {
  Task,
  ProgressRecord,
  CompleteTaskDTO,
  CompleteTaskResponse,
  TaskPatchDTO,
  ApiResponse,
  TaskConsistency
} from '../../../models';
import { ApiClient } from './client';

// Repositorio de tareas
export const TaskRepository = {
  /**
   * Obtiene todas las tareas
   */
  getAll: async (): Promise<Task[]> => {
    return ApiClient.get<Task[]>('/api/tasks');
  },
  
  /**
   * Constancia de cada tarea en la ventana móvil de 7 días.
   * Alimenta la tira de días y la lista de tareas en caída del panel de papá.
   */
  getConsistency: async (): Promise<TaskConsistency[]> => {
    return ApiClient.get<TaskConsistency[]>('/api/tasks/consistency');
  },
  
  /**
   * Crea una nueva tarea
   */
  create: async (task: Partial<Task>): Promise<Task> => {
    return ApiClient.post<Task, Partial<Task>>('/api/tasks', task);
  },
  
  /**
   * Actualiza una tarea existente
   */
  update: async (id: string, updates: Partial<Task>): Promise<Task> => {
    return ApiClient.put<Task, Partial<Task>>(`/api/tasks/${id}`, updates);
  },

  /**
   * Actualiza parcialmente una tarea (solo los campos enviados)
   */
  patch: async (id: string, updates: TaskPatchDTO): Promise<{ message: string }> => {
    return ApiClient.patch<{ message: string }, TaskPatchDTO>(`/api/tasks/${id}`, updates);
  },

  /**
   * Elimina una tarea
   */
  delete: async (id: string): Promise<void> => {
    return ApiClient.delete<void>(`/api/tasks/${id}`);
  },

  /**
   * Completa una tarea
   */
  complete: async (
    taskId: string,
    taskName: string,
    coins: number,
    difficultyFeedback?: 'angry' | 'neutral' | 'happy'
  ): Promise<CompleteTaskResponse> => {
    const response = await ApiClient.post<
      ApiResponse<ProgressRecord> & {
        consistencyBonus?: number;
        consistencyLabel?: string | null;
        consistencyRatio?: number;
      },
      CompleteTaskDTO
    >('/api/progress/complete', {
      taskId,
      taskName,
      coins,
      difficultyFeedback
    });

    // Build the ProgressRecord from request params.
    // Stats are NOT embedded here — React Query's onSettled invalidation
    // handles the userStats refetch automatically.
    return {
      ...response,
      // El backend decide el bonus por constancia; el cliente sólo lo muestra.
      consistencyBonus: response.consistencyBonus ?? 0,
      consistencyLabel: response.consistencyLabel ?? null,
      data: {
        taskId,
        completed: true,
        completedAt: new Date().toISOString(),
        coinsEarned: coins,
        difficultyFeedback,
      }
    };
  },

  /**
   * Reordena las tareas actualizando su displayOrder
   */
  reorder: async (tasks: { id: string; displayOrder: number }[]): Promise<{ message: string }> => {
    return ApiClient.patch<{ message: string }, { tasks: { id: string; displayOrder: number }[] }>(
      '/api/tasks/reorder',
      { tasks }
    );
  },

};
