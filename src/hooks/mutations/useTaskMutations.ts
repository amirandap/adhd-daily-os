/**
 * useTaskMutations Hook
 * Mutations de React Query para operaciones de tareas con optimistic updates
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys, invalidateRelatedQueries } from '../../config/queryClient';
import { Logger } from '../../utils/logger';
import type { DifficultyFeedback, ProgressRecord, UserStats } from '../../models';

/**
 * Hook para completar una tarea con optimistic update
 */
export function useCompleteTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      taskId,
      taskName,
      coins,
      difficultyFeedback,
    }: {
      taskId: string;
      taskName: string;
      coins?: number;
      difficultyFeedback?: DifficultyFeedback;
    }) => {
      return await ApiService.Tasks.complete(taskId, taskName, coins || 0, difficultyFeedback);
    },

    // Optimistic update: actualizar cache inmediatamente
    onMutate: async ({ taskId, coins, difficultyFeedback }) => {
      // Cancelar queries pendientes para evitar sobrescribir nuestro optimistic update
      await queryClient.cancelQueries({ queryKey: queryKeys.todayProgress });
      await queryClient.cancelQueries({ queryKey: queryKeys.userStats });

      // Snapshot del estado anterior para rollback
      const previousProgress = queryClient.getQueryData<Record<string, ProgressRecord>>(
        queryKeys.todayProgress
      );
      const previousStats = queryClient.getQueryData<UserStats>(
        queryKeys.userStats
      );

      // Actualizar todayProgress optimísticamente
      queryClient.setQueryData<Record<string, ProgressRecord>>(
        queryKeys.todayProgress,
        (old) => ({
          ...old,
          [taskId]: {
            taskId,
            completed: true,
            completedAt: new Date().toISOString(),
            coinsEarned: coins || 0,
            difficultyFeedback,
          } as ProgressRecord,
        })
      );

      // Actualizar userStats optimísticamente
      if (coins && previousStats) {
        queryClient.setQueryData<UserStats>(queryKeys.userStats, {
          ...previousStats,
          availableCoins: previousStats.availableCoins + coins,
          totalCoins: previousStats.totalCoins + coins,
          tasksCompleted: (previousStats.tasksCompleted || 0) + 1,
        });
      }

      Logger.debug('✨ Optimistic update: Tarea completada', { taskId, coins });

      // Retornar contexto para rollback
      return { previousProgress, previousStats };
    },

    // Rollback en caso de error
    onError: (err, _variables, context) => {
      Logger.error('❌ Error al completar tarea, revirtiendo cambios:', err);

      if (context?.previousProgress) {
        queryClient.setQueryData(queryKeys.todayProgress, context.previousProgress);
      }
      if (context?.previousStats) {
        queryClient.setQueryData(queryKeys.userStats, context.previousStats);
      }
    },

    // Sincronizar con servidor después de la mutación
    onSuccess: (data) => {
      Logger.debug('✅ Tarea completada en el servidor:', data);
      
      // Actualizar con datos reales del servidor
      if (data.data) {
        queryClient.setQueryData<Record<string, ProgressRecord>>(
          queryKeys.todayProgress,
          (old) => ({
            ...old,
            [data.data!.taskId]: data.data!,
          })
        );

        // Si el servidor devolvió stats, actualizarlas
        if (data.data.stats) {
          queryClient.setQueryData(queryKeys.userStats, data.data.stats);
        }
      }

      // Invalidar queries relacionadas
      invalidateRelatedQueries('task');
    },

    // Siempre refetch después de settled (éxito o error)
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.todayProgress });
      queryClient.invalidateQueries({ queryKey: queryKeys.userStats });
    },
  });
}

/**
 * Hook para descompletar una tarea con optimistic update
 */
export function useUncompleteTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      taskId,
      taskName,
      coins,
    }: {
      taskId: string;
      taskName: string;
      coins: number;
    }) => {
      return await ApiService.Progress.uncompleteTask(taskId, taskName, coins);
    },

    onMutate: async ({ taskId, coins }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.todayProgress });
      await queryClient.cancelQueries({ queryKey: queryKeys.userStats });

      const previousProgress = queryClient.getQueryData<Record<string, ProgressRecord>>(
        queryKeys.todayProgress
      );
      const previousStats = queryClient.getQueryData<UserStats>(
        queryKeys.userStats
      );

      // Eliminar de todayProgress
      queryClient.setQueryData<Record<string, ProgressRecord>>(
        queryKeys.todayProgress,
        (old) => {
          if (!old) return old;
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          const { [taskId]: _removed, ...rest } = old;
          return rest;
        }
      );

      // Actualizar stats (restar monedas ganadas de vuelta)
      // spentCoins NO cambia al descompletar — solo cambia al canjear premios
      if (previousStats) {
        queryClient.setQueryData<UserStats>(queryKeys.userStats, {
          ...previousStats,
          availableCoins: previousStats.availableCoins - coins,
          totalCoins: previousStats.totalCoins - coins,
          tasksCompleted: Math.max(0, (previousStats.tasksCompleted || 0) - 1),
        });
      }

      Logger.debug('✨ Optimistic update: Tarea descompletada', { taskId });

      return { previousProgress, previousStats };
    },

    onError: (err, _variables, context) => {
      Logger.error('❌ Error al descompletar tarea, revirtiendo:', err);

      if (context?.previousProgress) {
        queryClient.setQueryData(queryKeys.todayProgress, context.previousProgress);
      }
      if (context?.previousStats) {
        queryClient.setQueryData(queryKeys.userStats, context.previousStats);
      }
    },

    onSuccess: () => {
      Logger.debug('✅ Tarea descompletada en el servidor');
      invalidateRelatedQueries('task');
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.todayProgress });
      queryClient.invalidateQueries({ queryKey: queryKeys.userStats });
    },
  });
}

/**
 * Hook para toggle de tarea (completar/descompletar)
 * Decide automáticamente qué acción tomar según el estado actual
 */
export function useToggleTask() {
  const completeTask = useCompleteTask();
  const uncompleteTask = useUncompleteTask();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      taskId,
      taskName,
      coins,
      difficultyFeedback,
    }: {
      taskId: string;
      taskName: string;
      coins?: number;
      difficultyFeedback?: DifficultyFeedback;
    }) => {
      // Verificar si la tarea ya está completada
      const todayProgress = queryClient.getQueryData<Record<string, ProgressRecord>>(
        queryKeys.todayProgress
      );
      const isCompleted = todayProgress?.[taskId]?.completed || false;

      if (isCompleted) {
        // Descompletar
        return uncompleteTask.mutateAsync({ taskId, taskName, coins: coins || 0 });
      } else {
        // Completar
        return completeTask.mutateAsync({ taskId, taskName, coins, difficultyFeedback });
      }
    },
  });
}
