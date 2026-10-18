import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../services/apiFetch';
import { useAuthEnabled } from '../useAuthEnabled';
import { useAuth } from '../../context/AuthContext';
import type { RoutineSchedule, RoutineState } from '../../types/routine';

export const routineQueryKey = ['routine'] as const;

function useRoutineKey() {
  const { user, betterAuthSession } = useAuth();
  const identity = user?.childId ? `child:${user.childId}`
    : betterAuthSession?.user.id ? `parent:${betterAuthSession.user.id}` : 'anonymous';
  return [...routineQueryKey, identity] as const;
}

export function useRoutine() {
  const enabled = useAuthEnabled();
  const key = useRoutineKey();
  return useQuery({
    queryKey: key,
    queryFn: ({ signal }) => apiFetch<RoutineState>('/api/routine', { signal, credentials: 'include' }),
    enabled,
    staleTime: 5_000,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
}

export function useSaveRoutine() {
  const client = useQueryClient();
  const key = useRoutineKey();
  return useMutation({
    mutationFn: (schedule: RoutineSchedule) => apiFetch<RoutineState>('/api/routine', {
      method: 'PUT', body: JSON.stringify(schedule), credentials: 'include',
    }),
    retry: false,
    onSuccess: state => client.setQueryData(key, state),
  });
}

export function useAdvanceRoutineBlock() {
  const client = useQueryClient();
  const key = useRoutineKey();
  return useMutation({
    mutationFn: (blockId: string) => apiFetch<RoutineState>(`/api/routine/blocks/${encodeURIComponent(blockId)}/advance`, {
      method: 'POST', body: JSON.stringify({ action: 'visited' }), credentials: 'include',
    }),
    retry: false,
    onSuccess: state => client.setQueryData(key, state),
    onError: () => { void client.invalidateQueries({ queryKey: routineQueryKey }); },
  });
}
