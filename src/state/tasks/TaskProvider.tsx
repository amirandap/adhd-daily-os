/**
 * TaskProvider - Refactorizado con React Query
 * Provee el contexto de tareas usando React Query para gestión de estado del servidor
 * Mantiene backward compatibility con la interfaz anterior
 */

import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { TaskContext } from './context';
import type { TaskContextType, TaskWithCompleted } from './taskTypes';
import type { DifficultyFeedback, Task, ProgressRecord } from '../../models/interfaces';
import { TaskActivationService } from '../../services/task-activation.service';
import { isTaskInTimeWindow, setEnforceTaskDeadline } from '../../utils/taskActivation';
import { useNow } from '../../hooks/useNow';

// React Query hooks
import {
  useTasks,
  useTodayProgress,
  useCompleteTask,
  useUncompleteTask,
  useToggleTask,
  useReorderTasks,
  useTaskDeadlineEnforcement,
} from '../../hooks/reactQuery';

interface TaskProviderProps {
  children: ReactNode;
}

interface FilteredTasksCache {
  tasks: Task[];
  filters: unknown;
  todayProgress: unknown;
  result: Task[];
}

interface WithCompletedEntry {
  source: Task;
  completed: boolean;
  value: TaskWithCompleted;
}

const EMPTY_TASKS: Task[] = [];

const hasSameOrderedIds = (a: Task[], b: Task[]): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].id !== b[i].id) return false;
  }
  return true;
};

/**
 * Componente proveedor para el contexto de tareas
 * Refactorizado para usar React Query en lugar de useState manual
 */
