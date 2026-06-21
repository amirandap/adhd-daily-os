import { useRef, useMemo, useReducer, useState, useEffect, useCallback } from 'react';
import { Logger } from '../utils/logger';
import { motion, AnimatePresence } from 'framer-motion';
import { MapIcon, Calendar, AlertTriangle, Menu, X, Settings, Home } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates, arrayMove } from '@dnd-kit/sortable';
import { DifficultyFeedbackModal } from './DifficultyFeedbackModal';
import { Celebration } from './Celebration';
import { RewardAnimation } from './RewardAnimation';
import { IconDisplay } from './IconDisplay';
import { DraggableTaskGrid } from './DraggableTaskGrid';
import { UniversalTaskCard } from './UniversalTaskCard';
import { ShopModal } from './ShopModal';
import { ConfirmationSheet } from './ConfirmationSheet';
import { RedemptionReceipt } from './RedemptionReceipt';
import { ShopModalKid } from './ShopModalKid';
import { ConfirmationModalKid } from './ConfirmationModalKid';
import { PurchaseToast } from './PurchaseToast';
import { RewardsHeaderKid } from './RewardsHeaderKid';
import { RouletteModal } from './RouletteModal';
import { useRouletteToday, useSpinRoulette, useCompleteRouletteTask } from '../hooks/queries/useRoulette';
import { getTaskCompletionPhrase, getExtraCoinsPhrase, type MotivationalPhrase } from '../utils/motivationalPhrases';
import { useTaskContext } from '../state/tasks';
import { useRewardContext } from '../context/useRewardContext';
import { SoundService, TaskActivationService } from '../services';
import { useUpdateTaskCategory } from '../hooks/reactQuery';
// Import the necessary types from models
import type { Reward } from '../models/interfaces';
import type { Task } from '../models';
import type { FC } from 'react';

