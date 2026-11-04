import type { Category, UserStats, TimelineEvent, ProgressRecord, ApiResponse } from '../../../models';
import { ApiClient } from './client';

// Repositorio de categorías unificadas
export const CategoryRepository = {
  /**
   * Obtiene todas las categorías
   */
  getAll: async (): Promise<Category[]> => {
    return ApiClient.get<Category[]>('/api/categories');
  },
  
  /**
   * Obtiene categorías por tipo
   */
  getByType: async (type: 'skill' | 'task_type' | 'reward_type' | 'time_slot'): Promise<Category[]> => {
    return ApiClient.get<Category[]>(`/api/categories/type/${type}`);
  },
  
  /**
   * Obtiene una categoría por ID
   */
  getById: async (id: string): Promise<Category> => {
    return ApiClient.get<Category>(`/api/categories/${id}`);
  },
  
  /**
   * Crea una nueva categoría
   */
  create: async (category: Partial<Category>): Promise<Category> => {
    return ApiClient.post<Category, Partial<Category>>('/api/categories', category);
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
  
  // Helper methods
  getSkills: async (): Promise<Category[]> => {
    return CategoryRepository.getByType('skill');
  },
  
  getTaskTypes: async (): Promise<Category[]> => {
    return CategoryRepository.getByType('task_type');
  },
  
  getRewardTypes: async (): Promise<Category[]> => {
    return CategoryRepository.getByType('reward_type');
  },
  
  getTimeSlots: async (): Promise<Category[]> => {
    return CategoryRepository.getByType('time_slot');
  },
};

// Repositorio de estadísticas
export const StatsRepository = {
  /**
   * Obtiene las estadísticas actuales
   */
  get: async (): Promise<UserStats> => {
    return ApiClient.get<UserStats>('/api/stats');
  },
  
  /**
   * Alias para mantener compatibilidad con código existente
   */
  getUserStats: async (): Promise<UserStats> => {
    return StatsRepository.get();
  },
};

// Repositorio de timeline
export const TimelineRepository = {
  /**
   * Obtiene todos los eventos de timeline
   */
  getAll: async (): Promise<TimelineEvent[]> => {
    return ApiClient.get<TimelineEvent[]>('/api/timeline');
  },
  
  /**
   * Obtiene eventos de timeline por fecha
   */
  getByDate: async (date: string): Promise<TimelineEvent[]> => {
    return ApiClient.get<TimelineEvent[]>(`/api/timeline?date=${date}`);
  },
};

// Servicio de salud de la API
export const HealthRepository = {
  /**
   * Verifica si la API está en funcionamiento
   */
  checkHealth: async (): Promise<{ status: string; timestamp: string }> => {
    return ApiClient.get<{ status: string; timestamp: string }>('/api/health');
  },
};

// Repositorio de progreso
export const ProgressRepository = {
  /**
   * Obtiene todo el progreso
   */
  getAll: async (): Promise<ProgressRecord[]> => {
    return ApiClient.get<ProgressRecord[]>('/api/progress');
  },
  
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
