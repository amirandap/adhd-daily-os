import { useRef, useMemo, useState, useEffect } from 'react';
import { Logger } from '../utils/logger';
import { motion, AnimatePresence } from 'framer-motion';
import { MapIcon, Calendar, AlertTriangle, Menu, X, Settings, Home } from 'lucide-react';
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
import { useMvpUiState } from '../hooks/mvp/useMvpUiState';
import { usePurchaseFlow } from '../hooks/mvp/usePurchaseFlow';
import { useTaskInteractions } from '../hooks/mvp/useTaskInteractions';
import { ProfileSwitcherButton } from './profile-switcher';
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
  } = ui;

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
            {/* Profile switcher — only visible to a signed-in parent */}
            <ProfileSwitcherButton />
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
