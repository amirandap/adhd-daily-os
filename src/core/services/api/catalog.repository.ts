import type { Category, UserStats, TimelineEvent, ProgressRecord, ApiResponse } from '../../../models';
import { ApiClient } from './client';

// Repositorio de categorías unificadas
export const CategoryRepository = {
  /**
   * Obtiene categorías por tipo
   */
  getByType: async (type: 'skill' | 'task_type' | 'reward_type' | 'time_slot'): Promise<Category[]> => {
    return ApiClient.get<Category[]>(`/api/categories/type/${type}`);
  },

  /**
   * Actualiza una categoría existente
   */
  update: async (id: string, updates: Partial<Category>): Promise<Category> => {
    return ApiClient.patch<Category, Partial<Category>>(`/api/categories/${id}`, updates);
  },
  
  /**
   * Elimina una categoría
   */
  delete: async (id: string): Promise<void> => {
    return ApiClient.delete<void>(`/api/categories/${id}`);
  },

  getTaskTypes: async (): Promise<Category[]> => {
    return CategoryRepository.getByType('task_type');
  },
};

// Repositorio de estadísticas
export const StatsRepository = {
  /**
   * Obtiene las estadísticas actuales
   */
  getUserStats: async (): Promise<UserStats> => {
    return ApiClient.get<UserStats>('/api/stats');
  },
};

// Repositorio de timeline
export const TimelineRepository = {
  
  /**
   * Obtiene eventos de timeline por fecha
   */
  getByDate: async (date: string): Promise<TimelineEvent[]> => {
    return ApiClient.get<TimelineEvent[]>(`/api/timeline?date=${date}`);
  },
};

// Repositorio de progreso
export const ProgressRepository = {
  
  /**
   * Obtiene el progreso por fecha
   */
  getByDate: async (date: string): Promise<ProgressRecord[]> => {
    return ApiClient.get<ProgressRecord[]>(`/api/progress?date=${date}`);
  },
  
  /**
   * Descompletar una tarea
   */
  uncompleteTask: async (taskId: string, taskName: string, coins: number): Promise<ApiResponse<{ message: string; coins: number }>> => {
    return ApiClient.post<ApiResponse<{ message: string; coins: number }>>('/api/progress/uncomplete', {
      taskId,
      taskName,
      coins
    });
  }
};
