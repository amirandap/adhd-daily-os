/**
 * useRoulette Hook
 *
 * React Query hooks for the daily incentive roulette.
 *  - useRouletteToday: GET current state for today (null if not spun yet)
 *  - useSpinRoulette:  POST /spin (idempotent)
 *  - useCompleteRouletteTask: POST /complete with bonus multiplier
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { useAuthEnabled } from '../useAuthEnabled';
import type { DifficultyFeedback, RouletteState } from '../../models/interfaces';

export function useRouletteToday() {
  const enabled = useAuthEnabled();
  return useQuery<RouletteState | null>({
    queryKey: queryKeys.rouletteToday,
    queryFn: () => ApiService.Roulette.getToday(),
    enabled, // no dispares /api/roulette sin sesión
    staleTime: 1000 * 60, // 1 min — roulette state changes rarely intra-day
    gcTime: 1000 * 60 * 30,
    refetchOnWindowFocus: true,
  });
}

export function useSpinRoulette() {
  const queryClient = useQueryClient();
  return useMutation<RouletteState, Error, void>({
    mutationFn: () => ApiService.Roulette.spin(),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.rouletteToday, data);
    },
  });
}

export function useCompleteRouletteTask() {
  const queryClient = useQueryClient();
  return useMutation({
    // useTaskInteractions maneja el error (409 benigno / aviso propio): sin toast doble.
    meta: { silent: true },
    mutationFn: ({
      taskId,
      taskName,
      coins,
      difficultyFeedback,
    }: {
      taskId: string;
      taskName: string;
      coins: number;
      difficultyFeedback?: DifficultyFeedback;
    }) =>
      ApiService.Roulette.complete(taskId, taskName, coins, difficultyFeedback),
    onSuccess: () => {
      // Refresh roulette state, progress and stats so badges & coins update.
      queryClient.invalidateQueries({ queryKey: queryKeys.rouletteToday });
      queryClient.invalidateQueries({ queryKey: queryKeys.todayProgress });
      queryClient.invalidateQueries({ queryKey: queryKeys.userStats });
      queryClient.invalidateQueries({ queryKey: queryKeys.timeline });
    },
  });
}
