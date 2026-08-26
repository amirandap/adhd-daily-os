/**
 * useTaskDeadlineEnforcement Hook
 * Toggle en DB (tabla task_settings) de si endTime bloquea completar una tarea vencida.
 * Lectura por /api/settings/task-deadline: es la única ruta de settings sin
 * requireParentOrg, porque TaskProvider la pide también en la vista de la niña.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../services/apiFetch';
import { queryKeys } from '../../config/queryClient';
import { useAuthEnabled } from '../useAuthEnabled';

interface TaskDeadlineSetting {
  enforceTaskDeadline: boolean;
}

export function useTaskDeadlineEnforcement() {
  const enabled = useAuthEnabled();
  return useQuery({
    queryKey: queryKeys.taskDeadlineEnforcement,
    queryFn: () => apiFetch<TaskDeadlineSetting>('/api/settings/task-deadline'),
    staleTime: 1000 * 60 * 5,
    enabled,
  });
}

export function useSetTaskDeadlineEnforcement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enforceTaskDeadline: boolean) =>
      apiFetch<TaskDeadlineSetting>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ enforceTaskDeadline }),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.taskDeadlineEnforcement, {
        enforceTaskDeadline: data.enforceTaskDeadline,
      });
    },
  });
}
