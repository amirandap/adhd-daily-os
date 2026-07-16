/**
 * useUserStats Hook
 * Hook de React Query para gestionar estadísticas del usuario
 */
import { useQuery } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { useAuthEnabled } from '../useAuthEnabled';

/**
 * Hook para obtener las estadísticas del usuario
 * Incluye: monedas disponibles, monedas totales, tareas completadas, etc.
 */
export function useUserStats() {
  const enabled = useAuthEnabled();
  return useQuery({
    queryKey: queryKeys.userStats,
    queryFn: () => ApiService.Stats.getUserStats(),
    enabled, // no dispares /api/stats sin sesión (evita 401 en browsers nuevos)
    staleTime: 1000 * 30, // 30 segundos - las stats cambian frecuentemente
    gcTime: 1000 * 60 * 30, // 30 minutos en cache
    // Polling cada 5 min: las monedas se actualizan localmente con optimistic
    // updates al completar tareas / canjear premios. El polling solo cubre
    // sync cross-device.
    refetchInterval: 1000 * 60 * 5,
    refetchOnWindowFocus: true, // Refetch cuando el usuario regresa
    // Usar datos del cache mientras se revalida en background
    placeholderData: (previousData) => previousData,
  });
}

/**
 * Hook para obtener solo las monedas disponibles
 */
export function useAvailableCoins(): number {
  const { data: stats } = useUserStats();
  return stats?.availableCoins ?? 0;
}

/**
 * Hook para verificar si el usuario tiene suficientes monedas
 */
export function useHasEnoughCoins(cost: number): boolean {
  const availableCoins = useAvailableCoins();
  return availableCoins >= cost;
}
