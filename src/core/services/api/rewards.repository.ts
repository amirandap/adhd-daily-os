import { getRewardDisplayIcon } from '../../../utils/iconHelpers';
import type { Reward, RewardCategory, ApiResponse, RedeemRewardDTO, RewardPriceHistoryEntry } from '../../../models';
import { ApiClient } from './client';

// Repositorio de recompensas
export interface PrerequisiteConfigRow {
  taskId: string;
  taskName: string;
  daysOfWeek: string;
  enabled: number | boolean;
  sortOrder: number;
}

export interface UndoRedemptionResult {
  message: string;
  rewardName: string;
  coinsRefunded: number;
  coinsRemaining: number;
  priceReverted: boolean;
}

export const RewardRepository = {
  getPrerequisitesConfig: async (rewardId: string): Promise<PrerequisiteConfigRow[]> => {
    return ApiClient.get<PrerequisiteConfigRow[]>(`/api/rewards/${encodeURIComponent(rewardId)}/prerequisites/config`);
  },
  savePrerequisite: async (rewardId: string, params: {
    taskId: string;
    daysOfWeek: string;
    enabled: boolean;
  }): Promise<{ok: boolean}> => {
    return ApiClient.put<{ok: boolean}, typeof params>(
      `/api/rewards/${encodeURIComponent(rewardId)}/prerequisites`, params
    );
  },
  deletePrerequisite: async (rewardId: string, taskId: string): Promise<{ok: boolean}> => {
    return ApiClient.delete<{ok: boolean}>(
      `/api/rewards/${encodeURIComponent(rewardId)}/prerequisites/${encodeURIComponent(taskId)}`
    );
  },
  /**
   * Obtiene todas las recompensas
   */
  getAll: async (): Promise<Reward[]> => {
    const rewards = await ApiClient.get<Reward[]>('/api/rewards');
    return rewards.map(reward => ({ ...reward, emoji: getRewardDisplayIcon(reward) }));
  },
  
  /**
   * Obtiene una recompensa por su ID
   */
  getById: async (id: string): Promise<Reward> => {
    const reward = await ApiClient.get<Reward>(`/api/rewards/${id}`);
    return { ...reward, emoji: getRewardDisplayIcon(reward) };
  },
  
  /**
   * Crea una nueva recompensa
   */
  create: async (reward: Partial<Reward>): Promise<Reward> => {
    return ApiClient.post<Reward, Partial<Reward>>('/api/rewards', reward);
  },
  
  /**
   * Actualiza una recompensa existente
   */
  update: async (id: string, updates: Partial<Reward>): Promise<Reward> => {
    return ApiClient.put<Reward, Partial<Reward>>(`/api/rewards/${id}`, updates);
  },
  
  /**
   * Elimina una recompensa
   */
  delete: async (id: string): Promise<void> => {
    return ApiClient.delete<void>(`/api/rewards/${id}`);
  },
  
  /**
   * Redime una recompensa
   * Stats se actualizan vía React Query invalidation en onSettled, no aquí.
   */
  redeem: async (rewardId: string): Promise<ApiResponse<{ totalCoins: number; tasksCompleted: number; currentStreak: number }>> => {
    // Desde /horario el servidor aplica las ventanas de tienda del horario lineal.
    const fromRoutineView = window.location.pathname.startsWith('/horario');
    return ApiClient.post<ApiResponse<{ totalCoins: number; tasksCompleted: number; currentStreak: number }>, RedeemRewardDTO>(
      `/api/rewards/${rewardId}/redeem`,
      { rewardId },
      fromRoutineView ? { 'X-Routine-Mode': '1' } : undefined
    );
  },

  /**
   * Devuelve un canje accidental (solo padres). Borra la fila de activity_log
   * correspondiente — refunda las monedas y, si aplica, revierte el spike de
   * precio dinámico que ese canje haya disparado.
   */
  unclaim: async (activityLogId: number): Promise<ApiResponse<{ rewardName: string; coinsRefunded: number; priceReverted: boolean }>> => {
    return ApiClient.post<ApiResponse<{ rewardName: string; coinsRefunded: number; priceReverted: boolean }>, Record<string, never>>(
      `/api/rewards/redemptions/${activityLogId}/unclaim`,
      {}
    );
  },

  /**
   * Deshace SU compra dentro de la ventana de gracia (la niña desde el toast).
   * El servidor valida ventana, dueño y que no esté ya deshecha/devuelta.
   */
  undoRedemption: async (redemptionId: number): Promise<UndoRedemptionResult> => {
    return ApiClient.post<UndoRedemptionResult, Record<string, never>>(
      `/api/rewards/redemptions/${redemptionId}/undo`,
      {}
    );
  },

  /**
   * Historial de precios dinámicos de rewards (todos los cambios recientes)
   */
  getPriceHistory: async (limit: number = 50): Promise<RewardPriceHistoryEntry[]> => {
    return ApiClient.get<RewardPriceHistoryEntry[]>(`/api/rewards/price-history?limit=${limit}`);
  },
  /**
   * Historial de precios para un reward específico
   */
  getPriceHistoryForReward: async (rewardId: string, limit: number = 30): Promise<RewardPriceHistoryEntry[]> => {
    return ApiClient.get<RewardPriceHistoryEntry[]>(`/api/rewards/${rewardId}/price-history?limit=${limit}`);
  },
};

