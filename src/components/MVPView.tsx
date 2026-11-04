import { useRef, useMemo, useState, useEffect } from 'react';
import { Logger } from '../utils/logger';
import { motion } from 'framer-motion';
import { Home } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { DndContext, closestCenter } from '@dnd-kit/core';
import { DifficultyFeedbackModal } from './DifficultyFeedbackModal';
import { Celebration } from './Celebration';
import { RewardAnimation } from './RewardAnimation';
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
import { RewardInfoModal } from './mvp/RewardInfoModal';
import { useRouletteToday, useSpinRoulette, useCompleteRouletteTask } from '../hooks/queries/useRoulette';
import { useTaskContext } from '../state/tasks';
import { useRewardContext } from '../context/useRewardContext';
import { TaskActivationService } from '../services';
import { useUpdateTaskCategory } from '../hooks/reactQuery';
import { useNow } from '../hooks/useNow';
import { useMvpUiState } from '../hooks/mvp/useMvpUiState';
import { usePurchaseFlow } from '../hooks/mvp/usePurchaseFlow';
import { useTaskInteractions } from '../hooks/mvp/useTaskInteractions';
import { useScrollMore } from '../hooks/mvp/useScrollMore';
import { ProfileSwitcherButton } from './profile-switcher';
import { RoutineFlow } from './RoutineFlow';
import { useRoutine, useAdvanceRoutineBlock } from '../hooks/queries/useRoutine';
import type { RoutineBlock } from '../types/routine';
import type { Reward } from '../models';
import type { FC } from 'react';

interface MVPViewProps {
  /** /horario: muestra la rutina lineal; en cualquier otra ruta se mantiene la vista clásica. */
  routineMode?: boolean;
}

/** Inactividad (ms) tras la que la tienda abierta desde otra vista se cierra sola. */
const IDLE_SHOP_CLOSE_MS = 45_000;