export const MVPView: FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [showNavMenu, setShowNavMenu] = useState(false);
  // Incentivos sort: 'coins-desc' | 'coins-asc' | 'manual', persisted in localStorage
  type IncentivoSort = 'coins-desc' | 'coins-asc' | 'manual';
  const [incentivosSort, setIncentivosSort] = useState<IncentivoSort>(() => {
    return (localStorage.getItem('incentivos_sort') as IncentivoSort) ?? 'coins-desc';
  });
  const updateIncentivosSort = (sort: IncentivoSort) => {
    setIncentivosSort(sort);
    localStorage.setItem('incentivos_sort', sort);
  };
  
  // Contexts - Using new TaskContext structure
  const { 
    state: taskState, 
    completeTask: completeTaskAction, 
    uncompleteTask: uncompleteTaskAction,
    getTaskById,
    reorderTasks,
  } = useTaskContext();
  const {
    rewards,
    userStats,
    redeeming,
    redeemReward: redeemRewardAction
  } = useRewardContext();

  // Mutation for cross-section drag (category change)
  const updateTaskCategoryMutation = useUpdateTaskCategory();

  // Local UI state consolidated via reducer
  type UIState = {
    showCelebration: boolean;
    celebrationPhrase: MotivationalPhrase | null;
    selectedReward: Reward | null;
    redeemError: string | null;
    showFeedbackModal: boolean;
    pendingTaskId: string | null;
    showRewardAnimation: boolean;
    rewardAnimationData: { name: string; emoji: string; cost: number } | null;
    showShop: boolean;
    showConfirmation: boolean;
    pendingReward: Reward | null;
    showReceipt: boolean;
    receiptData: { name: string; emoji: string; cost: number } | null;
    showShopKid: boolean;
    showConfirmationKid: boolean;
    pendingRewardKid: Reward | null;
    showToast: boolean;
    toastData: { name: string; emoji: string } | null;
  };

  type UIAction =
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    | { type: 'SET'; key: keyof UIState; value: any };

  const uiReducer = (state: UIState, action: UIAction): UIState => {
    switch (action.type) {
      case 'SET':
        return { ...state, [action.key]: action.value };
      default:
        return state;
    }
  };

  const [uiState, dispatchUI] = useReducer(uiReducer, {
    showCelebration: false,
    celebrationPhrase: null,
    selectedReward: null,
    redeemError: null,
    showFeedbackModal: false,
    pendingTaskId: null,
    showRewardAnimation: false,
    rewardAnimationData: null,
    showShop: false,
    showConfirmation: false,
    pendingReward: null,
    showReceipt: false,
    receiptData: null,
    showShopKid: false,
    showConfirmationKid: false,
    pendingRewardKid: null,
    showToast: false,
    toastData: null
  });

  const {
    showCelebration,
    celebrationPhrase,
    selectedReward,
    redeemError,
    showFeedbackModal,
    pendingTaskId,
    showRewardAnimation,
    rewardAnimationData,
    showShop,
    showConfirmation,
    pendingReward,
    showReceipt,
    receiptData,
    showShopKid,
    showConfirmationKid,
    pendingRewardKid,
    showToast,
    toastData
  } = uiState;

  // Helper setters keeping previous API
  const setShowCelebration = (v: boolean) => dispatchUI({ type: 'SET', key: 'showCelebration', value: v });
  const setCelebrationPhrase = (v: MotivationalPhrase | null) => dispatchUI({ type: 'SET', key: 'celebrationPhrase', value: v });
  const setSelectedReward = (v: Reward | null) => dispatchUI({ type: 'SET', key: 'selectedReward', value: v });
  const setRedeemError = (v: string | null) => dispatchUI({ type: 'SET', key: 'redeemError', value: v });
  const setShowFeedbackModal = (v: boolean) => dispatchUI({ type: 'SET', key: 'showFeedbackModal', value: v });
  const setPendingTaskId = (v: string | null) => dispatchUI({ type: 'SET', key: 'pendingTaskId', value: v });
  const setShowRewardAnimation = (v: boolean) => dispatchUI({ type: 'SET', key: 'showRewardAnimation', value: v });
  const setRewardAnimationData = (v: { name: string; emoji: string; cost: number } | null) => dispatchUI({ type: 'SET', key: 'rewardAnimationData', value: v });
  const setShowShop = (v: boolean) => dispatchUI({ type: 'SET', key: 'showShop', value: v });
  const setShowConfirmation = (v: boolean) => dispatchUI({ type: 'SET', key: 'showConfirmation', value: v });
  const setPendingReward = (v: Reward | null) => dispatchUI({ type: 'SET', key: 'pendingReward', value: v });
  const setShowReceipt = (v: boolean) => dispatchUI({ type: 'SET', key: 'showReceipt', value: v });
  const setReceiptData = (v: { name: string; emoji: string; cost: number } | null) => dispatchUI({ type: 'SET', key: 'receiptData', value: v });
  const setShowShopKid = (v: boolean) => dispatchUI({ type: 'SET', key: 'showShopKid', value: v });
  const setShowConfirmationKid = (v: boolean) => dispatchUI({ type: 'SET', key: 'showConfirmationKid', value: v });
  const setPendingRewardKid = (v: Reward | null) => dispatchUI({ type: 'SET', key: 'pendingRewardKid', value: v });
  const setShowToast = (v: boolean) => dispatchUI({ type: 'SET', key: 'showToast', value: v });
  const setToastData = (v: { name: string; emoji: string } | null) => dispatchUI({ type: 'SET', key: 'toastData', value: v });

  // 🎡 Daily Roulette state
  const [showRouletteModal, setShowRouletteModal] = useState(false);
  const { data: rouletteState } = useRouletteToday();
  const spinRouletteMutation = useSpinRoulette();
  const completeRouletteMutation = useCompleteRouletteTask();

  // 💡 TODO: Refactorizar estos 20 estados a un solo estado tipo enum
  // Ver: REFACTOR_MODAL_STATES_PLAN.md para el plan detallado

  // URL-based modal routing: open modals when navigating to /tienda or /tienda/premios
  useEffect(() => {
    const path = location.pathname;
    if (path === '/tienda' || path.startsWith('/tienda/')) {
      setShowShopKid(true);
    }
  }, [location.pathname]);

  // Update URL when kid shop modal closes/opens
  const openShopKidWithUrl = () => {
    setShowShopKid(true);
    navigate('/tienda/premios', { replace: true });
  };
  const closeShopKidWithUrl = () => {
    setShowShopKid(false);
    navigate('/', { replace: true });
  };

  // Estado para long press en Sparkles
  // Timeout ID type is number in browsers
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Extraer datos del context
  const { loading } = taskState;
  const totalCoins = userStats?.availableCoins || userStats?.totalCoins || 0;
  
  // OPTIMIZED: Reutilizar tareas del contexto en lugar de hacer request duplicado
  // Filtrar tareas de incentivos directamente desde el contexto
  const incentivoTasks = useMemo(() => {
    return taskState.filteredTasks.filter(task => {
      const taskType = task.taskTypeId;
      return taskType === 'incentivos';
    });
  }, [taskState.filteredTasks]);

  // Estado de loading removido - ya no necesitamos cargar tareas separadamente
  const loadingIncentivos = loading;

  // Precalcular tareas con estado de completado usando useMemo
  // Esto asegura que React re-renderice cuando cambie todayProgress
  const tasksWithCompletionStatus = useMemo(() => {
    return taskState.filteredTasks.map(task => ({
      ...task,
      completed: taskState.todayProgress[task.id]?.completed || false
    }));
  }, [taskState.filteredTasks, taskState.todayProgress]);

  // Filtrar tareas de RUTINAS para el grid principal (excluir incentivos)
  // El filtro de ventana horaria ya fue aplicado en TaskProvider/filteredTasks.
  const rutinaTasks = useMemo(() => {
    const rutinas = tasksWithCompletionStatus.filter(task => {
      const taskType = task.taskTypeId;
      return taskType !== 'incentivos';
    });

    // Ordenar por displayOrder (orden manual) si existe, sino por start_time
    return rutinas.sort((a, b) => {
      // Priorizar displayOrder (orden manual del usuario)
      if (a.displayOrder !== undefined && b.displayOrder !== undefined) {
        return a.displayOrder - b.displayOrder;
      }
      // Fallback: ordenar por hora de inicio
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const timeA = (a as any).start_time || a.startTime || '23:59';
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const timeB = (b as any).start_time || b.startTime || '23:59';
      return timeA.localeCompare(timeB);
    });
  }, [tasksWithCompletionStatus]);

  // Filtrar tareas de INCENTIVOS para la columna derecha (con estado de completado)
  const incentivoTasksWithStatus = useMemo(() => {
    const tasksWithStatus = incentivoTasks.map(task => ({
      ...task,
      completed: taskState.todayProgress[task.id]?.completed || false
    }));
    
    return tasksWithStatus.sort((a, b) => {
      if (incentivosSort === 'manual') {
        return (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
      }
      if (incentivosSort === 'coins-asc') return (a.coins ?? 0) - (b.coins ?? 0);
      // coins-desc (default)
      return (b.coins ?? 0) - (a.coins ?? 0);
    });
  }, [incentivoTasks, taskState.todayProgress, incentivosSort]);

  // Crear map de disponibilidad para las tareas
  const isAvailableMap = useMemo(() => {
    const map = new Map<string, boolean>();
    rutinaTasks.forEach(task => {
      map.set(task.id, TaskActivationService.canCompleteTask(task));
    });
    // Include incentivo tasks as always available
    incentivoTasksWithStatus.forEach(task => {
      map.set(task.id, true);
    });
    return map;
  }, [rutinaTasks, incentivoTasksWithStatus]);

  const handleTaskClick = (taskId: string) => {
    const task = getTaskById(taskId);
    if (!task) return;
    
    // Evitar procesar múltiples clicks si ya hay un modal abierto
    if (showFeedbackModal || pendingTaskId) {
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
      setPendingTaskId(taskId);
      setShowFeedbackModal(true);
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
    const taskIdToComplete = pendingTaskId;
    
    if (!taskIdToComplete) {
      Logger.warn('⚠️ No hay taskId pendiente');
      return;
    }
    
    // Cerrar el modal inmediatamente para evitar múltiples clicks
    setPendingTaskId(null);
    setShowFeedbackModal(false);
    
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
        setCelebrationPhrase(phrase);
        setShowCelebration(true);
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
      setCelebrationPhrase(phrase);
      setShowCelebration(true);
      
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
    setPendingTaskId(null);
    setShowFeedbackModal(false);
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

  const redeemReward = async (reward: Reward) => {
    setRedeemError(null);
    try {
      const updatedStats = await redeemRewardAction(reward.id);

      if (updatedStats) {
        SoundService.playPurchase();
        setRewardAnimationData({
          name: reward.name,
          emoji: reward.emoji || '🎁',
          cost: reward.cost
        });
        setShowRewardAnimation(true);
      }
      // Close modal only after success
      setSelectedReward(null);
    } catch (error) {
      Logger.error('Error redeeming reward:', error);
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('cooldown_active') || msg.includes('5 minutos')) {
        setRedeemError('⏳ Debes esperar 5 minutos antes de volver a canjear este premio.');
        // Auto-close the modal after showing the message
        setTimeout(() => {
          setRedeemError(null);
          setSelectedReward(null);
        }, 3500);
      } else {
        // Other errors: close modal
        setSelectedReward(null);
      }
    }
  };

  const handleRewardAnimationComplete = () => {
    setShowRewardAnimation(false);
    setRewardAnimationData(null);
  };

  // Funciones para la tienda
  const handleShopRedeemRequest = (reward: Reward) => {
    // Establecer directamente la recompensa en estado
    setPendingReward(reward);
    setShowConfirmation(true);
  };

  const handleConfirmPurchase = async () => {
    if (!pendingReward) return;

    try {
      // Llamada al contexto para redimir la recompensa
      const updatedStats = await redeemRewardAction(pendingReward.id);
      
      if (updatedStats) {
        // Cerrar confirmación y tienda
        setShowConfirmation(false);
        setShowShop(false);
        
        // Mostrar recibo
        setReceiptData({
          name: pendingReward.name,
          emoji: pendingReward.emoji || '🎁', // Con fallback
          cost: pendingReward.cost,
        });
        setShowReceipt(true);
        
        // Limpiar recompensa pendiente
        setPendingReward(null);
        
        // 🔊 Sonido de compra exitosa
        SoundService.playPurchase();
      }
    } catch (error) {
      Logger.error('Error redeeming reward:', error);
      setShowConfirmation(false);
      setPendingReward(null);
    }
  };

  const handleCancelPurchase = () => {
    setShowConfirmation(false);
    setPendingReward(null);
  };

  const handleReceiptComplete = () => {
    setShowReceipt(false);
    setReceiptData(null);
  };

  // Funciones para la tienda KID (versión game-style)
  const handleShopKidRedeemRequest = (reward: Reward) => {
    // Establecer directamente la recompensa en estado
    setPendingRewardKid(reward);
    setShowConfirmationKid(true);
  };

  const handleConfirmPurchaseKid = async () => {
    if (!pendingRewardKid) return;

    try {
      // Llamada al contexto para redimir la recompensa
      const updatedStats = await redeemRewardAction(pendingRewardKid.id);
      
      if (updatedStats) {
        // Cerrar confirmación y tienda
        setShowConfirmationKid(false);
        setShowShopKid(false);
        
        // Mostrar toast de éxito con confetti
        setToastData({
          name: pendingRewardKid.name,
          emoji: pendingRewardKid.emoji || '🎁', // Con fallback
        });
        setShowToast(true);
        
        // Limpiar recompensa pendiente
        setPendingRewardKid(null);
        
        // 🔊 Sonido de compra exitosa
        SoundService.playPurchase();
      }
    } catch (error) {
      Logger.error('Error redeeming reward:', error);
      setShowConfirmationKid(false);
      setPendingRewardKid(null);
    }
  };

  const handleCancelPurchaseKid = () => {
    setShowConfirmationKid(false);
    setPendingRewardKid(null);
  };

  const handleToastComplete = () => {
    setShowToast(false);
    setToastData(null);
  };

  // Funciones para long press en Sparkles (acceso secreto a Timeline Papa)
  const handleSparklesLongPressStart = () => {
    longPressTimerRef.current = setTimeout(() => {
      // Navegar al timeline después de 1.5 segundos
      window.location.href = '/papa';
    }, 1500);
  };

  const handleSparklesLongPressEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const showRewardInfo = (reward: Reward) => {
    // Establecer directamente la recompensa en estado
    setSelectedReward(reward);
  };

  const handleRewardClick = (reward: Reward) => {
    showRewardInfo(reward);
  };

  if (loading) {
    return (
      <div className="h-screen bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 p-4 flex items-center justify-center">
        <div className="text-center">
          <div className="text-6xl mb-4">⏳</div>
          <div className="text-xl text-gray-600">Cargando rutinas...</div>
        </div>
      </div>
    );
  }

  return (
    <div data-section="mvp-root" className="fixed-viewport bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 p-2 sm:p-3 flex flex-col overflow-hidden">
      {/* Header optimizado en una sola fila */}
      <motion.div
        data-section="mvp-header"
        initial={{ opacity: 0, y: -30 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-gradient-to-r from-yellow-400 to-amber-500 rounded-2xl p-2 sm:p-3 text-white shadow-xl mb-2 flex-shrink-0"
      >
        <div className="flex items-center justify-between gap-2 sm:gap-4">
          {/* Balance stacked vertically: coin emoji + amount — 50% bigger */}
          <div data-section="header-identity" className="flex-shrink-0 flex flex-col items-center gap-1">
            <motion.div 
              className="flex flex-col items-center justify-center gap-0 cursor-pointer select-none w-14 sm:w-18"
              onTapStart={handleSparklesLongPressStart}
              onTap={handleSparklesLongPressEnd}
              onTapCancel={handleSparklesLongPressEnd}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
            >
              <div className="text-2xl sm:text-3xl leading-none">🪙</div>
              <div className="text-xl sm:text-3xl font-black leading-tight tabular-nums">{totalCoins}</div>
            </motion.div>
          </div>

          {/* Recompensas versión Kid - carrusel adaptable al viewport */}
          <div data-section="header-rewards-carousel" className="flex-1 min-w-0">
            <RewardsHeaderKid
              rewards={rewards.filter(reward => reward.cost > 0)}
              totalCoins={totalCoins}
              onRewardClick={handleRewardClick}
              onShopClick={openShopKidWithUrl}
            />
          </div>

          {/* Avatar merged with menu button — taps to open nav */}
          <div data-section="header-actions" className="flex-shrink-0 flex flex-col items-center gap-1">
            {/* Merged Avatar + Hamburger */}
            <div className="relative">
              <motion.button
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => setShowNavMenu(!showNavMenu)}
                className="relative w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-gradient-to-br from-purple-400 to-pink-400 border-2 border-white shadow-lg flex items-center justify-center overflow-visible flex-shrink-0"
                title="Perfil y menú"
                aria-label="Abrir menú de navegación"
              >
                <AnimatePresence mode="wait" initial={false}>
                  {showNavMenu
                    ? <motion.span key="close" initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.15 }}>
                        <X size={20} className="text-white drop-shadow" />
                      </motion.span>
                    : <motion.span key="open" initial={{ rotate: 90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: -90, opacity: 0 }} transition={{ duration: 0.15 }}>
                        <span className="text-lg sm:text-xl">👤</span>
                      </motion.span>
                  }
                </AnimatePresence>
                {/* Small menu badge indicator */}
                {!showNavMenu && (
                  <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-white rounded-full flex items-center justify-center shadow">
                    <Menu size={10} className="text-gray-600" />
                  </div>
                )}
              </motion.button>

              {/* Backdrop para cerrar el menú */}
              {showNavMenu && (
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowNavMenu(false)}
                />
              )}

              {/* Dropdown Menu */}
              <AnimatePresence>
                {showNavMenu && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9, y: -8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.9, y: -8 }}
                    transition={{ type: 'spring', damping: 20, stiffness: 300 }}
                    className="absolute right-0 top-full mt-2 bg-white rounded-2xl shadow-2xl p-2 flex flex-col gap-1 z-50 min-w-[180px]"
                    style={{ fontFamily: 'Comic Sans MS, Poppins, cursive' }}
                  >
                    <motion.button
                      whileHover={{ scale: 1.03, x: 2 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => { navigate('/timeline'); setShowNavMenu(false); }}
                      className="flex items-center gap-3 px-4 py-3 rounded-xl bg-purple-50 hover:bg-purple-100 transition-colors w-full text-left"
                    >
                      <MapIcon size={20} className="text-purple-600 flex-shrink-0" />
                      <span className="text-sm font-bold text-purple-700">Ver Ruta 🗺️</span>
                    </motion.button>

                    <motion.button
                      whileHover={{ scale: 1.03, x: 2 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => { navigate('/calendario'); setShowNavMenu(false); }}
                      className="flex items-center gap-3 px-4 py-3 rounded-xl bg-blue-50 hover:bg-blue-100 transition-colors w-full text-left"
                    >
                      <Calendar size={20} className="text-blue-500 flex-shrink-0" />
                      <span className="text-sm font-bold text-blue-600">Calendario 📅</span>
                    </motion.button>

                    <motion.button
                      whileHover={{ scale: 1.03, x: 2 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => { navigate('/incidentes'); setShowNavMenu(false); }}
                      className="flex items-center gap-3 px-4 py-3 rounded-xl bg-red-50 hover:bg-red-100 transition-colors w-full text-left"
                    >
                      <AlertTriangle size={20} className="text-red-500 flex-shrink-0" />
                      <span className="text-sm font-bold text-red-600">Incidentes ⚠️</span>
                    </motion.button>

                    <motion.button
                      whileHover={{ scale: 1.03, x: 2 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => { navigate('/supermercado'); setShowNavMenu(false); }}
                      className="flex items-center gap-3 px-4 py-3 rounded-xl bg-green-50 hover:bg-green-100 transition-colors w-full text-left"
                    >
                      <span className="text-xl flex-shrink-0">🛒</span>
                      <span className="text-sm font-bold text-green-600">Supermercado</span>
                    </motion.button>

                    <div data-section="menu-divider" className="h-px bg-gray-100 mx-2 my-1" />

                    <motion.button
                      whileHover={{ scale: 1.03, x: 2 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => { navigate('/admin'); setShowNavMenu(false); }}
                      className="flex items-center gap-3 px-4 py-3 rounded-xl bg-gray-50 hover:bg-gray-100 transition-colors w-full text-left"
                    >
                      <Settings size={20} className="text-gray-500 flex-shrink-0" />
                      <span className="text-sm font-bold text-gray-600">Administrar</span>
                    </motion.button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Home Assistant back button — below avatar */}
            <motion.button
              onClick={() => {
                // Architecture: Fully Kiosk → Home Assistant → <iframe> (this app)
                //
                // 1. If running inside an iframe (HA panel), navigate the top-level window
                //    back to HA root. Iframes are explicitly allowed to navigate the top
                //    browsing context even cross-origin (HTML spec §7.1.6).
                //    The relative '/' resolves against HA's origin, returning to HA home.
                if (window.top && window.top !== window) {
                  window.top.location.href = '/';
                  return;
                }
                // 2. Fully Kiosk Browser API (tablet kiosk mode — app opened directly)
                if (typeof window !== 'undefined' && window.fully) {
                  if (typeof window.fully.goBack === 'function') {
                    window.fully.goBack();
                  } else {
                    window.fully.loadStartUrl();
                  }
                  return;
                }
                // 3. Standard browser history fallback
                window.history.back();
              }}
              whileHover={{ scale: 1.15 }}
              whileTap={{ scale: 0.9 }}
              className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/25 hover:bg-white/40 backdrop-blur-sm border border-white/40 shadow-md flex-shrink-0"
              title="Volver a Home Assistant"
              aria-label="Volver a Home Assistant"
            >
              <Home size={16} className="text-white drop-shadow" />
            </motion.button>
          </div>
        </div>
      </motion.div>

      <DndContext
        sensors={crossSectionSensors}
        collisionDetection={closestCenter}
        onDragEnd={handleCrossSectionDragEnd}
      >
      <div data-section="mvp-content" className="grid grid-cols-1 md:grid-cols-5 gap-2 flex-1 min-h-0">
        {/* Tareas Diarias - 3/5 del ancho en tablet landscape+, full width en mobile/portrait */}
        <div data-section="task-grid-routine" className="md:col-span-3 flex flex-col min-h-0">
          <motion.div
            initial={{ opacity: 0, x: -50 }}
            animate={{ opacity: 1, x: 0 }}
            className="bg-white rounded-2xl p-1.5 sm:p-2 shadow-xl flex-1 flex flex-col min-h-0"
          >
            {/* Draggable Task Grid */}
            <DraggableTaskGrid
              tasks={rutinaTasks}
              onTaskClick={handleTaskClick}
              onTaskReorder={handleTaskReorder}
              isAvailableMap={isAvailableMap}
              variant="routine"
              droppableId="routine"
              externalDnd
              prefixElement={(() => {
                /* 🎡 Ruleta del Día — antes de girar: tarjeta de invitación */
                if (!rouletteState) {
                  return (
                    <motion.button
                      type="button"
                      onClick={() => setShowRouletteModal(true)}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      className="rounded-2xl shadow-lg border-4 border-yellow-400 bg-gradient-to-br from-yellow-50 to-orange-50 hover:shadow-xl transition-all duration-200 p-1.5 cursor-pointer animate-pulse"
                      style={{ fontFamily: '"Comic Sans MS", "Fredoka", sans-serif' }}
                    >
                      <div className="grid gap-0.5" style={{ gridTemplateColumns: '1fr 1fr', gridTemplateRows: 'auto auto' }}>
                        <div className="flex items-center justify-center" style={{ fontSize: '36px' }}>🎡</div>
                        <div className="flex items-center justify-center">
                          <span className="text-xs font-extrabold bg-gradient-to-r from-yellow-400 to-orange-500 text-white px-2 py-0.5 rounded-full shadow">3× 🪙</span>
                        </div>
                        <div className="col-span-2 text-center font-extrabold text-orange-700" style={{ fontSize: 'clamp(0.5rem, 1.2vw, 0.7rem)' }}>
                          ¡Ruleta del Día!
                        </div>
                      </div>
                    </motion.button>
                  );
                }

                /* Después de girar: mostrar la tarea incentivo seleccionada como tarjeta real */
                const rouletteTask = incentivoTasksWithStatus.find(t => t.id === rouletteState.taskId)
                  ?? (rouletteState.taskId ? { ...(getTaskById(rouletteState.taskId) ?? {}), completed: false } as typeof incentivoTasksWithStatus[0] : null);

                if (rouletteTask) {
                  return (
                    <div style={{ height: '100%', minHeight: 'clamp(90px, 12vw, 110px)' }}>
                      <UniversalTaskCard
                        task={rouletteTask}
                        isAvailable={!rouletteState.completedAt}
                        isOverdue={false}
                        onClick={() => !rouletteState.completedAt && handleTaskClick(rouletteTask.id)}
                        index={0}
                        variant="routine"
                        rouletteMultiplier={rouletteState.completedAt ? undefined : (rouletteState.multiplier ?? 3)}
                        rouletteCompleted={!!rouletteState.completedAt}
                      />
                    </div>
                  );
                }

                /* Fallback: tarea no encontrada — mostrar botón de ruleta igualmente */
                return (
                  <motion.button
                    type="button"
                    onClick={() => setShowRouletteModal(true)}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    className="rounded-2xl shadow-lg border-4 border-yellow-400 bg-gradient-to-br from-yellow-50 to-orange-50 hover:shadow-xl transition-all duration-200 p-1.5 cursor-pointer"
                    style={{ fontFamily: '"Comic Sans MS", "Fredoka", sans-serif' }}
                  >
                    <div className="grid gap-0.5" style={{ gridTemplateColumns: '1fr 1fr', gridTemplateRows: 'auto auto' }}>
                      <div className="flex items-center justify-center" style={{ fontSize: '36px' }}>🎡</div>
                      <div className="flex items-center justify-center">
                        <span className="text-xs font-extrabold bg-gradient-to-r from-yellow-400 to-orange-500 text-white px-2 py-0.5 rounded-full shadow">3× 🪙</span>
                      </div>
                      <div className="col-span-2 text-center font-extrabold text-orange-700" style={{ fontSize: 'clamp(0.5rem, 1.2vw, 0.7rem)' }}>
                        ¡Ruleta del Día!
                      </div>
                    </div>
                  </motion.button>
                );
              })()}
            />
          </motion.div>
        </div>

        {/* Puntos Extra / Tareas Incentivo - 2/5 del ancho en desktop, debajo en mobile */}
        <div data-section="task-grid-incentive" className="md:col-span-2 flex flex-col min-h-0">
          <motion.div
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            className="bg-white rounded-2xl p-1.5 sm:p-2 shadow-xl flex-1 flex flex-col min-h-0"
          >
            {/* Sort toggle — small, tucked at top-right of incentivos panel */}
            {incentivoTasksWithStatus.length > 1 && (
              <div className="flex justify-end gap-0.5 mb-1">
                {([['coins-desc','🔽💰'],['coins-asc','🔼💰'],['manual','✋']] as [typeof incentivosSort, string][]).map(([val, label]) => (
                  <button
                    key={val}
                    onClick={() => updateIncentivosSort(val)}
                    className={`text-[9px] px-1.5 py-0.5 rounded font-bold transition-colors ${
                      incentivosSort === val
                        ? 'bg-purple-500 text-white'
                        : 'bg-gray-100 text-gray-400 hover:bg-gray-200'
                    }`}
                    title={val === 'coins-desc' ? 'Mayor a menor' : val === 'coins-asc' ? 'Menor a mayor' : 'Manual'}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {loadingIncentivos ? (
              <div className="flex items-center justify-center h-20 text-sm text-gray-400">
                Cargando...
              </div>
            ) : incentivoTasksWithStatus.length === 0 ? (
              <div className="flex items-center justify-center h-20 text-xs text-gray-400 text-center px-2">
                ¡Pídele a papá que agregue misiones! ✨
              </div>
            ) : (
              <DraggableTaskGrid
                tasks={incentivoTasksWithStatus}
                onTaskClick={handleTaskClick}
                onTaskReorder={handleTaskReorder}
                isAvailableMap={isAvailableMap}
                variant="incentive"
                droppableId="incentive"
                externalDnd
                rouletteTaskId={rouletteState?.taskId ?? null}
                rouletteMultiplier={rouletteState?.multiplier ?? 3}
                rouletteCompleted={!!rouletteState?.completedAt}
              />
            )}
          </motion.div>
        </div>
      </div>
      </DndContext>

      {/* Modal de información de recompensa */}
      <AnimatePresence>
        {selectedReward && (() => {
          const canAffordSelected = totalCoins >= selectedReward.cost;
          const coinsNeeded = selectedReward.cost - totalCoins;
          const isRedeeming = !!redeeming[selectedReward.id];
          // Top 4 incomplete tasks sorted by coins desc — to suggest when can't afford
          const suggestedTasks = tasksWithCompletionStatus
            .filter(t => !t.completed && (t.coins || 0) > 0)
            .sort((a, b) => (b.coins || 0) - (a.coins || 0))
            .slice(0, 4);

          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4"
              onClick={() => !isRedeeming && setSelectedReward(null)}
            >
              <motion.div
                initial={{ scale: 0.8, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.8, opacity: 0, y: 20 }}
                className="bg-white rounded-3xl max-w-sm w-full shadow-2xl overflow-hidden max-h-[90vh] flex flex-col relative"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Loading overlay — shown while the redeem request is in flight */}
                <AnimatePresence>
                  {isRedeeming && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="absolute inset-0 bg-white/95 rounded-3xl z-10 flex flex-col items-center justify-center gap-3"
                    >
                      <motion.div
                        animate={{ scale: [1, 1.2, 1], rotate: [0, 10, -10, 0] }}
                        transition={{ repeat: Infinity, duration: 1.2 }}
                        className="text-6xl"
                      >
                        {selectedReward.emoji}
                      </motion.div>
                      <p className="text-xl font-black text-green-600">Canjeando…</p>
                      <div className="flex gap-1.5">
                        {[0, 1, 2].map(i => (
                          <motion.div
                            key={i}
                            animate={{ y: [0, -8, 0] }}
                            transition={{ repeat: Infinity, duration: 0.6, delay: i * 0.15 }}
                            className="w-2.5 h-2.5 bg-green-400 rounded-full"
                          />
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Cooldown / error overlay */}
                <AnimatePresence>
                  {redeemError && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      className="absolute inset-0 bg-amber-50/97 rounded-3xl z-10 flex flex-col items-center justify-center gap-4 px-6 text-center"
                    >
                      <div className="text-6xl">⏳</div>
                      <p className="text-xl font-black text-amber-700">¡Espera un poco!</p>
                      <p className="text-sm font-semibold text-amber-600">{redeemError}</p>
                      <div className="flex gap-1.5 mt-2">
                        {[0, 1, 2].map(i => (
                          <motion.div
                            key={i}
                            animate={{ opacity: [1, 0.3, 1] }}
                            transition={{ repeat: Infinity, duration: 1, delay: i * 0.3 }}
                            className="w-2 h-2 bg-amber-400 rounded-full"
                          />
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
                {/* Header con gradiente */}
                <div className={`px-6 pt-6 pb-4 text-center ${canAffordSelected ? 'bg-gradient-to-b from-green-50 to-white' : 'bg-gradient-to-b from-amber-50 to-white'}`}>
                  <motion.div
                    animate={canAffordSelected ? { scale: [1, 1.1, 1] } : { rotate: [0, -5, 5, 0] }}
                    transition={{ repeat: Infinity, duration: 2 }}
                    className="text-6xl mb-3 flex justify-center"
                  >
                    <IconDisplay icon={selectedReward.emoji} size={80} />
                  </motion.div>
                  <h3 className="text-xl font-black text-gray-800 mb-1">
                    {selectedReward.name}
                  </h3>
                  <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-base font-black ${canAffordSelected ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                    🪙 {selectedReward.cost} fichas
                  </div>
                  {!canAffordSelected && (
                    <motion.div
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mt-2 text-sm font-bold text-red-500"
                    >
                      ¡Te faltan {coinsNeeded} 🪙!
                    </motion.div>
                  )}
                </div>

                {/* Tareas sugeridas — solo cuando no puede pagar */}
                {!canAffordSelected && suggestedTasks.length > 0 && (
                  <div className="px-4 pb-3 overflow-y-auto flex-1">
                    <p className="text-xs font-black text-gray-500 uppercase tracking-wide mb-2 text-center">
                      ¡Completa estas para ganarla! 🚀
                    </p>
                    <div className="flex flex-col gap-2">
                      {suggestedTasks.map(task => (
                        <motion.div
                          key={task.id}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          className="flex items-center gap-3 bg-gradient-to-r from-purple-50 to-blue-50 rounded-2xl px-3 py-2 border-2 border-purple-100"
                        >
                          <span className="text-2xl flex-shrink-0">
                            <IconDisplay icon={task.emoji} size={32} entityType="task" />
                          </span>
                          <span className="flex-1 text-sm font-bold text-gray-700 leading-tight">
                            {task.name}
                          </span>
                          <div className="flex items-center gap-0.5 bg-yellow-300 rounded-xl px-2 py-0.5 flex-shrink-0">
                            <span className="text-xs">🪙</span>
                            <span className="text-xs font-black text-yellow-900">{task.coins}</span>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Botones */}
                <div className="flex gap-3 px-6 py-4 border-t border-gray-100">
                  <button
                    disabled={isRedeeming}
                    onClick={() => !isRedeeming && setSelectedReward(null)}
                    className={`flex-1 px-4 py-2.5 rounded-xl font-bold transition-colors ${isRedeeming ? 'bg-gray-50 text-gray-300 cursor-not-allowed' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                  >
                    Cerrar
                  </button>
                  {canAffordSelected && (
                    <motion.button
                      whileHover={isRedeeming ? undefined : { scale: 1.05 }}
                      whileTap={isRedeeming ? undefined : { scale: 0.95 }}
                      disabled={isRedeeming}
                      onClick={() => {
                        if (isRedeeming) return;
                        redeemReward(selectedReward);
                      }}
                      className={`flex-1 px-4 py-2.5 rounded-xl font-bold transition-colors shadow-lg ${
                        isRedeeming
                          ? 'bg-green-300 text-white cursor-not-allowed'
                          : 'bg-green-500 text-white hover:bg-green-600'
                      }`}
                    >
                      🛒 ¡Canjear!
                    </motion.button>
                  )}
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* Celebración mejorada */}
      <Celebration 
        isVisible={showCelebration}
        onComplete={() => {
          setShowCelebration(false);
          setCelebrationPhrase(null);
        }}
        customPhrase={celebrationPhrase || undefined}
      />

      {/* Animación de recompensa canjeada */}
      <RewardAnimation 
        isVisible={showRewardAnimation}
        reward={rewardAnimationData}
        onComplete={handleRewardAnimationComplete}
      />

      {/* Modal de feedback de dificultad */}
      <DifficultyFeedbackModal
        isOpen={showFeedbackModal}
        onFeedbackSelect={handleFeedbackSelect}
        onCancel={handleFeedbackCancel}
      />

      {/* Nueva tienda */}
      <ShopModal
        open={showShop}
        onClose={() => setShowShop(false)}
        balance={totalCoins}
        rewards={rewards}
        onRedeemRequest={handleShopRedeemRequest}
      />

      {/* Confirmación de compra */}
      <ConfirmationSheet
        isOpen={showConfirmation}
        reward={pendingReward}
        onConfirm={handleConfirmPurchase}
        onCancel={handleCancelPurchase}
      />

      {/* Recibo de compra */}
      <RedemptionReceipt
        isVisible={showReceipt}
        reward={receiptData}
        onComplete={handleReceiptComplete}
      />

      {/* Tienda KID (versión game-style) */}
      <ShopModalKid
        open={showShopKid}
        onClose={closeShopKidWithUrl}
        balance={totalCoins}
        rewards={rewards}
        onRedeemRequest={handleShopKidRedeemRequest}
      />

      {/* Confirmación KID */}
      <ConfirmationModalKid
        isOpen={showConfirmationKid}
        reward={pendingRewardKid}
        onConfirm={handleConfirmPurchaseKid}
        onCancel={handleCancelPurchaseKid}
      />

      {/* Toast de compra exitosa con confetti */}
      <PurchaseToast
        isVisible={showToast}
        reward={toastData}
        onComplete={handleToastComplete}
      />

      {/* 🎡 Modal de la Ruleta del Día */}
      {showRouletteModal && (
        <RouletteModal
          tasks={incentivoTasksWithStatus}
          initialWinner={
            rouletteState?.taskId
              ? (incentivoTasksWithStatus.find(t => t.id === rouletteState.taskId) ?? null)
              : null
          }
          onSpin={async () => {
            try {
              const result = await spinRouletteMutation.mutateAsync();
              const chosen = incentivoTasksWithStatus.find(t => t.id === result.taskId);
              return chosen ?? null;
            } catch (err) {
              Logger.error('Error spinning roulette:', err);
              return null;
            }
          }}
          onClose={() => setShowRouletteModal(false)}
        />
      )}
    </div>
  );
};

export default MVPView;