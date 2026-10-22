/**
 * useTaskMutations Hook
 * Mutations de React Query para operaciones de tareas con optimistic updates
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { Logger } from '../../utils/logger';
import type { DifficultyFeedback, ProgressRecord, UserStats, Task, TaskPatchDTO } from '../../models';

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

    // Silenciado en el toast global de errores: useTaskInteractions ya
    // muestra un alert() al usuario para los errores reales.
    meta: { silent: true },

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

    // Sincronizar con servidor después de la mutación.
    // NOTA: NO invalidamos en onSettled — el optimistic update + setQueryData
    // mantienen el cache correcto sin generar GETs extra. El polling periódico
    // de useTodayProgress/useUserStats cubre la sincronización cross-device.
    onSuccess: (data) => {
      Logger.debug('✅ Tarea completada en el servidor:', data);
      // Server ledger includes consistency bonus in a separate activity_log row.
      // Optimistic base coins aren't authoritative; reconcile immediately.
      queryClient.invalidateQueries({ queryKey: queryKeys.userStats });
      queryClient.invalidateQueries({ queryKey: queryKeys.taskConsistency });
      queryClient.invalidateQueries({ queryKey: queryKeys.rewards });

      // Actualizar todayProgress con datos reales del servidor
      if (data.data) {
        queryClient.setQueryData<Record<string, ProgressRecord>>(
          queryKeys.todayProgress,
          (old) => ({
            ...old,
            [data.data!.taskId]: data.data!,
          })
        );
      }
    },

    // Solo en error: invalidar para forzar resincronización con el servidor
    // (el rollback en onError ya restauró el estado optimista anterior).
    onSettled: (_data, error) => {
      queryClient.invalidateQueries({ queryKey: ['routine'] });
      if (error) {
        queryClient.invalidateQueries({ queryKey: queryKeys.todayProgress });
        queryClient.invalidateQueries({ queryKey: queryKeys.userStats });
      }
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

    // Silenciado en el toast global de errores: useTaskInteractions ya
    // muestra un alert() al usuario para los errores reales.
    meta: { silent: true },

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
          // The `_removed` variable captures and discards the completed task entry from the map
          const { [taskId]: _removed, ...rest } = old;
          return rest;
        }
      );

      // Actualizar stats (restar monedas ganadas de vuelta)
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
      queryClient.invalidateQueries({ queryKey: queryKeys.rewards });
      // The server may reverse both the base award and consistency bonus.
      queryClient.invalidateQueries({ queryKey: queryKeys.userStats });
      queryClient.invalidateQueries({ queryKey: queryKeys.taskConsistency });
    },

    // Solo invalidar si hay error — el optimistic update ya cubre el caso exitoso.
    onSettled: (_data, error) => {
      queryClient.invalidateQueries({ queryKey: ['routine'] });
      if (error) {
        queryClient.invalidateQueries({ queryKey: queryKeys.todayProgress });
        queryClient.invalidateQueries({ queryKey: queryKeys.userStats });
      }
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
    // El error ya lo maneja/silencia la mutation delegada (complete/uncomplete).
    meta: { silent: true },
  });
}

/**
 * Hook para reordenar tareas con optimistic update
 *
 * Patrón TanStack Query:
 *  onMutate  → actualiza queryKeys.tasks en cache inmediatamente (sin esperar red)
 *  onError   → revierte al snapshot si falla la petición
 *  onSettled → invalida para confirmar desde el servidor
 */
export function useReorderTasks() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (tasks: { id: string; displayOrder: number }[]) =>
      ApiService.Tasks.reorder(tasks),

    onMutate: async (reorderedItems) => {
      // Cancelar queries pendientes para no sobrescribir el optimistic update
      await queryClient.cancelQueries({ queryKey: queryKeys.tasks });

      // Snapshot para rollback
      const previousTasks = queryClient.getQueryData<Task[]>(queryKeys.tasks);

      // Actualizar el orden en el cache de React Query directamente
      queryClient.setQueryData<Task[]>(queryKeys.tasks, (old) => {
        if (!old) return old;
        const orderMap = new Map(reorderedItems.map(t => [t.id, t.displayOrder]));
        return old
          .map(t => orderMap.has(t.id) ? { ...t, displayOrder: orderMap.get(t.id)! } : t)
          .sort((a, b) => (a.displayOrder ?? Infinity) - (b.displayOrder ?? Infinity));
      });

      Logger.debug('✨ Optimistic update: tareas reordenadas', reorderedItems.length);
      return { previousTasks };
    },

    onError: (err, _vars, context) => {
      Logger.error('❌ Error al reordenar tareas, revirtiendo:', err);
      if (context?.previousTasks) {
        queryClient.setQueryData(queryKeys.tasks, context.previousTasks);
      }
    },

    onSettled: () => {
      // Refetch para confirmar el orden real del servidor
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks });
    },
  });
}

