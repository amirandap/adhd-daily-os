import type { Punishment, RouletteState, DifficultyFeedback, CompleteTaskDTO, ApiResponse } from '../../../models';
import { ApiClient, ApiError } from './client';

export const PunishmentRepository = {
  getAll: async (): Promise<Punishment[]> => {
    return ApiClient.get<Punishment[]>('/api/punishments');
  },
  create: async (punishment: Partial<Punishment>): Promise<{ message: string }> => {
    return ApiClient.post<{ message: string }, Partial<Punishment>>('/api/punishments', punishment);
  },
  update: async (id: string, updates: Partial<Punishment>): Promise<{ message: string }> => {
    return ApiClient.put<{ message: string }, Partial<Punishment>>(`/api/punishments/${id}`, updates);
  },
  delete: async (id: string): Promise<void> => {
    return ApiClient.delete<void>(`/api/punishments/${id}`);
  },
  apply: async (id: string): Promise<{ coinsSpent: number; coinsRemaining: number }> => {
    return ApiClient.post(`/api/punishments/${id}/apply`, {});
  },
};

// Repositorio de la ruleta diaria
export const RouletteRepository = {
  /**
   * Devuelve el estado de la ruleta para hoy (o null si no hay entrada aún)
   */
  getToday: async (): Promise<RouletteState | null> => {
    try {
      return await ApiClient.get<RouletteState | null>('/api/roulette/today');
    } catch (error) {
      // "Todavía no giró hoy" es un 404, no un fallo: se traduce a null para
      // que la UI distinga ausencia de error real.
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },

  /**
   * Gira la ruleta. Idempotente: si ya hay entrada para hoy, devuelve la misma.
   */
  spin: async (): Promise<RouletteState> => {
    return ApiClient.post<RouletteState, Record<string, never>>('/api/roulette/spin', {});
  },

  /**
   * Completa la tarea elegida por la ruleta aplicando el multiplicador (3×).
   */
  complete: async (
    taskId: string,
    taskName: string,
    coins: number,
    difficultyFeedback?: DifficultyFeedback
  ): Promise<ApiResponse<{ coins: number; multiplier: number; coinsRemaining?: number }>> => {
    return ApiClient.post<
      ApiResponse<{ coins: number; multiplier: number; coinsRemaining?: number }>,
      CompleteTaskDTO
    >('/api/roulette/complete', { taskId, taskName, coins, difficultyFeedback });
  },
};
