/**
 * useRewardMutations Hook
 * Mutations de React Query para operaciones de recompensas con optimistic updates
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { Logger } from '../../utils/logger';
import { executeHAAction, getHAConfig, type HAAction } from '../../services/homeassistant.browser';
import { mutationErrorToast } from '../../services/mutationErrorToast.service';
import type { UserStats, Reward, RewardCategory } from '../../models';

const MANUAL_ACTIVATION_MESSAGE =
  '⚠️ El premio se canjeó, pero no se pudo activar solo. Pídele a papá o mamá que lo active.';

/**
 * Hook para redimir una recompensa con optimistic update
 */
export function useRedeemReward() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (rewardId: string) => {
      return await ApiService.Rewards.redeem(rewardId);
    },

    // Silenciado en el toast global de errores: usePurchaseFlow ya muestra
    // el error en el overlay de RewardInfoModal/ConfirmationSheet/ConfirmationModalKid.
    meta: { silent: true },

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
    onSuccess: (data, rewardId) => {
      Logger.debug('✅ Recompensa redimida en el servidor:', { rewardId });

      // Browser HA: fires when:
      // 1. backend explicitly deferred (mode=internal), OR
      // 2. backend failed the HA call, OR
      // 3. user has browser HA enabled
      // El backend agrupa el estado de HA en `homeAssistant`; se lee también la
      // forma plana anterior por si queda una respuesta vieja en vuelo.
      const ha = data?.homeAssistant;
      const backendDeferred =
        ha?.requiresManualActivation === true || data?.homeAssistantDeferredToBrowser === true;
      const backendHAFailed =
        ha?.executed === false || data?.homeAssistantActionExecuted === false;
      // Las monedas ya se cobraron: si el navegador tampoco logra activar el
      // premio, hay que avisar para que alguien lo active a mano.
      const requiresManualActivation = ha?.requiresManualActivation === true;
      const haConfig = getHAConfig();
      if (backendDeferred || backendHAFailed || haConfig.enabled) {
        const rewards = queryClient.getQueryData<Reward[]>(queryKeys.rewards);
        const reward = rewards?.find(r => r.id === rewardId);
        if (reward?.homeAssistantAction) {
          Logger.debug(`🏠 Intentando HA desde navegador (deferred=${backendDeferred}, backendFailed=${backendHAFailed})...`);
          // force=true when backend failed/deferred: fire even if browser HA not manually enabled
          const force = backendDeferred || backendHAFailed;
          executeHAAction(reward.homeAssistantAction as unknown as HAAction, force).then(ok => {
            Logger.debug(ok
              ? `🏠 HA browser ejecutada para ${reward.name}`
              : `⚠️  HA browser falló para ${reward.name} (no bloquea)`
            );
            if (!ok && requiresManualActivation) {
              mutationErrorToast.notify(MANUAL_ACTIVATION_MESSAGE);
            }
          });
        } else if (requiresManualActivation) {
          mutationErrorToast.notify(MANUAL_ACTIVATION_MESSAGE);
        }
      }
    },

    onSettled: () => {
      // Refetch stats reales desde el servidor (activity_log como fuente de verdad)
      queryClient.invalidateQueries({ queryKey: queryKeys.userStats });
    },
  });
}

/**
 * Hook para deshacer una compra recién hecha (ventana de gracia).
 * Sin optimistic update: el servidor decide (ventana, dueño, idempotencia) y
 * el saldo se refresca al terminar.
 */
export function useUndoRedemption() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (redemptionId: number) => {
      return await ApiService.Rewards.undoRedemption(redemptionId);
    },

    // El toast de compra muestra el error en su propio texto accesible.
    meta: { silent: true },

    onError: (err) => {
      Logger.error('❌ Error al deshacer la compra:', err);
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.userStats });
      queryClient.invalidateQueries({ queryKey: queryKeys.rewards });
      queryClient.invalidateQueries({ queryKey: queryKeys.timeline });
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

/**
 * Hook para crear una recompensa
 */
export function useCreateReward() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (reward: Partial<Reward>) => {
      return await ApiService.Rewards.create(reward);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.rewards });
    },
  });
}

/**
 * Hook para crear una categoría de recompensas (POST /api/categories)
 */
export function useCreateRewardCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (category: Partial<RewardCategory>) => {
      return await ApiService.RewardCategories.create(category);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.rewardCategories });
    },
  });
}

/**
 * Hook para actualizar una recompensa existente
 */
export function useUpdateReward() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ rewardId, updates }: { rewardId: string; updates: Partial<Reward> }) => {
      return await ApiService.Rewards.update(rewardId, updates);
    },

    onMutate: async ({ rewardId, updates }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.rewards });
      const previousRewards = queryClient.getQueryData<Reward[]>(queryKeys.rewards);

      queryClient.setQueryData<Reward[]>(queryKeys.rewards, (old) => {
        if (!old) return old;
        return old.map(r => r.id === rewardId ? { ...r, ...updates } : r);
      });

      return { previousRewards };
    },

    onError: (_err, _vars, context) => {
      if (context?.previousRewards) {
        queryClient.setQueryData(queryKeys.rewards, context.previousRewards);
      }
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.rewards });
    },
  });
}

/**
 * Hook para eliminar una recompensa
 */
export function useDeleteReward() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (rewardId: string) => {
      return await ApiService.Rewards.delete(rewardId);
    },

    onMutate: async (rewardId) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.rewards });
      const previousRewards = queryClient.getQueryData<Reward[]>(queryKeys.rewards);

      queryClient.setQueryData<Reward[]>(queryKeys.rewards, (old) => {
        if (!old) return old;
        return old.filter(r => r.id !== rewardId);
      });

      return { previousRewards };
    },

    onError: (_err, _vars, context) => {
      if (context?.previousRewards) {
        queryClient.setQueryData(queryKeys.rewards, context.previousRewards);
      }
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.rewards });
    },
  });
}
