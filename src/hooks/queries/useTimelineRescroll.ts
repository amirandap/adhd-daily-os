/**
 * useTimelineRescroll Hook
 * Segundos de inactividad tras los que el timeline vuelve solo a la próxima
 * tarea (task_settings.timeline_rescroll_seconds). Lectura por una ruta sin
 * requireParentOrg porque el timeline lo ve la niña o el iframe de HA;
 * la escritura es PATCH /api/settings (solo padres, desde la pestaña Config).
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../services/apiFetch';
import { queryKeys } from '../../config/queryClient';
import { useAuthEnabled } from '../useAuthEnabled';

export const DEFAULT_TIMELINE_RESCROLL_SECONDS = 60;
export const MIN_TIMELINE_RESCROLL_SECONDS = 10;
export const MAX_TIMELINE_RESCROLL_SECONDS = 3600;

interface TimelineRescrollSetting {
  timelineRescrollSeconds: number;
}

export function useTimelineRescroll() {
  const enabled = useAuthEnabled();
  return useQuery({
    queryKey: queryKeys.timelineRescroll,
    queryFn: () => apiFetch<TimelineRescrollSetting>('/api/settings/timeline-rescroll'),
    staleTime: 1000 * 60 * 5,
    enabled,
  });
}

export function useSetTimelineRescroll() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (timelineRescrollSeconds: number) =>
      apiFetch<TimelineRescrollSetting>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ timelineRescrollSeconds }),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.timelineRescroll, {
        timelineRescrollSeconds: data.timelineRescrollSeconds,
      });
    },
  });
}
