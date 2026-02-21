/**
 * useTimeline Hook
 * Hook de React Query para gestionar eventos del timeline
 */
import { useQuery } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { getTodayLocal } from '../../utils/dateUtils';

/**
 * Hook para obtener el timeline completo
 */
export function useTimeline() {
  return useQuery({
    queryKey: queryKeys.timeline,
    queryFn: () => ApiService.Timeline.getAll(),
    staleTime: 1000 * 60, // 1 minuto
    refetchInterval: 1000 * 60 * 2, // Refetch cada 2 minutos
  });
}

/**
 * Hook para obtener el timeline de una fecha específica
 */
export function useTimelineByDate(date: string) {
  return useQuery({
    queryKey: queryKeys.timelineByDate(date),
    queryFn: () => ApiService.Timeline.getByDate(date),
    enabled: !!date,
    staleTime: 1000 * 60, // 1 minuto
  });
}

/**
 * Hook para obtener el timeline de hoy
 */
export function useTodayTimeline() {
  const today = getTodayLocal();
  return useTimelineByDate(today);
}
