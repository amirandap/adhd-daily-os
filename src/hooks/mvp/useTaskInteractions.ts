import { useCallback, useRef } from 'react';
import {
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates, arrayMove } from '@dnd-kit/sortable';
import { Logger } from '../../utils/logger';
import { TaskActivationService } from '../../services/task-activation.service';
import { soundPlayer } from '../../utils/sounds';
import { mutationErrorToast } from '../../services/mutationErrorToast.service';
import { ApiError } from '../../services/apiFetch';
import { trackEvent } from '../../utils/analytics';
import { getTaskCompletionPhrase, getExtraCoinsPhrase, type MotivationalPhrase } from '../../utils/motivationalPhrases';
import type { Task, TaskPatchDTO } from '../../models';
import type { RouletteState } from '../../models/interfaces';
import type { TaskContextType, TaskState } from '../../state/tasks/taskTypes';
import type { useUpdateTaskCategory } from '../reactQuery';
import type { useCompleteRouletteTask } from '../queries/useRoulette';
import type { MvpUiState } from './useMvpUiState';

type TaskWithCompleted = Task & { completed: boolean };

type TaskCategoryUpdate = TaskPatchDTO;

interface UseTaskInteractionsParams {
  ui: MvpUiState;
  taskState: TaskState;
  getTaskById: TaskContextType['getTaskById'];
  completeTaskAction: TaskContextType['completeTask'];
  uncompleteTaskAction: TaskContextType['uncompleteTask'];
  reorderTasks: TaskContextType['reorderTasks'];
  updateTaskCategoryMutation: ReturnType<typeof useUpdateTaskCategory>;
  rouletteState: RouletteState | null | undefined;
  completeRouletteMutation: ReturnType<typeof useCompleteRouletteTask>;
  rutinaTasks: TaskWithCompleted[];
  incentivoTasksWithStatus: TaskWithCompleted[];
}

/**
 * Groups all task-interaction behavior of MVPView: click/uncomplete, difficulty
 * feedback (including the roulette bonus path), reorder, and cross-section drag
 * between routine ↔ incentivo. Pure structural extraction — logic unchanged.
 */