export const MVPView: FC<MVPViewProps> = ({ routineMode = false }) => {
  const navigate = useNavigate();
  const location = useLocation();
  // Quien abre la tienda desde otra vista (ej. /timeline) pasa `returnTo`; al
  // cerrar se vuelve ahí en vez de caer en "/" (en un iframe no hay botón atrás).
  const returnTo = (location.state as { returnTo?: string } | null)?.returnTo;
  const homePath = returnTo ?? (routineMode ? '/horario' : '/');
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

  const now = useNow(15_000);
  const routineQuery = useRoutine();
  const advanceRoutineBlock = useAdvanceRoutineBlock();
  const routineSchedule = routineQuery.data?.schedule;
  const routineEnabled = routineMode && !!routineSchedule?.enabled;
  const [routineShopBlockId, setRoutineShopBlockId] = useState<string | null>(null);
  const [routineError, setRoutineError] = useState<string | null>(null);
  const [purchasedRoutineBlockId, setPurchasedRoutineBlockId] = useState<string | null>(null);
  const [routineTaskCompleting, setRoutineTaskCompleting] = useState(false);
  const routineShopWindows = useMemo(() => {
    if (!routineSchedule || !routineQuery.data) return [];
    const localTime = new Intl.DateTimeFormat('en-GB', {
      timeZone: routineSchedule.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(now);
    return routineQuery.data.shopAccess.filter(access => localTime >= access.startTime && localTime < access.endTime);
  }, [routineSchedule, routineQuery.data, now]);
  const routineShopAccess = routineShopWindows.find(access => access.blockId === routineShopBlockId);

  // Local UI state consolidated via reducer (extracted hook keeps the same API)
  const ui = useMvpUiState();
  const {
    showCelebration,
    celebrationPhrase,
    selectedReward,
    redeemError,
    showFeedbackModal,
    showShop,
    showConfirmation,
    pendingReward,
    showReceipt,
    receiptData,
    showShopKid,
    showConfirmationKid,
    pendingRewardKid,
    showToast,
    toastData,
    setSelectedReward,
    setShowCelebration,
    setCelebrationPhrase,
    setShowShop,
    setShowShopKid,
    setShowConfirmationKid,
    setPendingRewardKid,
  } = ui;

  useEffect(() => {
    if (showToast) {
      if (routineShopBlockId) setPurchasedRoutineBlockId(routineShopBlockId);
      navigate(homePath, { replace: true });
    }
  }, [showToast, routineShopBlockId, navigate, homePath]);

  // 🎡 Daily Roulette state
  const [showRouletteModal, setShowRouletteModal] = useState(false);
  const { data: rouletteState } = useRouletteToday();
  const spinRouletteMutation = useSpinRoulette();
  const completeRouletteMutation = useCompleteRouletteTask();

  // Los estados de modales/flujos de compra ya viven en un reducer (`useMvpUiState`,
  // arriba). Aquí quedan solo `showRouletteModal` y el estado de la rutina lineal,
  // independientes entre sí: unificarlos en un enum cambiaría la coexistencia de modales.

  // URL-based modal routing: open modals when navigating to /tienda or /tienda/premios
  useEffect(() => {
    const path = location.pathname;
    if (path === '/tienda' || path.startsWith('/tienda/')) {
      if (routineQuery.isPending || showToast) return;
      // A bookmarked shop URL cannot open a restricted routine window.
      if (routineQuery.isError || (routineEnabled && !routineShopAccess)) {
        if (showShopKid) setShowShopKid(false);
        navigate(homePath, { replace: true });
      } else if (!showShopKid) {
        setShowShopKid(true);
      }
    }
  }, [location.pathname, routineQuery.isPending, routineQuery.isError, routineEnabled, routineShopAccess, navigate, homePath, showShopKid, showToast, setShowShopKid]);

  useEffect(() => {
    if (routineEnabled && routineShopBlockId && !routineShopAccess) {
      setShowShopKid(false);
      setShowConfirmationKid(false);
      setPendingRewardKid(null);
      setRoutineShopBlockId(null);
      navigate(homePath, { replace: true });
    }
  }, [routineEnabled, routineShopBlockId, routineShopAccess, navigate, homePath, setShowShopKid, setShowConfirmationKid, setPendingRewardKid]);

  // Update URL when kid shop modal closes/opens
  const openShopKidWithUrl = () => {
    setShowShopKid(true);
    navigate('/tienda/premios', { replace: true });
  };
  const closeShopKidWithUrl = () => {
    setShowShopKid(false);
    navigate(homePath, { replace: true });
  };

  // Tienda abierta desde otra vista (ej. el iframe de /timeline en la tablet de
  // HA): sin toques durante IDLE_SHOP_CLOSE_MS se cierra sola y vuelve al origen.
  useEffect(() => {
    if (!returnTo || !showShopKid) return;
    let timer = window.setTimeout(closeOnIdle, IDLE_SHOP_CLOSE_MS);
    function closeOnIdle() {
      setShowConfirmationKid(false);
      setPendingRewardKid(null);
      setShowShopKid(false);
      navigate(returnTo!, { replace: true });
    }
    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(closeOnIdle, IDLE_SHOP_CLOSE_MS);
    };
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
    events.forEach(e => window.addEventListener(e, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach(e => window.removeEventListener(e, resetTimer));
    };
  }, [returnTo, showShopKid, navigate, setShowShopKid, setShowConfirmationKid, setPendingRewardKid]);

  const openRoutineShop = (block: RoutineBlock) => {
    if (!routineShopWindows.some(access => access.blockId === block.id)) return;
    setRoutineError(null);
    setRoutineShopBlockId(block.id);
    setShowShopKid(true);
  };
  const finishRoutineShop = async (blockId: string) => {
    if (advanceRoutineBlock.isPending) return;
    setRoutineError(null);
    try {
      await advanceRoutineBlock.mutateAsync(blockId);
      setShowShopKid(false);
      setRoutineShopBlockId(null);
      navigate(homePath, { replace: true });
    } catch {
      setRoutineError('No pudimos guardar este paso. Inténtalo de nuevo.');
    }
  };

  // Estado para long press en Sparkles
  // Timeout ID type is number in browsers
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { setRef: setScrollRef, hasMore: hasMoreBelow } = useScrollMore();

  // Extraer datos del context
  const { loading } = taskState;
  const totalCoins = userStats?.availableCoins ?? 0;

  // Estado de loading removido - ya no necesitamos cargar tareas separadamente
  const loadingIncentivos = loading;

  const tasksWithCompletionStatus = taskState.tasksWithCompleted;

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
    const tasksWithStatus = tasksWithCompletionStatus.filter(
      task => task.taskTypeId === 'incentivos'
    );

    return tasksWithStatus.sort((a, b) => {
      if (incentivosSort === 'manual') {
        return (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
      }
      if (incentivosSort === 'coins-asc') return (a.coins ?? 0) - (b.coins ?? 0);
      // coins-desc (default)
      return (b.coins ?? 0) - (a.coins ?? 0);
    });
  }, [tasksWithCompletionStatus, incentivosSort]);

  // Crear map de disponibilidad para las tareas
  const isAvailableMap = useMemo(() => {
    void(now); // canCompleteTask lee el reloj: recalcular en cada tick
    const map = new Map<string, boolean>();
    rutinaTasks.forEach(task => {
      map.set(task.id, TaskActivationService.canCompleteTask(task));
    });
    // Include incentivo tasks as always available
    incentivoTasksWithStatus.forEach(task => {
      map.set(task.id, true);
    });
    return map;
  }, [rutinaTasks, incentivoTasksWithStatus, now]);

  // Task interactions: click/uncomplete/feedback/reorder/cross-section drag
  const {
    handleTaskClick,
    handleFeedbackSelect,
    handleFeedbackCancel,
    handleTaskReorder,
    crossSectionSensors,
    handleCrossSectionDragEnd,
  } = useTaskInteractions({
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
  });

  // Purchase flows: adult reward modal, classic shop, kid shop
  const {
    redeemReward,
    handleRewardAnimationComplete,
    handleShopRedeemRequest,
    handleConfirmPurchase,
    handleCancelPurchase,
    handleReceiptComplete,
    handleShopKidRedeemRequest,
    handleConfirmPurchaseKid,
    handleCancelPurchaseKid,
    handleToastComplete,
    handleRewardClick,
  } = usePurchaseFlow({ ui, redeemRewardAction });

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

  if (loading || routineQuery.isPending) {
    return (
      <div className="h-screen bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 p-4 flex items-center justify-center">
        <div className="text-center">
          <div className="text-6xl mb-4">⏳</div>
          <div className="text-xl text-gray-600">Cargando rutinas...</div>
        </div>
      </div>
    );
  }

  if (routineQuery.isError) {
    return <div className="flex min-h-screen items-center justify-center bg-purple-50 p-6">
      <div role="alert" className="w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-lg">
        <p aria-hidden="true" className="mb-4 text-5xl">☁️</p>
        <h1 className="text-2xl font-bold text-slate-800">No pudimos cargar tu rutina</h1>
        <p className="mt-3 text-slate-600">Revisa la conexión y vuelve a intentarlo.</p>
        <button type="button" onClick={() => void routineQuery.refetch()} disabled={routineQuery.isFetching} className="mt-6 min-h-12 w-full rounded-xl bg-teal-600 px-5 py-3 font-bold text-white disabled:opacity-50">{routineQuery.isFetching ? 'Cargando…' : 'Volver a intentar'}</button>
        <div className="mt-5 flex justify-center"><ProfileSwitcherButton /></div>
      </div>
    </div>;
  }

  const requestShopReward = (reward: Reward) => {
    if (routineEnabled && (!routineShopAccess || !reward.timeSlotId || !routineShopAccess.categoryIds.includes(reward.timeSlotId))) return;
    handleShopKidRedeemRequest(reward);
  };

  return (
    <div data-section="mvp-root" className="fixed-viewport bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 p-2 sm:p-3 flex flex-col overflow-hidden">
      {routineEnabled && routineSchedule && routineQuery.data ? <>
        <header className="mx-auto mb-3 flex w-full max-w-3xl shrink-0 items-center justify-between gap-4 px-2 py-2 sm:py-3">
          <div className="flex items-center gap-3 rounded-2xl bg-amber-100 px-4 py-3 text-amber-900" aria-label={`${totalCoins} monedas disponibles`}>
            <span aria-hidden="true" className="text-3xl">🪙</span><span className="text-2xl font-extrabold tabular-nums">{totalCoins}</span>
          </div>
          <ProfileSwitcherButton />
        </header>
        <RoutineFlow
          schedule={routineSchedule}
          tasks={taskState.tasks}
          completedTaskIds={routineQuery.data.completedTaskIds}
          completedBlockIds={routineQuery.data.completedBlockIds}
          shopAccess={routineShopWindows}
          onTaskClick={taskId => handleTaskClick(taskId, { routineAuthorized: true })}
          onOpenShop={openRoutineShop}
          onSkipShop={blockId => void finishRoutineShop(blockId)}
          busy={showFeedbackModal || !!ui.pendingTaskId || routineTaskCompleting || showCelebration || advanceRoutineBlock.isPending}
          error={routineError}
          shopHasPurchase={!!purchasedRoutineBlockId && routineShopWindows.some(access => access.blockId === purchasedRoutineBlockId)}
        />
      </> : <>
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

          {/* Avatar / acciones del header */}
          <div data-section="header-actions" className="flex-shrink-0 flex flex-col items-center gap-1">
            {/* Profile switcher — abre el selector de perfiles. Ver Ruta,
                Calendario e Incidentes viven ahora como botones dentro de ese
                selector (ProfileSwitcherOverlay), no en un menú aparte aquí. */}
            <ProfileSwitcherButton />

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
              className="flex items-center justify-center w-11 h-11 rounded-xl bg-white/25 hover:bg-white/40 backdrop-blur-sm border border-white/40 shadow-md flex-shrink-0"
              title="Volver a Home Assistant"
              aria-label="Volver a Home Assistant"
            >
              <Home size={20} className="text-white drop-shadow" />
            </motion.button>
          </div>
        </div>
      </motion.div>

      <DndContext
        sensors={crossSectionSensors}
        collisionDetection={closestCenter}
        onDragEnd={handleCrossSectionDragEnd}
      >
      <div className="relative flex-1 min-h-0">
      <div
        ref={setScrollRef}
        data-section="mvp-content"
        className="h-full overflow-y-auto overflow-x-hidden smooth-scroll flex flex-col gap-2 pb-2"
      >
        {/* Un solo scroll: rutinas arriba, puntos extra debajo. Las columnas de cada
            grid se calculan por ancho disponible, así que sirve igual en tablet
            horizontal y vertical. */}
        <div data-section="task-grid-routine" className="flex flex-col">
          <motion.div
            initial={{ opacity: 0, x: -50 }}
            animate={{ opacity: 1, x: 0 }}
            className="bg-white rounded-2xl p-1.5 sm:p-2 shadow-xl flex flex-col"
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

                /* Después de girar: mostrar la tarea incentivo seleccionada como tarjeta real.
                   Solo construimos la tarjeta si la tarea EXISTE en el set cargado.
                   Antes, si getTaskById() no la encontraba (tareas aún cargando, caché
                   recién limpiada, o tarea borrada) se fabricaba un objeto vacío
                   `{ completed: false }` SIN `name`, que se pasaba a UniversalTaskCard y
                   reventaba en `task.name.toLowerCase()`, tumbando toda la app. Ahora, si
                   no existe, devolvemos null y cae al botón de ruleta de abajo. */
                const rouletteTask = incentivoTasksWithStatus.find(t => t.id === rouletteState.taskId)
                  ?? (() => {
                    const t = rouletteState.taskId ? getTaskById(rouletteState.taskId) : undefined;
                    return t ? { ...t, completed: false } as typeof incentivoTasksWithStatus[0] : null;
                  })();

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
        <div data-section="task-grid-incentive" className="flex flex-col">
          <motion.div
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            className="bg-white rounded-2xl p-1.5 sm:p-2 shadow-xl flex flex-col"
          >
            {/* Sort toggle — small, tucked at top-right of incentivos panel */}
            {incentivoTasksWithStatus.length > 1 && (
              <div className="flex justify-end gap-1 mb-1">
                {([['coins-desc','🔽💰'],['coins-asc','🔼💰'],['manual','✋']] as [typeof incentivosSort, string][]).map(([val, label]) => (
                  <button
                    key={val}
                    onClick={() => updateIncentivosSort(val)}
                    className={`min-w-[44px] min-h-[44px] text-base px-2 rounded-xl font-bold transition-colors ${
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
      {hasMoreBelow && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-14 rounded-b-2xl bg-gradient-to-t from-purple-100 via-purple-50/80 to-transparent flex items-end justify-center pb-1"
        >
          <span className="text-2xl animate-bounce drop-shadow">⬇️</span>
        </div>
      )}
      </div>
      </DndContext>
      </>}

      {/* Modal de información de recompensa */}
      <RewardInfoModal
        selectedReward={selectedReward}
        totalCoins={totalCoins}
        redeeming={redeeming}
        redeemError={redeemError}
        tasksWithCompletionStatus={tasksWithCompletionStatus}
        onClose={() => setSelectedReward(null)}
        onRedeem={redeemReward}
      />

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
        isVisible={ui.showRewardAnimation}
        reward={ui.rewardAnimationData}
        onComplete={handleRewardAnimationComplete}
      />

      {/* Modal de feedback de dificultad */}
      <DifficultyFeedbackModal
        isOpen={showFeedbackModal}
        taskId={ui.pendingTaskId}
        onFeedbackSelect={async feedback => {
          setRoutineTaskCompleting(routineEnabled);
          try { await handleFeedbackSelect(feedback); }
          finally { setRoutineTaskCompleting(false); }
        }}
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
        redeemError={redeemError}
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
        open={showShopKid && (!routineEnabled || !!routineShopAccess)}
        onClose={routineEnabled && routineShopBlockId ? () => void finishRoutineShop(routineShopBlockId) : closeShopKidWithUrl}
        balance={totalCoins}
        rewards={rewards}
        onRedeemRequest={requestShopReward}
        allowedCategoryIds={routineEnabled ? routineShopAccess?.categoryIds ?? [] : undefined}
        closeLabel={routineEnabled ? 'Volver a mi rutina' : undefined}
        closing={advanceRoutineBlock.isPending}
        error={routineError}
      />

      {/* Confirmación KID */}
      <ConfirmationModalKid
        isOpen={showConfirmationKid}
        reward={pendingRewardKid}
        redeemError={redeemError}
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
