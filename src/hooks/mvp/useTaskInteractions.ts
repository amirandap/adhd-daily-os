import { useCallback } from 'react';
import {
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates, arrayMove } from '@dnd-kit/sortable';
import { Logger } from '../../utils/logger';
import { SoundService, TaskActivationService } from '../../services';
import { getTaskCompletionPhrase, getExtraCoinsPhrase, type MotivationalPhrase } from '../../utils/motivationalPhrases';
import type { Task } from '../../models';
import type { RouletteState } from '../../models/interfaces';
import type { TaskContextType, TaskState } from '../../state/tasks/taskTypes';
import type { useUpdateTaskCategory } from '../reactQuery';
import type { useCompleteRouletteTask } from '../queries/useRoulette';
import type { MvpUiState } from './useMvpUiState';

type TaskWithCompleted = Task & { completed: boolean };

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
  const handleTaskClick = (taskId: string) => {
    const task = getTaskById(taskId);
    if (!task) return;

    // Evitar procesar múltiples clicks si ya hay un modal abierto
    if (ui.showFeedbackModal || ui.pendingTaskId) {
      Logger.warn(' Ya hay una operación en progreso, ignorando click');
      return;
    }

    // Obtener estado de completado actual
    const isCompleted = taskState.todayProgress[taskId]?.completed || false;

    if (isCompleted) {
      // Si ya está completada, descompletarla directamente
      Logger.debug(' Tarea completada, descompletando:', taskId);
      handleUncompleteTask(taskId);
    } else if (TaskActivationService.canCompleteTask(task)) {
      // Si no está completada y está disponible, mostrar modal de feedback
      ui.setPendingTaskId(taskId);
      ui.setShowFeedbackModal(true);
    }
  };

  const handleUncompleteTask = async (taskId: string) => {
    try {
      await uncompleteTaskAction(taskId);

      // 🔊 Sonido de descompletar (opcional - puedes usar un sonido diferente)
      SoundService.playError(); // O crear un nuevo sonido específico
    } catch (error) {
      Logger.error(' Error al descompletar tarea:', error);
      alert('No se pudo descompletar la tarea. Inténtalo de nuevo.');
    }
  };

  const handleFeedbackSelect = async (feedback: 'angry' | 'neutral' | 'happy') => {
    // IMPORTANTE: Capturar el taskId al inicio del callback para evitar condiciones de carrera
    const taskIdToComplete = ui.pendingTaskId;

    if (!taskIdToComplete) {
      Logger.warn('⚠️ No hay taskId pendiente');
      return;
    }

    // Cerrar el modal inmediatamente para evitar múltiples clicks
    ui.setPendingTaskId(null);
    ui.setShowFeedbackModal(false);

    try {
      // Verificar si la tarea ya está completada en el estado actual
      const alreadyCompleted = taskState.todayProgress[taskIdToComplete]?.completed || false;
      if (alreadyCompleted) {
        Logger.warn(' Tarea ya completada, cancelando operación');
        return;
      }

      // Verificar si es un incentivo para usar la frase correcta
      const task = getTaskById(taskIdToComplete);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const taskType = task ? ((task as any).task_type_id || task.taskTypeId) : null;
      const isIncentivo = taskType === 'incentivos';

      // 🎡 Si es la tarea elegida por la ruleta del día y aún no se reclamó,
      // completar vía endpoint de bonus (3× monedas).
      const isRouletteBonus = !!(
        rouletteState &&
        rouletteState.taskId === taskIdToComplete &&
        !rouletteState.completedAt
      );

      if (isRouletteBonus && task) {
        await completeRouletteMutation.mutateAsync({
          taskId: taskIdToComplete,
          taskName: task.name,
          coins: task.coins,
          difficultyFeedback: feedback,
        });
        SoundService.playCoinsEarned();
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
      await completeTaskAction(taskIdToComplete, feedback);

      // 🔊 Sonido apropiado
      if (isIncentivo) {
        SoundService.playCoinsEarned();
      } else {
        SoundService.playTaskComplete();
      }

      // Mostrar celebración con frase personalizada
      const phrase = isIncentivo ? getExtraCoinsPhrase() : getTaskCompletionPhrase();
      ui.setCelebrationPhrase(phrase);
      ui.setShowCelebration(true);

    } catch (error) {
      Logger.error(' Error completing task:', error);

      // Verificar si es un error de "tarea ya completada"
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (errorMessage.includes('already completed') || errorMessage.includes('409')) {
        Logger.warn(' La tarea ya fue completada, actualizando estado...');
        // No mostrar error al usuario, solo registrar el evento
      } else {
        // Mostrar mensaje de error solo para errores reales
        alert('No se pudo completar la tarea. Inténtalo de nuevo.');
      }
    }
  };

  const handleFeedbackCancel = () => {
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
        updateTaskCategoryMutation.mutate({
          taskId: draggedTaskId,
          updates: {
            categoryId: 'rutinas',
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            skill: (task as any).skillId || (task as any).skill || 'general',
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          } as any,
        });
      }
      return;
    }

    // Cross-section: routine → incentivo
    if (isFromRoutine && droppedOnIncentiveZone) {
      Logger.info('🔄 Converting rutina → incentivo:', draggedTaskId);
      const task = getTaskById(draggedTaskId);
      if (task) {
        updateTaskCategoryMutation.mutate({
          taskId: draggedTaskId,
          updates: {
            categoryId: 'incentivos',
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            skill: (task as any).skillId || (task as any).skill || 'general',
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          } as any,
        });
      }
      return;
    }

    // Same-section reorder: incentivo → incentivo
    if (isFromIncentive && !droppedOnRoutineZone) {
      const oldIndex = incentivoTasksWithStatus.findIndex(t => t.id === draggedTaskId);
      const newIndex = incentivoTasksWithStatus.findIndex(t => t.id === overId);
      if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const reordered = arrayMove(incentivoTasksWithStatus as any[], oldIndex, newIndex)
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
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const reordered = arrayMove(rutinaTasks as any[], oldIndex, newIndex)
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