/**
 * Hook para cambiar la categoría de una tarea (e.g. rutina ↔ incentivo)
 * con optimistic update
 */
export function useUpdateTaskCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      taskId,
      updates,
    }: {
      taskId: string;
      updates: TaskPatchDTO;
    }) => {
      return await ApiService.Tasks.patch(taskId, updates);
    },

    onMutate: async ({ taskId, updates }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasks });

      const previousTasks = queryClient.getQueryData<Task[]>(queryKeys.tasks);

      // `updates` viene en la forma de escritura (skill/categoryId); el modelo
      // de lectura usa skillId/taskTypeId, así que hay que traducir.
      const readShape: Partial<Task> = {};
      if (updates.name !== undefined) readShape.name = updates.name;
      if (updates.description !== undefined) readShape.description = updates.description;
      if (updates.coins !== undefined) readShape.coins = updates.coins;
      if (updates.emoji !== undefined) readShape.emoji = updates.emoji;
      if (updates.skill !== undefined) readShape.skillId = updates.skill;
      if (updates.categoryId !== undefined) readShape.taskTypeId = updates.categoryId;
      if (updates.startTime !== undefined) readShape.startTime = updates.startTime;
      if (updates.endTime !== undefined) readShape.endTime = updates.endTime;
      if (updates.daysOfWeek !== undefined) readShape.daysOfWeek = updates.daysOfWeek;
      if (updates.timeSlotId !== undefined) readShape.timeSlotId = updates.timeSlotId;

      queryClient.setQueryData<Task[]>(queryKeys.tasks, (old) => {
        if (!old) return old;
        return old.map(t =>
          t.id === taskId ? { ...t, ...readShape } : t
        );
      });

      Logger.debug('✨ Optimistic update: categoría de tarea cambiada', { taskId, updates });
      return { previousTasks };
    },

    onError: (err, _vars, context) => {
      Logger.error('❌ Error al cambiar categoría, revirtiendo:', err);
      if (context?.previousTasks) {
        queryClient.setQueryData(queryKeys.tasks, context.previousTasks);
      }
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks });
    },
  });
}

/**
 * Hook para crear una tarea con optimistic update
 */
export function useCreateTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (task: Partial<Task>) => {
      return await ApiService.Tasks.create(task);
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks });
      queryClient.invalidateQueries({ queryKey: queryKeys.timeline });
      queryClient.invalidateQueries({ queryKey: queryKeys.userStats });
    },
  });
}

/**
 * Hook para actualizar una tarea existente
 */
export function useUpdateTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ taskId, updates }: { taskId: string; updates: Partial<Task> }) => {
      return await ApiService.Tasks.update(taskId, updates);
    },

    onMutate: async ({ taskId, updates }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasks });
      const previousTasks = queryClient.getQueryData<Task[]>(queryKeys.tasks);

      queryClient.setQueryData<Task[]>(queryKeys.tasks, (old) => {
        if (!old) return old;
        return old.map(t => t.id === taskId ? { ...t, ...updates } : t);
      });

      return { previousTasks };
    },

    onError: (_err, _vars, context) => {
      if (context?.previousTasks) {
        queryClient.setQueryData(queryKeys.tasks, context.previousTasks);
      }
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks });
    },
  });
}

/**
 * Hook para eliminar una tarea
 */
export function useDeleteTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (taskId: string) => {
      return await ApiService.Tasks.delete(taskId);
    },

    onMutate: async (taskId) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasks });
      const previousTasks = queryClient.getQueryData<Task[]>(queryKeys.tasks);

      queryClient.setQueryData<Task[]>(queryKeys.tasks, (old) => {
        if (!old) return old;
        return old.filter(t => t.id !== taskId);
      });

      return { previousTasks };
    },

    onError: (_err, _vars, context) => {
      if (context?.previousTasks) {
        queryClient.setQueryData(queryKeys.tasks, context.previousTasks);
      }
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks });
    },
  });
}