export function useTaskInteractions({
  ui,
  taskState,
  getTaskById,
  completeTaskAction,
  uncompleteTaskAction,
  reorderTasks,
  updateTaskCategoryMutation,
  rouletteState,
  completeRouletteMutation,
  rutinaTasks,
  incentivoTasksWithStatus,
}: UseTaskInteractionsParams) {
  const pendingRoutineAuthorizedRef = useRef(false);
  // Tareas con una operación (completar/descompletar) en vuelo: evita doble envío.
  const inFlightRef = useRef<Set<string>>(new Set());
  const handleTaskClick = (taskId: string, options?: { routineAuthorized?: boolean }) => {
    if (taskState.loading) return;
    const task = getTaskById(taskId);
    if (!task) return;
    if (inFlightRef.current.has(taskId)) return;
    if (completeRouletteMutation.isPending && rouletteState?.taskId === taskId) return;

    // Evitar procesar múltiples clicks si ya hay un modal abierto
    if (ui.showFeedbackModal || ui.pendingTaskId) {
      Logger.warn(' Ya hay una operación en progreso, ignorando click');
      return;
    }

    // Obtener estado de completado actual
    // RoutineFlow already checked today's server snapshot in the schedule's
    // timezone. Browser-day progress can refer to a different calendar day.
    const isCompleted = !options?.routineAuthorized && (taskState.todayProgress[taskId]?.completed || false);

    if (isCompleted) {
      // Si ya está completada, descompletarla directamente
      Logger.debug(' Tarea completada, descompletando:', taskId);
      handleUncompleteTask(taskId);
    } else if (options?.routineAuthorized || TaskActivationService.canCompleteTask(task)) {
      // Si no está completada y está disponible, mostrar modal de feedback
      pendingRoutineAuthorizedRef.current = !!options?.routineAuthorized;
      ui.setPendingTaskId(taskId);
      ui.setShowFeedbackModal(true);
    }
  };

  const handleUncompleteTask = async (taskId: string) => {
    if (inFlightRef.current.has(taskId)) return;
    inFlightRef.current.add(taskId);
    try {
      await uncompleteTaskAction(taskId);

      // 🔊 Sonido de descompletar (opcional - puedes usar un sonido diferente)
      soundPlayer.playError(); // O crear un nuevo sonido específico
    } catch (error) {
      Logger.error(' Error al descompletar tarea:', error);
      mutationErrorToast.notify('No se pudo descompletar la tarea. Inténtalo de nuevo.');
    } finally {
      inFlightRef.current.delete(taskId);
    }
  };

  const handleFeedbackSelect = async (feedback: 'angry' | 'neutral' | 'happy') => {
    // IMPORTANTE: Capturar el taskId al inicio del callback para evitar condiciones de carrera
    const taskIdToComplete = ui.pendingTaskId;
    const routineAuthorized = pendingRoutineAuthorizedRef.current;

    if (!taskIdToComplete) {
      Logger.warn('⚠️ No hay taskId pendiente');
      return;
    }
    if (inFlightRef.current.has(taskIdToComplete)) return;
    inFlightRef.current.add(taskIdToComplete);

    // Cerrar el modal inmediatamente para evitar múltiples clicks
    ui.setPendingTaskId(null);
    ui.setShowFeedbackModal(false);
    pendingRoutineAuthorizedRef.current = false;

    try {
      // Verificar si la tarea ya está completada en el estado actual
      const alreadyCompleted = !routineAuthorized && (taskState.todayProgress[taskIdToComplete]?.completed || false);
      if (alreadyCompleted) {
        Logger.warn(' Tarea ya completada, cancelando operación');
        return;
      }

      // Verificar si es un incentivo para usar la frase correcta
      const task = getTaskById(taskIdToComplete);
      const taskType = task ? task.taskTypeId : null;
      const isIncentivo = taskType === 'incentivos';

      // 🎡 Si es la tarea elegida por la ruleta del día y aún no se reclamó,
      // completar vía endpoint de bonus (3× monedas).
      const isRouletteBonus = !!(
        rouletteState &&
        rouletteState.taskId === taskIdToComplete &&
        !rouletteState.completedAt
      );

      if (isRouletteBonus && task) {
        if (completeRouletteMutation.isPending) return;
        await completeRouletteMutation.mutateAsync({
          taskId: taskIdToComplete,
          taskName: task.name,
          coins: task.coins,
          difficultyFeedback: feedback,
        });
        soundPlayer.playCoinsEarned();
        const multiplier = rouletteState?.multiplier ?? 3;
        const phrase: MotivationalPhrase = {
          text: `¡BONUS ${multiplier}×!`,
          emoji: '🏆',
          soundEffect: '¡BOOM!',
        };
        ui.setCelebrationPhrase(phrase);
        ui.setShowCelebration(true);
        return;
      }

      // Llamada al contexto para completar la tarea
      const resultado = await completeTaskAction(taskIdToComplete, feedback);

      // 🔊 Sonido apropiado
      if (isIncentivo) {
        soundPlayer.playCoinsEarned();
      } else {
        soundPlayer.playTaskComplete();
      }

      // Mostrar celebración con frase personalizada. Si la constancia pagó
      // extra, la celebración lo DICE: el refuerzo tiene que llegar junto con
      // su motivo, no como un número más grande sin explicación.
      const bonus = resultado?.consistencyBonus ?? 0;
      const phrase: MotivationalPhrase = bonus > 0
        ? {
            text: `🌟 +${task?.coins ?? 0} por actividad · +${bonus} EXTRA por constancia`,
            emoji: '🔥',
            soundEffect: `${resultado?.consistencyLabel ?? '¡Qué constancia!'} · Total +${(task?.coins ?? 0) + bonus} 🪙`,
          }
        : (isIncentivo ? getExtraCoinsPhrase() : getTaskCompletionPhrase());
      ui.setCelebrationPhrase(phrase);
      ui.setShowCelebration(true);

    } catch (error) {
      Logger.error(' Error completing task:', error);

      // 409 = "ya completada" (tarea o ruleta): duplicado benigno, sin aviso.
      if (error instanceof ApiError && error.status === 409) {
        Logger.warn(' La tarea ya fue completada, actualizando estado...');
        // No mostrar error al usuario, solo registrar el evento
      } else {
        // Mostrar mensaje de error solo para errores reales
        mutationErrorToast.notify('No se pudo completar la tarea. Inténtalo de nuevo.');
      }
    } finally {
      inFlightRef.current.delete(taskIdToComplete);
    }
  };

  const handleFeedbackCancel = () => {
    trackEvent({ name: 'modal_abandoned', props: { modal: 'difficulty' } });
    pendingRoutineAuthorizedRef.current = false;
    ui.setPendingTaskId(null);
    ui.setShowFeedbackModal(false);
  };

  const handleTaskReorder = useCallback((reorderedTasks: Task[]) => {
    // Delega completamente a reorderTasks: la mutación de React Query maneja
    // el optimistic update del cache, la llamada API y el rollback en error.
    reorderTasks(reorderedTasks);
    Logger.debug('🔄 Solicitando reorden de tareas:', reorderedTasks.length);
  }, [reorderTasks]);

  // ─── Cross-section drag: convert tasks between routine ↔ incentivo ───
  const crossSectionSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleCrossSectionDragEnd = useCallback(async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!active || !over) return;

    const draggedTaskId = active.id as string;
    const overId = over.id as string;

    // Determine which section the task originated from
    const isFromRoutine = rutinaTasks.some(t => t.id === draggedTaskId);
    const isFromIncentive = incentivoTasksWithStatus.some(t => t.id === draggedTaskId);

    // Determine target section: check if dropped on a droppable zone or on a task in the other section
    const droppedOnRoutineZone = overId === 'routine' || rutinaTasks.some(t => t.id === overId);
    const droppedOnIncentiveZone = overId === 'incentive' || incentivoTasksWithStatus.some(t => t.id === overId);

    // Cross-section: incentivo → routine
    if (isFromIncentive && droppedOnRoutineZone) {
      Logger.info('🔄 Converting incentivo → rutina:', draggedTaskId);
      const task = getTaskById(draggedTaskId);
      if (task) {
        const updates: TaskCategoryUpdate = {
          categoryId: 'rutinas',
          skill: task.skillId || 'general',
        };
        updateTaskCategoryMutation.mutate({ taskId: draggedTaskId, updates });
      }
      return;
    }

    // Cross-section: routine → incentivo
    if (isFromRoutine && droppedOnIncentiveZone) {
      Logger.info('🔄 Converting rutina → incentivo:', draggedTaskId);
      const task = getTaskById(draggedTaskId);
      if (task) {
        const updates: TaskCategoryUpdate = {
          categoryId: 'incentivos',
          skill: task.skillId || 'general',
        };
        updateTaskCategoryMutation.mutate({ taskId: draggedTaskId, updates });
      }
      return;
    }

    // Same-section reorder: incentivo → incentivo
    if (isFromIncentive && !droppedOnRoutineZone) {
      const oldIndex = incentivoTasksWithStatus.findIndex(t => t.id === draggedTaskId);
      const newIndex = incentivoTasksWithStatus.findIndex(t => t.id === overId);
      if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
        const reordered = arrayMove(incentivoTasksWithStatus, oldIndex, newIndex)
          .map((t, i) => ({ ...t, displayOrder: i + 1 }));
        handleTaskReorder(reordered);
      }
      return;
    }

    // Same-section reorder: routine → routine
    if (isFromRoutine && !droppedOnIncentiveZone) {
      const oldIndex = rutinaTasks.findIndex(t => t.id === draggedTaskId);
      const newIndex = rutinaTasks.findIndex(t => t.id === overId);
      if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
        const reordered = arrayMove(rutinaTasks, oldIndex, newIndex)
          .map((t, i) => ({ ...t, displayOrder: i + 1 }));
        handleTaskReorder(reordered);
      }
      return;
    }

    // Same-section reorder is handled above
  }, [rutinaTasks, incentivoTasksWithStatus, getTaskById, handleTaskReorder, updateTaskCategoryMutation]);

  return {
    handleTaskClick,
    handleUncompleteTask,
    handleFeedbackSelect,
    handleFeedbackCancel,
    handleTaskReorder,
    crossSectionSensors,
    handleCrossSectionDragEnd,
  };
}
