/**
 * TaskProvider - Refactorizado con React Query
 * Provee el contexto de tareas usando React Query para gestión de estado del servidor
 * Mantiene backward compatibility con la interfaz anterior
 */

import React, { useState, useCallback, useMemo, useReducer } from 'react';
import type { ReactNode } from 'react';

import { TaskContext } from './context';
import type { TaskContextType } from './taskTypes';
import type { DifficultyFeedback, Task, ProgressRecord } from '../../models/interfaces';
import { TaskActivationService } from '../../services/task-activation.service';
import { isTaskInTimeWindow } from '../../utils/taskActivation';
import { useNextBoundaryRefresh } from '../../hooks/useNextBoundaryRefresh';

// React Query hooks
import {
  useTasks,
  useTodayProgress,
  useCompleteTask,
  useUncompleteTask,
  useToggleTask,
  useReorderTasks,
} from '../../hooks/reactQuery';

interface TaskProviderProps {
  children: ReactNode;
}

/**
 * Componente proveedor para el contexto de tareas
 * Refactorizado para usar React Query en lugar de useState manual
 */
export const TaskProvider: React.FC<TaskProviderProps> = ({ children }) => {
  // React Query hooks reemplazan useState + useEffect + fetch manual
  const { data: tasks = [], isLoading, error: queryError, refetch: refetchTasks } = useTasks();
  const { data: todayProgress = {} } = useTodayProgress();
  
  // Mutations con optimistic updates automáticos
  const completeTaskMutation = useCompleteTask();
  const uncompleteTaskMutation = useUncompleteTask();
  const toggleTaskMutation = useToggleTask();
  const reorderTasksMutation = useReorderTasks();
  
  // Filtros locales (UI state, no server state)
  const [filters, setFilters] = useState({
    category: undefined as string | undefined,
    searchQuery: '',
    showCompleted: true,
    sortBy: 'time' as 'time' | 'name' | 'coins'
  });

  // Adapter functions para mantener backward compatibility
  const fetchTasks = useCallback(async () => {
    await refetchTasks();
  }, [refetchTasks]);

  const completeTask = useCallback(
    async (taskId: string, difficultyFeedback?: DifficultyFeedback) => {
      const task = tasks.find(t => t.id === taskId);
      if (!task) {
        throw new Error('Tarea no encontrada');
      }

      const result = await completeTaskMutation.mutateAsync({
        taskId,
        taskName: task.name,
        coins: task.coins,
        difficultyFeedback,
      });

      return result.data || undefined;
    },
    [tasks, completeTaskMutation]
  );

  const uncompleteTask = useCallback(
    async (taskId: string) => {
      const task = tasks.find(t => t.id === taskId);
      if (!task) {
        throw new Error('Tarea no encontrada');
      }

      await uncompleteTaskMutation.mutateAsync({
        taskId,
        taskName: task.name,
        coins: task.coins || 0,
      });
    },
    [tasks, uncompleteTaskMutation]
  );

  const toggleTask = useCallback(
    async (taskId: string, difficultyFeedback?: DifficultyFeedback) => {
      const task = tasks.find(t => t.id === taskId);
      if (!task) {
        throw new Error('Tarea no encontrada');
      }

      const result = await toggleTaskMutation.mutateAsync({
        taskId,
        taskName: task.name,
        coins: task.coins,
        difficultyFeedback,
      });

      // result.data puede ser ProgressRecord (si completa) o { message, coins } (si descompleta)
      // Retornar solo si es ProgressRecord
      if (result.data && 'taskId' in result.data) {
        return result.data as ProgressRecord;
      }
      return undefined;
    },
    [tasks, toggleTaskMutation]
  );

  // Filter functions
  const setCategoryFilter = useCallback((category?: string) => {
    setFilters(prev => ({ ...prev, category }));
  }, []);

  const setSearchQuery = useCallback((query: string) => {
    setFilters(prev => ({ ...prev, searchQuery: query }));
  }, []);

  const toggleShowCompleted = useCallback(() => {
    setFilters(prev => ({ ...prev, showCompleted: !prev.showCompleted }));
  }, []);

  const setSortMethod = useCallback((method: 'time' | 'name' | 'coins') => {
    setFilters(prev => ({ ...prev, sortBy: method }));
  }, []);

  // Tick que se incrementa cada vez que una frontera horaria es alcanzada,
  // forzando que filteredTasks se recompute exactamente cuando es necesario.
  const [boundaryTick, advanceTick] = useReducer((n: number) => n + 1, 0);
  useNextBoundaryRefresh(tasks, advanceTick);

  // Tareas filtradas
  const filteredTasks = useMemo(() => {
    void boundaryTick; // incluir en deps para re-evaluar ventanas de tiempo
    if (!Array.isArray(tasks) || tasks.length === 0) {
      return [];
    }

    return tasks
      .filter(task => !filters.category || task.skillId === filters.category)
      .filter(task => TaskActivationService.isTaskActiveToday(task))
      // Ocultar tareas fuera de su ventana horaria; las completadas siempre se muestran
      .filter(task => {
        const isCompleted = todayProgress[task.id]?.completed || false;
        return isCompleted || isTaskInTimeWindow(task);
      })
      .filter(task => {
        if (!filters.searchQuery) return true;
        const query = filters.searchQuery.toLowerCase();
        return (
          task.name.toLowerCase().includes(query) ||
          (task.description || '').toLowerCase().includes(query)
        );
      })
      .filter(task => {
        if (filters.showCompleted) return true;
        const isCompleted = todayProgress[task.id]?.completed || false;
        return !isCompleted;
      })
      .sort((a, b) => {
        switch (filters.sortBy) {
          case 'time':
            if (a.displayOrder !== undefined && b.displayOrder !== undefined) {
              return a.displayOrder - b.displayOrder;
            } else if (a.startTime && b.startTime) {
              return a.startTime.localeCompare(b.startTime);
            } else if (a.startTime) {
              return -1;
            } else if (b.startTime) {
              return 1;
            }
            return (a.displayOrder || a.order || 0) - (b.displayOrder || b.order || 0);

          case 'name':
            return a.name.localeCompare(b.name);

          case 'coins':
            return (b.coins || 0) - (a.coins || 0);

          default:
            return (a.displayOrder || a.order || 0) - (b.displayOrder || b.order || 0);
        }
      });
  }, [tasks, filters, todayProgress, boundaryTick]);

  // Helper functions
  const getTaskById = useCallback(
    (taskId: string) => tasks.find(t => t.id === taskId),
    [tasks]
  );

  const isTaskCompleted = useCallback(
    (taskId: string) => !!todayProgress[taskId]?.completed,
    [todayProgress]
  );

  const getTaskProgress = useCallback(
    (taskId: string) => todayProgress[taskId],
    [todayProgress]
  );

  const reorderTasks = useCallback(
    (reorderedTasks: Task[]) => {
      const items = reorderedTasks
        .filter(t => t.displayOrder !== undefined)
        .map(t => ({ id: t.id, displayOrder: t.displayOrder! }));
      reorderTasksMutation.mutate(items);
    },
    [reorderTasksMutation]
  );

  // Estado para backward compatibility
  const state = useMemo(
    () => ({
      tasks,
      filteredTasks,
      loading: isLoading,
      error: queryError?.message || null,
      todayProgress,
      filters,
    }),
    [tasks, filteredTasks, isLoading, queryError, todayProgress, filters]
  );

  // Context value
  const contextValue: TaskContextType = useMemo(
    () => ({
      state,
      fetchTasks,
      completeTask,
      uncompleteTask,
      toggleTask,
      setCategoryFilter,
      setSearchQuery,
      toggleShowCompleted,
      setSortMethod,
      getTaskById,
      isTaskCompleted,
      getTaskProgress,
      reorderTasks,
    }),
    [
      state,
      fetchTasks,
      completeTask,
      uncompleteTask,
      toggleTask,
      setCategoryFilter,
      setSearchQuery,
      toggleShowCompleted,
      setSortMethod,
      getTaskById,
      isTaskCompleted,
      getTaskProgress,
      reorderTasks,
    ]
  );

  return <TaskContext.Provider value={contextValue}>{children}</TaskContext.Provider>;
};
