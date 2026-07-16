/**
 * useTimeline Hook
 * Hook de React Query para gestionar eventos del timeline
 */
import { useQuery } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { useAuthEnabled } from '../useAuthEnabled';
import { getTodayLocal } from '../../utils/dateUtils';

/**
 * Hook para obtener el timeline completo
 */
export function useTimeline() {
  const enabled = useAuthEnabled();
  return useQuery({
    queryKey: queryKeys.timeline,
    queryFn: () => ApiService.Timeline.getAll(),
    enabled, // no dispares /api/timeline sin sesión
    staleTime: 1000 * 60, // 1 minuto
    // Vista de papá: 5 min es suficiente para monitorear progreso del niño.
    refetchInterval: 1000 * 60 * 5,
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
