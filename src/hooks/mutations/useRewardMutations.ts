/**
 * useRewardMutations Hook
 * Mutations de React Query para operaciones de recompensas con optimistic updates
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { Logger } from '../../utils/logger';
import type { UserStats, Reward } from '../../models';

/**
 * Hook para redimir una recompensa con optimistic update
 */
export function useRedeemReward() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (rewardId: string) => {
      return await ApiService.Rewards.redeem(rewardId);
    },

    // Optimistic update
    onMutate: async (rewardId) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.userStats });

      // Snapshot del estado anterior
      const previousStats = queryClient.getQueryData<UserStats>(
        queryKeys.userStats
      );

      // Obtener el costo de la recompensa desde el cache
      const rewards = queryClient.getQueryData<Reward[]>(queryKeys.rewards);
      const reward = rewards?.find(r => r.id === rewardId);
      const rewardCost = reward?.cost || 0;

      // Actualizar stats optímisticamente (restar monedas)
      if (previousStats && rewardCost > 0) {
        queryClient.setQueryData<UserStats>(queryKeys.userStats, {
          ...previousStats,
          availableCoins: previousStats.availableCoins - rewardCost,
          totalCoins: previousStats.totalCoins - rewardCost,
        });

        Logger.debug('✨ Optimistic update: Recompensa redimida', {
          rewardId,
          cost: rewardCost,
        });
      }

      return { previousStats, rewardCost };
    },

    // Rollback en caso de error
    onError: (err, _rewardId, context) => {
      Logger.error('❌ Error al redimir recompensa, revirtiendo:', err);

      if (context?.previousStats) {
        queryClient.setQueryData(queryKeys.userStats, context.previousStats);
      }
    },

    // Sincronizar con servidor
    onSuccess: (_data, rewardId) => {
      Logger.debug('✅ Recompensa redimida en el servidor:', { rewardId });
      // No escribir stats aquí — onSettled invalida y hace refetch desde la fuente de verdad
    },

    onSettled: () => {
      // Refetch stats reales desde el servidor (activity_log como fuente de verdad)
      queryClient.invalidateQueries({ queryKey: queryKeys.userStats });
    },
  });
}

/**
 * Hook para verificar si una recompensa se puede redimir
 */
export function useCanRedeemReward(rewardId: string): boolean {
  const queryClient = useQueryClient();
  const stats = queryClient.getQueryData<UserStats>(queryKeys.userStats);
  const rewards = queryClient.getQueryData<Reward[]>(queryKeys.rewards);
  
  const reward = rewards?.find(r => r.id === rewardId);
  const rewardCost = reward?.cost || 0;
  const availableCoins = stats?.availableCoins || 0;

  return availableCoins >= rewardCost;
}
