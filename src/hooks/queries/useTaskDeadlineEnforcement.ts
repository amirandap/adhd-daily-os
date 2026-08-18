/**
 * useTaskDeadlineEnforcement Hook
 * Toggle en DB (tabla task_settings) de si endTime bloquea completar una tarea vencida.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { useAuthEnabled } from '../useAuthEnabled';

export function useTaskDeadlineEnforcement() {
  const enabled = useAuthEnabled();
  return useQuery({
    queryKey: queryKeys.taskDeadlineEnforcement,
    queryFn: () => ApiService.Tasks.getDeadlineEnforcement(),
    staleTime: 1000 * 60 * 5,
    enabled,
  });
}

export function useSetTaskDeadlineEnforcement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enforceTaskDeadline: boolean) => ApiService.Tasks.setDeadlineEnforcement(enforceTaskDeadline),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.taskDeadlineEnforcement, data);
    },
  });
}
