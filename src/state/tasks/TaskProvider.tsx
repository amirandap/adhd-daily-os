/**
 * TaskProvider - Refactorizado con React Query
 * Provee el contexto de tareas usando React Query para gestión de estado del servidor
 * Mantiene backward compatibility con la interfaz anterior
 */

import React, { useCallback, useMemo, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { TaskContext } from './context';
import type { TaskContextType, TaskWithCompleted } from './taskTypes';
import type { DifficultyFeedback, Task } from '../../models/interfaces';
import { TaskActivationService } from '../../services/task-activation.service';
import { isTaskInTimeWindow, setEnforceTaskDeadline } from '../../utils/taskActivation';
import { useNow } from '../../hooks/useNow';
import { useQueryClient } from '@tanstack/react-query';
import { isNetworkError, queueOfflineTaskAction } from '../../services/offlineTasks';
import { noteFirstActionOfDay, trackEvent } from '../../utils/analytics';

// React Query hooks
import {
  useTasks,
  useTodayProgress,
  useCompleteTask,
  useUncompleteTask,
  useReorderTasks,
  useTaskDeadlineEnforcement,
} from '../../hooks/reactQuery';

interface TaskProviderProps {
  children: ReactNode;
}

interface FilteredTasksCache {
  tasks: Task[];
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
  const { data: tasks = [], isLoading, error: queryError } = useTasks();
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
  const queryClient = useQueryClient();
  const completeTaskMutation = useCompleteTask();
  const uncompleteTaskMutation = useUncompleteTask();
  const reorderTasksMutation = useReorderTasks();
  // El objeto devuelto por useMutation cambia en cada render; mutateAsync/mutate son estables.
  const completeTaskAsync = completeTaskMutation.mutateAsync;
  const uncompleteTaskAsync = uncompleteTaskMutation.mutateAsync;
  const reorderTasksMutate = reorderTasksMutation.mutate;

  const completeTask = useCallback(
    async (taskId: string, difficultyFeedback?: DifficultyFeedback) => {
      const task = tasks.find(t => t.id === taskId);
      if (!task) {
        throw new Error('Tarea no encontrada');
      }

      // Se devuelve la respuesta ENTERA: `data` trae el ProgressRecord y el
      // nivel superior el bonus por constancia, que la celebración necesita.
      try {
        const response = await completeTaskAsync({
          taskId,
          taskName: task.name,
          coins: task.coins,
          difficultyFeedback,
        });
        trackEvent({ name: 'task_completed', props: { kind: task.taskTypeId === 'incentivos' ? 'incentivo' : 'rutina', offline: false } });
        noteFirstActionOfDay();
        return response;
      } catch (err) {
        // Sin red: se guarda en la cola offline y se pinta como hecha.
        if (!isNetworkError(err)) throw err;
        const queued = queueOfflineTaskAction(queryClient, {
          action: 'complete', taskId, taskName: task.name, coins: task.coins || 0, difficultyFeedback,
        });
        trackEvent({ name: 'task_completed', props: { kind: task.taskTypeId === 'incentivos' ? 'incentivo' : 'rutina', offline: true } });
        noteFirstActionOfDay();
        return queued;
      }
    },
    [tasks, completeTaskAsync, queryClient]
  );

  const uncompleteTask = useCallback(
    async (taskId: string) => {
      const task = tasks.find(t => t.id === taskId);
      if (!task) {
        throw new Error('Tarea no encontrada');
      }

      try {
        await uncompleteTaskAsync({
          taskId,
          taskName: task.name,
          coins: task.coins || 0,
        });
      } catch (err) {
        if (!isNetworkError(err)) throw err;
        queueOfflineTaskAction(queryClient, {
          action: 'uncomplete', taskId, taskName: task.name, coins: task.coins || 0,
        });
      }
    },
    [tasks, uncompleteTaskAsync, queryClient]
  );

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

    // Paso 1: filtros básicos (día de la semana)
    const dayFiltered = tasks
      .filter(task => task.applicableToday !== false)
      .filter(task => TaskActivationService.isTaskActiveToday(task));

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

    // Paso 3: ordenar por displayOrder / hora de inicio
    const sorted = timeFiltered.sort((a, b) => {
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
    });

    // Si los datos de origen son los mismos objetos y el conjunto visible no
    // cambió, devolver la referencia anterior: el tick de reloj no re-renderiza.
    const cached = filteredTasksCache.current;
    const sameSources =
      cached !== null &&
      cached.tasks === tasks &&
      cached.todayProgress === todayProgress;

    if (sameSources && hasSameOrderedIds(cached.result, sorted)) {
      return cached.result;
    }

    filteredTasksCache.current = { tasks, todayProgress, result: sorted };
    return sorted;
  }, [tasks, todayProgress, now]);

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

  const reorderTasks = useCallback(
    (reorderedTasks: Task[]) => {
      const items = reorderedTasks
        .filter(t => t.displayOrder !== undefined)
        .map(t => ({ id: t.id, displayOrder: t.displayOrder! }));
      reorderTasksMutate(items);
    },
    [reorderTasksMutate]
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
    }),
    [tasks, filteredTasks, tasksWithCompleted, isLoading, queryError, todayProgress]
  );

  // Context value
  const contextValue: TaskContextType = useMemo(
    () => ({
      state,
      completeTask,
      uncompleteTask,
      getTaskById,
      reorderTasks,
    }),
    [state, completeTask, uncompleteTask, getTaskById, reorderTasks]
  );

  return <TaskContext.Provider value={contextValue}>{children}</TaskContext.Provider>;
};