// Nuevo: Repositorio de categorías de recompensas
// El router /api/reward-categories fue eliminado: solo aplanaba
// metadata ⇄ {startHour, endHour} sobre /api/categories?type=time_slot.
// Ese mapeo vive ahora acá, del lado del cliente.
interface TimeSlotCategoryDTO {
  id: string;
  name: string;
  emoji: string;
  orderIndex?: number;
  metadata?: { startHour?: string | null; endHour?: string | null } | null;
}

const toRewardCategory = (cat: TimeSlotCategoryDTO): RewardCategory => ({
  id: cat.id,
  name: cat.name,
  emoji: cat.emoji,
  orderIndex: cat.orderIndex,
  startHour: cat.metadata?.startHour ?? null,
  endHour: cat.metadata?.endHour ?? null,
});

export const RewardCategoryRepository = {
  /**
   * Obtiene todas las categorías de recompensas
   */
  getAll: async (): Promise<RewardCategory[]> => {
    const categories = await ApiClient.get<TimeSlotCategoryDTO[]>('/api/categories?type=time_slot&applicable_to=rewards');
    return categories.map(toRewardCategory);
  },

  /**
   * Crea una nueva categoría de recompensa
   */
  create: async (category: Partial<RewardCategory>): Promise<RewardCategory> => {
    const created = await ApiClient.post<TimeSlotCategoryDTO, Record<string, unknown>>('/api/categories', {
      id: category.id,
      name: category.name,
      emoji: category.emoji,
      type: 'time_slot',
      applicableTo: 'rewards',
      orderIndex: category.orderIndex ?? 0,
      metadata: {
        startHour: category.startHour ?? null,
        endHour: category.endHour ?? null,
      },
    });
    return toRewardCategory(created);
  },
};

/** Categorías de incentivo: las mismas time_slot pero aplicables a tareas (no a premios). */
export const IncentiveCategoryRepository = {
  getAll: async (): Promise<RewardCategory[]> => {
    const categories = await ApiClient.get<TimeSlotCategoryDTO[]>('/api/categories?type=time_slot&applicable_to=tasks');
    return categories.map(toRewardCategory);
  },

  create: async (category: Partial<RewardCategory>): Promise<RewardCategory> => {
    const created = await ApiClient.post<TimeSlotCategoryDTO, Record<string, unknown>>('/api/categories', {
      id: category.id,
      name: category.name,
      emoji: category.emoji,
      type: 'time_slot',
      applicableTo: 'tasks',
      orderIndex: category.orderIndex ?? 0,
    });
    return toRewardCategory(created);
  },

  delete: async (id: string): Promise<void> => {
    return ApiClient.delete<void>(`/api/categories/${id}`);
  },
};
