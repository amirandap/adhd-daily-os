import type {
  Task,
  ProgressRecord,
  CompleteTaskDTO,
  CompleteTaskResponse,
  TaskPatchDTO,
  ApiResponse,
  PriceHistoryEntry,
  PricingConfigDTO,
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
   * Obtiene una tarea por su ID
   */
  getById: async (id: string): Promise<Task> => {
    return ApiClient.get<Task>(`/api/tasks/${id}`);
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
   * Historial de precios dinámicos (todos los cambios recientes)
   */
  getPriceHistory: async (limit: number = 50): Promise<PriceHistoryEntry[]> => {
    return ApiClient.get<PriceHistoryEntry[]>(`/api/tasks/price-history?limit=${limit}`);
  },

  /**
   * Historial de precios para una tarea específica
   */
  getPriceHistoryForTask: async (taskId: string, limit: number = 30): Promise<PriceHistoryEntry[]> => {
    return ApiClient.get<PriceHistoryEntry[]>(`/api/tasks/${taskId}/price-history?limit=${limit}`);
  },

  /**
   * Configuración del algoritmo de precios dinámicos (fine-tuning)
   */
  getPricingConfig: async (): Promise<PricingConfigDTO> => {
    return ApiClient.get<PricingConfigDTO>('/api/tasks/pricing-config');
  },
  updatePricingConfig: async (updates: Partial<PricingConfigDTO>): Promise<{ message: string }> => {
    return ApiClient.patch<{ message: string }, Partial<PricingConfigDTO>>('/api/tasks/pricing-config', updates);
  },
  /**
   * Toggle de hora máxima (endTime) para completar tareas. Apagado por defecto.
   */
  getDeadlineEnforcement: async (): Promise<{ enforceTaskDeadline: boolean }> => {
    return ApiClient.get<{ enforceTaskDeadline: boolean }>('/api/tasks/deadline-enforcement');
  },
  setDeadlineEnforcement: async (enforceTaskDeadline: boolean): Promise<{ enforceTaskDeadline: boolean }> => {
    return ApiClient.put<{ enforceTaskDeadline: boolean }, { enforceTaskDeadline: boolean }>(
      '/api/tasks/deadline-enforcement',
      { enforceTaskDeadline }
    );
  },
  /**
   * Dispara el algoritmo manualmente (botón "ejecutar ahora")
   */
  runPricingNow: async (): Promise<{ message: string }> => {
    return ApiClient.post<{ message: string }, Record<string, never>>('/api/tasks/pricing/run-now', {});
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

export const ApiRepository = {
};
