/**
 * useUserStats Hook
 * Hook de React Query para gestionar estadísticas del usuario
 */
import { useQuery } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';

/**
 * Hook para obtener las estadísticas del usuario
 * Incluye: monedas disponibles, monedas totales, tareas completadas, etc.
 */
export function useUserStats() {
  return useQuery({
    queryKey: queryKeys.userStats,
    queryFn: () => ApiService.Stats.getUserStats(),
    staleTime: 1000 * 30, // 30 segundos - las stats cambian frecuentemente
    gcTime: 1000 * 60 * 30, // 30 minutos en cache
    // Refetch cada 2 minutos para mantener sincronizado
    refetchInterval: 1000 * 60 * 2,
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
