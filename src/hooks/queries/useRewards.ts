/**
 * useRewards Hook
 * Hook de React Query para gestionar recompensas
 */
import { useQuery } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { useAuthEnabled } from '../useAuthEnabled';

/**
 * Hook para obtener todas las recompensas
 */
export function useRewards() {
  const enabled = useAuthEnabled();
  return useQuery({
    queryKey: queryKeys.rewards,
    queryFn: () => ApiService.Rewards.getAll(),
    staleTime: 1000 * 60 * 5, // 5 minutos - las recompensas no cambian frecuentemente
    enabled, // no dispares /api/rewards sin sesión (evita 401 en browsers nuevos)
  });
}

/**
 * Hook para obtener categorías de recompensas
 */
export function useRewardCategories() {
  return useQuery({
    queryKey: queryKeys.rewardCategories,
    queryFn: () => ApiService.RewardCategories.getAll(),
    staleTime: 1000 * 60 * 10, // 10 minutos - las categorías raramente cambian
  });
}

/**
 * Hook para obtener las categorías de incentivo (las que agrupan tareas de incentivo en un bloque del Horario)
 */
export function useIncentiveCategories() {
  return useQuery({
    queryKey: queryKeys.incentiveCategories,
    queryFn: () => ApiService.IncentiveCategories.getAll(),
    staleTime: 1000 * 60 * 10,
  });
}

/**
 * Hook auxiliar para obtener una recompensa desde el cache
 */
export function useRewardFromCache(rewardId: string) {
  const { data: rewards } = useRewards();
  return rewards?.find(reward => reward.id === rewardId);
}

/**
 * Hook para obtener recompensas filtradas por categoría
 */
export function useRewardsByCategory(category?: string) {
  const { data: rewards, ...rest } = useRewards();
  
  const filteredRewards = rewards?.filter(reward => 
    !category || category === 'todas' || reward.rewardTypeId === category
  );
  
  return {
    data: filteredRewards,
    ...rest,
  };
}