export const TaskProvider: React.FC<TaskProviderProps> = ({ children }) => {
  // React Query hooks reemplazan useState + useEffect + fetch manual
  const { data: tasks = [], isLoading, error: queryError, refetch: refetchTasks } = useTasks();
  const { data: todayProgress = {} } = useTodayProgress();
  const { data: deadlineConfig } = useTaskDeadlineEnforcement();
  const now = useNow();

  // Sincroniza el flag `enforce_task_deadline` (DB) hacia taskActivation.ts,
  // que lo lee de forma síncrona en isTaskInTimeWindow/isTaskOverdue —
  // evita tener que pasarlo como prop por TimelineView/useTaskInteractions/MVPView.
  useEffect(() => {
    setEnforceTaskDeadline(!!deadlineConfig?.enforceTaskDeadline);
  }, [deadlineConfig]);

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

      // Se devuelve la respuesta ENTERA: `data` trae el ProgressRecord y el
      // nivel superior el bonus por constancia, que la celebración necesita.
      return completeTaskMutation.mutateAsync({
        taskId,
        taskName: task.name,
        coins: task.coins,
        difficultyFeedback,
      });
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

  // Cache de identidad: el tick de `now` (cada 60s) revalida la ventana horaria,
  // pero solo debe propagar un re-render si el conjunto visible realmente cambió.
  const filteredTasksCache = useRef<FilteredTasksCache | null>(null);

  // Tareas filtradas
  const filteredTasks = useMemo(() => {
    if (!Array.isArray(tasks) || tasks.length === 0) {
      return EMPTY_TASKS;
    }

    // MIN_VISIBLE aplica SOLO a rutinas (taskTypeId !== 'incentivos').
    // Los incentivos siempre se muestran si están en ventana, sin mínimo garantizado.
    // Esto evita que los 20 incentivos (siempre in-window) inflen el conteo y
    // anulen el override de horario para las rutinas.
    const MIN_VISIBLE_RUTINAS = 12;
    const INCENTIVOS_TYPE = 'incentivos';

    // Paso 1: filtros básicos (categoría, día de la semana, búsqueda)
    const dayFiltered = tasks
      .filter(task => task.applicableToday !== false)
      .filter(task => !filters.category || task.skillId === filters.category)
      .filter(task => TaskActivationService.isTaskActiveToday(task))
      .filter(task => {
        if (!filters.searchQuery) return true;
        const query = filters.searchQuery.toLowerCase();
        return (
          task.name.toLowerCase().includes(query) ||
          (task.description || '').toLowerCase().includes(query)
        );
      });

    const isCompleted = (t: Task) => !!(todayProgress[t.id]?.completed);
    const inWindow   = (t: Task) => isCompleted(t) || isTaskInTimeWindow(t, now);

    // Paso 2a: incentivos — mostrar solo los in-window (sin mínimo)
    const incentivosFiltered = dayFiltered.filter(
      t => t.taskTypeId === INCENTIVOS_TYPE && inWindow(t)
    );

    // Paso 2b: rutinas — aplicar ventana horaria con mínimo garantizado
    const rutinasDay = dayFiltered.filter(t => t.taskTypeId !== INCENTIVOS_TYPE);
    let rutinasFiltered: Task[];

    if (rutinasDay.length <= MIN_VISIBLE_RUTINAS) {
      // Pocas rutinas en total: mostrar todas sin filtro horario
      rutinasFiltered = rutinasDay;
    } else {
      const inWindowRutinas = rutinasDay.filter(t => inWindow(t));

      if (inWindowRutinas.length >= MIN_VISIBLE_RUTINAS) {
        // Suficientes rutinas en ventana: filtro estricto
        rutinasFiltered = inWindowRutinas;
      } else {
        // Menos de 12 rutinas en ventana: rellenar con las que están fuera
        // Prioridad: las que empiezan próximamente (startTime ASC), luego las ya pasadas
        const outOfWindow = rutinasDay
          .filter(t => !inWindow(t))
          .sort((a, b) => {
            const startA = a.startTime ?? '00:00';
            const startB = b.startTime ?? '00:00';
            return startA.localeCompare(startB);
          });

        const needed = MIN_VISIBLE_RUTINAS - inWindowRutinas.length;
        rutinasFiltered = [...inWindowRutinas, ...outOfWindow.slice(0, needed)];
      }
    }

    // Combinar: rutinas primero, incentivos al final (MVPView los separará por tipo)
    const timeFiltered = [...rutinasFiltered, ...incentivosFiltered];

    // Paso 3: filtro showCompleted
    const result = timeFiltered.filter(task => {
      if (filters.showCompleted) return true;
      const completed = todayProgress[task.id]?.completed || false;
      return !completed;
    });

    // Paso 4: ordenar
    const sorted = result.sort((a, b) => {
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

    // Si los datos de origen son los mismos objetos y el conjunto visible no
    // cambió, devolver la referencia anterior: el tick de reloj no re-renderiza.
    const cached = filteredTasksCache.current;
    const sameSources =
      cached !== null &&
      cached.tasks === tasks &&
      cached.filters === filters &&
      cached.todayProgress === todayProgress;

    if (sameSources && hasSameOrderedIds(cached.result, sorted)) {
      return cached.result;
    }

    filteredTasksCache.current = { tasks, filters, todayProgress, result: sorted };
    return sorted;
  }, [tasks, filters, todayProgress, now]);

  // Cachea el objeto `{...task, completed}` por task.id: mientras la tarea de
  // origen y su flag de completado no cambien, se reutiliza la misma referencia
  // para que el React.memo de las tarjetas pueda filtrar el re-render.
  const withCompletedCacheRef = useRef(new Map<string, WithCompletedEntry>());

  const tasksWithCompleted = useMemo(() => {
    const cache = withCompletedCacheRef.current;
    const next = new Map<string, WithCompletedEntry>();

    const result = filteredTasks.map(task => {
      const completed = !!todayProgress[task.id]?.completed;
      const entry = cache.get(task.id);

      if (entry && entry.source === task && entry.completed === completed) {
        next.set(task.id, entry);
        return entry.value;
      }

      const value: TaskWithCompleted = { ...task, completed };
      next.set(task.id, { source: task, completed, value });
      return value;
    });

    withCompletedCacheRef.current = next;
    return result;
  }, [filteredTasks, todayProgress]);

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
      tasksWithCompleted,
      loading: isLoading,
      error: queryError?.message || null,
      todayProgress,
      filters,
    }),
    [tasks, filteredTasks, tasksWithCompleted, isLoading, queryError, todayProgress, filters]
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
