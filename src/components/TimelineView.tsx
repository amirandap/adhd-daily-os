import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { motion, MotionConfig } from 'framer-motion';
import { useSearchParams } from 'react-router-dom';
import { DifficultyFeedbackModal } from './DifficultyFeedbackModal';
import { Celebration } from './Celebration';
import { IconDisplay } from './IconDisplay';
import { ConsistencyStrip } from './ConsistencyStrip';
import { useTaskConsistency } from '../hooks/queries/useConsistency';
import { useTimelineRescroll, DEFAULT_TIMELINE_RESCROLL_SECONDS } from '../hooks/queries/useTimelineRescroll';
import { PurchaseToast } from './PurchaseToast';
import { getTaskCompletionPhrase, type MotivationalPhrase } from '../utils/motivationalPhrases';
import { useTaskContext } from '../state/tasks';
import { useNow } from '../hooks/useNow';
import { useRewardContext } from '../context/useRewardContext';
import { SoundService, TaskActivationService } from '../services';
import type { Task } from '../models/interfaces';
import type { FC } from 'react';
import './TimelineView.css';
import { Logger } from '../utils/logger';
import { fixMojibake } from '../utils/textEncoding';
import { ShopGapCard } from './mvp/ShopGapCard';
import { computeGapsBefore } from '../utils/timelineGaps';
import { formatTime12h } from '../utils/timeHelpers';

// Ancho del carril (max-w-md) y centro del círculo w-40: el conector une el
// centro del círculo de una tarea con el de la siguiente en zigzag.
const LANE_WIDTH = 448;
const CIRCLE_CENTER = 80;
const CONNECTOR_HEIGHT = 72;
// Margen sobre la tarea objetivo al hacer auto-scroll
const SCROLL_TOP_MARGIN = 16;

const PathConnector: FC<{ fromLeft: boolean; done: boolean }> = ({ fromLeft, done }) => {
  const [x1, x2] = fromLeft
    ? [CIRCLE_CENTER, LANE_WIDTH - CIRCLE_CENTER]
    : [LANE_WIDTH - CIRCLE_CENTER, CIRCLE_CENTER];
  const h = CONNECTOR_HEIGHT;
  return (
    <svg
      viewBox={`0 0 ${LANE_WIDTH} ${h}`}
      preserveAspectRatio="none"
      className="mx-auto block w-full max-w-md"
      style={{ height: h }}
      aria-hidden="true"
    >
      <path
        d={`M ${x1} 0 C ${x1} ${h * 0.55}, ${x2} ${h * 0.45}, ${x2} ${h}`}
        fill="none"
        className={done ? 'tl-connector tl-connector-done' : 'tl-connector'}
        stroke={done ? '#a78bfa' : '#d1d5db'}
        strokeWidth="4"
        strokeDasharray="10 10"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
};

/** "06:00:00" → "06:00" */
const hhmm = formatTime12h;

const formatWindow = (task: Task) =>
  task.startTime && task.endTime
    ? `${hhmm(task.startTime)} – ${hhmm(task.endTime)}`
    : task.startTime
      ? `Desde las ${hhmm(task.startTime)}`
      : `Hasta las ${hhmm(task.endTime)}`;

// Entrada corta y sin rebote: aparece, no "salta".
const ENTER_EASE = [0.23, 1, 0.32, 1] as const;

// Componente de tarjeta de tarea en timeline
interface TimelineTaskCardProps {
  task: Task;
  isAvailable: boolean;
  isCompleted: boolean;
  isNextTask?: boolean;
  onClick: () => void;
  position: 'left' | 'right';
  index: number;
}

const CATEGORY_COLORS = {
  higiene: { bg: 'from-purple-200 to-purple-100', shadow: 'shadow-purple-200', emoji: '🦷' },
  orden: { bg: 'from-blue-200 to-blue-100', shadow: 'shadow-blue-200', emoji: '🧹' },
  responsabilidad: { bg: 'from-green-200 to-green-100', shadow: 'shadow-green-200', emoji: '🐕' },
  creatividad: { bg: 'from-yellow-200 to-yellow-100', shadow: 'shadow-yellow-200', emoji: '🎨' },
  ejercicio: { bg: 'from-pink-200 to-pink-100', shadow: 'shadow-pink-200', emoji: '🏃' },
};

const TimelineTaskCard: FC<TimelineTaskCardProps> = ({
  task,
  isAvailable,
  isCompleted,
  isNextTask = false,
  onClick,
  position,
  index,
}) => {
  const colors = CATEGORY_COLORS[task.skillId as keyof typeof CATEGORY_COLORS] || {
    bg: 'from-gray-200 to-gray-100',
    shadow: 'shadow-gray-200',
    emoji: '😊',
  };

  const isLocked = !isAvailable && !isCompleted;
  const isInteractive = isAvailable && !isCompleted;
  const statusLabel = isCompleted
    ? 'Completada'
    : isLocked
      ? 'Bloqueada'
      : isNextTask
        ? 'Próxima actividad'
        : 'Disponible';
  const name = fixMojibake(task.name);
  const hasWindow = !!(task.startTime || task.endTime);
  const coins = task.coins || 0;

  // Constancia de los últimos 7 días: la misma tira que ve papá, y el extra que paga hoy ese ritmo.
  const { data: consistencyEntries } = useTaskConsistency();
  const consistency = consistencyEntries?.find(entry => entry.taskId === task.id);
  const extraCoins = isCompleted ? 0 : (consistency?.bonusCoins ?? 0);
  const scheduledDays = consistency?.days.filter(day => day.scheduled).length ?? 0;
  const doneDays = consistency?.days.filter(day => day.scheduled && day.completed).length ?? 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 6) * 0.04, duration: 0.3, ease: ENTER_EASE }}
      data-tl-card
      className={`mx-auto flex w-full max-w-md items-center gap-4 ${
        position === 'right' ? 'flex-row-reverse' : 'flex-row'
      }`}
    >
      {/* Personaje: botón táctil de 128px (el centro coincide con el conector) */}
      <motion.button
        type="button"
        disabled={!isInteractive}
        whileTap={isInteractive ? { scale: 0.96 } : undefined}
        transition={{ duration: 0.15, ease: ENTER_EASE }}
        onClick={isInteractive ? onClick : undefined}
        aria-label={`${name}. ${statusLabel}`}
        className={`
          relative h-32 w-32 flex-shrink-0 rounded-full border-4 border-white
          flex items-center justify-center shadow-xl no-select timeline-interactive tl-circle
          ${isCompleted ? 'tl-circle-done' : ''}
          bg-gradient-to-br ${isCompleted ? 'from-gray-200 to-gray-300' : colors.bg}
          ${isNextTask && !isCompleted ? 'ring-4 ring-amber-300 task-available-pulse' : ''}
          ${isInteractive ? 'cursor-pointer' : 'cursor-default'}
          ${isLocked && !isNextTask ? 'grayscale opacity-70' : ''}
        `}
      >
        <IconDisplay icon={task.emoji || colors.emoji} size={64} />
        {isCompleted && (
          <span className="absolute -right-1 -top-1 flex h-10 w-10 items-center justify-center rounded-full border-4 border-white bg-green-500 text-xl font-black text-white shadow-lg">
            ✓
          </span>
        )}
      </motion.button>

      {/* Etiqueta: nombre, horario, estado y acción en una sola tarjeta */}
      <div
        className={`tl-label flex min-w-0 flex-1 flex-col gap-2 rounded-3xl border-2 p-4 shadow-md ${
          isCompleted ? 'tl-label-done' : isLocked ? 'tl-label-locked' : ''
        } ${
          isCompleted
            ? 'border-gray-300 bg-gray-100'
            : isLocked
              ? 'border-gray-200 bg-white/70'
              : 'border-white bg-white'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <p className={`tl-title text-lg font-extrabold leading-snug ${isCompleted ? 'tl-title-done text-gray-500 line-through decoration-2' : 'text-gray-800'}`}>
            {name}
            <span className="sr-only"> — {statusLabel}</span>
          </p>
          <span
            aria-label={`Ganas ${coins} monedas`}
            className="flex flex-shrink-0 items-center gap-1 rounded-xl border-2 border-yellow-600 bg-yellow-400/90 px-2 py-0.5 text-base font-black tabular-nums text-yellow-900"
          >
            <span aria-hidden="true">🪙</span>
            +{coins}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          {hasWindow && (
            <p className={`tl-meta text-sm font-semibold tabular-nums ${isNextTask && !isCompleted ? 'tl-meta-now text-orange-700' : 'text-gray-600'}`}>
              {formatWindow(task)}
            </p>
          )}
          <span className="ml-auto text-sm font-bold">
            {isCompleted && <span className="tl-status tl-status-done text-green-700">Listo</span>}
            {isLocked && <span className="tl-status tl-status-locked text-gray-600">🔒 {task.startTime ? `A las ${hhmm(task.startTime)}` : 'Bloqueada'}</span>}
            {isNextTask && !isCompleted && isAvailable && <span className="tl-status tl-status-now text-orange-700">Ahora</span>}
          </span>
        </div>

        {extraCoins > 0 && (
          <p
            aria-label={`Bono por días seguidos: ${extraCoins} monedas extra`}
            className="flex items-center justify-between gap-2 rounded-xl border border-amber-700 bg-gradient-to-r from-amber-100 to-yellow-100 px-3 py-1 text-sm font-bold text-amber-900"
          >
            <span>🔥 Bono por días seguidos</span>
            <span className="tabular-nums">+{extraCoins} 🪙</span>
          </p>
        )}

        {consistency && scheduledDays > 0 && (
          <div className="flex items-center justify-between gap-2">
            <ConsistencyStrip days={consistency.days} taskName={name} hideUnscheduled />
            <span className="text-xs font-semibold tabular-nums text-gray-600">{doneDays}/{scheduledDays} días</span>
          </div>
        )}

        {isInteractive && (
          <motion.button
            type="button"
            aria-label={`Completar ${name}`}
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.15, ease: ENTER_EASE }}
            onClick={onClick}
            className="start-button-gradient no-select timeline-interactive flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl text-lg font-black text-white shadow-md"
          >
            Completar +{coins} <span aria-hidden="true">🪙</span>
          </motion.button>
        )}

        {/* Próxima actividad aún bloqueada: mismo botón que cuando se habilite, apagado y con el premio */}
        {isLocked && isNextTask && (
          <button
            type="button"
            disabled
            aria-label={`Completar ${name} — bloqueada, ganas ${coins} monedas`}
            className="no-select tl-button-locked min-h-14 w-full cursor-not-allowed rounded-2xl bg-gray-300 text-lg font-black text-gray-500"
          >
            Completar +{coins} <span aria-hidden="true">🪙</span>
          </button>
        )}
      </div>
    </motion.div>
  );
};

export const TimelineView: FC = () => {
  // ?embed=1: el timeline va dentro de un iframe de Home Assistant (tema glass, fondo transparente)
  const [searchParams] = useSearchParams();
  const isEmbed = searchParams.get('embed') === '1';

  const { 
    state: taskState, 
    completeTask: completeTaskAction,
    getTaskById 
  } = useTaskContext();
  const { userStats } = useRewardContext();

  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const [showCelebration, setShowCelebration] = useState(false);
  const [celebrationPhrase, setCelebrationPhrase] = useState<MotivationalPhrase | null>(null);
  const [showToast, setShowToast] = useState(false);

  // Refs para auto-scroll
  const taskRefs = useRef<{ [key: string]: HTMLDivElement | null }>({});
  const timelineContainerRef = useRef<HTMLDivElement | null>(null);

  // Fondo transparente en html/body/#root para que se vea el degradado de HA
  useEffect(() => {
    if (!isEmbed) return;
    document.documentElement.classList.add('tl-embed-page');
    return () => document.documentElement.classList.remove('tl-embed-page');
  }, [isEmbed]);

  const totalCoins = userStats?.availableCoins ?? 0;

  // Tareas con estado de completado
  const tasksWithCompletionStatus = taskState.tasksWithCompleted;

  const now = useNow();

  // "Ver Ruta" es una línea de tiempo — solo tiene sentido mostrar tareas con
  // horario definido, ordenadas por hora. Una tarea sin startTime/endTime es
  // "siempre visible" en la vista de tarjetas (ver taskActivation.ts), pero
  // no tiene un lugar natural en una ruta cronológica, así que se excluye aquí.
  const scheduledTasks = useMemo(() => {
    return tasksWithCompletionStatus
      .filter(task => task.startTime || task.endTime)
      .sort((a, b) => {
        const timeA = a.startTime || a.endTime || '00:00';
        const timeB = b.startTime || b.endTime || '00:00';
        return timeA.localeCompare(timeB);
      });
  }, [tasksWithCompletionStatus]);

  const gapsBefore = useMemo(() => computeGapsBefore(scheduledTasks), [scheduledTasks]);

  // Encontrar la próxima actividad según la hora del día
  const findNextAvailableTask = useMemo(() => {
    const currentTimeString = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    // Encontrar la próxima actividad (la primera que aún no ha empezado o está activa)
    const nextTask = scheduledTasks.find(task => {
      const taskTime = task.endTime || task.startTime;
      if (!taskTime) return false;
      
      // Si la tarea tiene hora de fin, usar esa como referencia
      // Si solo tiene hora de inicio, asumir que está disponible después de esa hora
      if (task.endTime) {
        return currentTimeString <= task.endTime;
      } else if (task.startTime) {
        return currentTimeString >= task.startTime;
      }
      
      return false;
    });
    
    // Si no hay tareas con horario específico o todas han pasado, buscar la
    // primera tarea programada no completada (dentro de las que sí se
    // renderizan en la ruta — resaltar una tarea sin horario no tendría
    // ningún elemento visible al cual apuntar).
    if (!nextTask) {
      return scheduledTasks.find(task =>
        !task.completed && TaskActivationService.canCompleteTask(task)
      );
    }

    return nextTask;
  }, [scheduledTasks, now]);

  // Destino del auto-scroll: la última tarea completada, para que debajo se vea
  // lo que sigue (la tienda del hueco o la próxima tarea por completar). Sin
  // ninguna completada, la primera pendiente; con todas hechas, la última.
  const scrollTargetId = useMemo(() => {
    const firstPending = scheduledTasks.findIndex(task => !task.completed);
    if (firstPending === -1) return scheduledTasks[scheduledTasks.length - 1]?.id;
    const lastCompleted = scheduledTasks.slice(0, firstPending).reverse().find(task => task.completed);
    return (lastCompleted ?? scheduledTasks[firstPending]).id;
  }, [scheduledTasks]);

  // Se desplaza el contenedor (no scrollIntoView): dentro de un iframe,
  // scrollIntoView también mueve la página padre. Alinea arriba la tarjeta de la
  // tarea (sin el hueco de tienda que la precede) para dejar espacio a lo siguiente.
  const scrollToTarget = useCallback(() => {
    const container = timelineContainerRef.current;
    const card = scrollTargetId
      ? taskRefs.current[scrollTargetId]?.querySelector<HTMLElement>('[data-tl-card]')
      : null;
    if (!container || !card) return;
    const offsetInContainer =
      card.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
    container.scrollTo({ top: Math.max(0, offsetInContainer - SCROLL_TOP_MARGIN), behavior: 'smooth' });
  }, [scrollTargetId]);

  // Carga inicial, cambio de destino (al completar una tarea o cambiar el día)
  // y cierre de modales. Depender de `loading` evita intentar el scroll antes
  // de que exista la lista renderizada.
  useEffect(() => {
    if (taskState.loading || showCelebration || showFeedbackModal) return;
    const timer = setTimeout(scrollToTarget, 300);
    return () => clearTimeout(timer);
  }, [taskState.loading, showCelebration, showFeedbackModal, scrollToTarget]);

  // Pantalla de pared: tras `timelineRescrollSeconds` sin interacción (config del
  // admin, 60 s por defecto) vuelve al destino. Cualquier toque, rueda o tecla
  // reinicia la cuenta, así que no le quita el scroll a quien está mirando.
  const { data: rescrollConfig } = useTimelineRescroll();
  const rescrollMs = (rescrollConfig?.timelineRescrollSeconds ?? DEFAULT_TIMELINE_RESCROLL_SECONDS) * 1000;
  useEffect(() => {
    let timer = setTimeout(onIdle, rescrollMs);
    function onIdle() {
      scrollToTarget();
      timer = setTimeout(onIdle, rescrollMs);
    }
    const onActivity = () => {
      clearTimeout(timer);
      timer = setTimeout(onIdle, rescrollMs);
    };
    const events = ['pointerdown', 'pointermove', 'wheel', 'touchstart', 'keydown'] as const;
    events.forEach(e => window.addEventListener(e, onActivity, { passive: true }));
    return () => {
      clearTimeout(timer);
      events.forEach(e => window.removeEventListener(e, onActivity));
    };
  }, [scrollToTarget, rescrollMs]);

  const handleTaskClick = (taskId: string) => {
    const task = getTaskById(taskId);
    if (!task) return;

    if (showFeedbackModal || pendingTaskId) {
      Logger.debug('⚠️ Ya hay una operación en progreso');
      return;
    }

    const isCompleted = taskState.todayProgress[taskId]?.completed || false;
    
    if (!isCompleted && TaskActivationService.canCompleteTask(task)) {
      setPendingTaskId(taskId);
      setShowFeedbackModal(true);
    }
  };

  const handleFeedbackSelect = async (feedback: 'angry' | 'neutral' | 'happy') => {
    const taskIdToComplete = pendingTaskId;
    
    if (!taskIdToComplete) return;
    
    setPendingTaskId(null);
    setShowFeedbackModal(false);
    
    try {
      await completeTaskAction(taskIdToComplete, feedback);
      SoundService.playTaskComplete();
      
      const phrase = getTaskCompletionPhrase();
      setCelebrationPhrase(phrase);
      setShowCelebration(true);
    } catch (error) {
      Logger.error('❌ Error completing task:', error);
    }
  };

  const handleFeedbackCancel = () => {
    setPendingTaskId(null);
    setShowFeedbackModal(false);
  };

  if (taskState.loading) {
    return (
      <div className={`timeline-root ${isEmbed ? 'timeline-embed' : ''} h-dvh bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 flex items-center justify-center`}>
        <div className="tl-empty text-center" role="status" aria-live="polite">
          <div className="text-6xl mb-4" aria-hidden="true">⏳</div>
          <div className="text-xl text-gray-600">Cargando rutinas...</div>
        </div>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
    <div className={`timeline-root ${isEmbed ? 'timeline-embed' : ''} h-dvh bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 flex flex-col overflow-hidden`}>
      {/* Timeline de tareas */}
      <div 
        ref={timelineContainerRef}
        className="flex-1 overflow-y-auto smooth-scroll"
        style={{ 
          overscrollBehavior: 'contain',
          WebkitOverflowScrolling: 'touch'
        }}
      >
        {/* Balance: chip pegado arriba a la derecha, flota sobre el scroll sin ocupar una fila */}
        <div className="pointer-events-none sticky top-0 z-10 mx-auto flex h-0 max-w-3xl justify-end px-3">
          <div
            className="tl-balance pointer-events-auto mt-3 flex items-center gap-1.5 rounded-full px-3.5 py-1.5 shadow-md"
            role="status"
            aria-label={`${totalCoins} monedas`}
          >
            <span aria-hidden="true" className="text-xl">🪙</span>
            <span className="text-xl font-extrabold tabular-nums">{totalCoins}</span>
          </div>
        </div>
        <div className="mx-auto max-w-3xl px-4 pb-12 pt-4">
          {scheduledTasks.length === 0 && (
            <div className="tl-empty text-center py-16 px-6">
              <div className="text-6xl mb-4">🗺️</div>
              <p className="text-xl font-bold text-gray-600 mb-1">Sin ruta todavía</p>
              <p className="text-gray-400">
                Ninguna tarea tiene horario asignado. Agrega una hora de inicio o fin
                a las tareas en Admin para que aparezcan aquí.
              </p>
            </div>
          )}
          {scheduledTasks.map((task, index) => {
            const position = index % 2 === 0 ? 'left' : 'right';
            const isAvailable = TaskActivationService.canCompleteTask(task);
            const isCompleted = task.completed;
            const isNextTask = findNextAvailableTask?.id === task.id;
            const showCurve = index < scheduledTasks.length - 1;

            const gap = gapsBefore[index];

            return (
              <div 
                key={task.id} 
                ref={(el) => { taskRefs.current[task.id] = el; }}
                className="relative timeline-task-card"
              >
                {/* Hueco de tiempo libre: tienda de premios */}
                {gap && (
                  <div className="mb-4">
                    <ShopGapCard from={gap.from} to={gap.to} />
                    <div aria-hidden="true" className="mx-auto h-6 w-0 border-l-4 border-dashed border-gray-300" />
                  </div>
                )}

                {/* Tarjeta de tarea */}
                <TimelineTaskCard
                  task={task}
                  isAvailable={isAvailable}
                  isCompleted={isCompleted}
                  isNextTask={isNextTask}
                  onClick={() => handleTaskClick(task.id)}
                  position={position}
                  index={index}
                />

                {/* Conector punteado: del centro de este círculo al del siguiente */}
                {showCurve && <PathConnector fromLeft={position === 'left'} done={isCompleted} />}
              </div>
            );
          })}
        </div>
      </div>

      {/* Modales */}
      <Celebration 
        isVisible={showCelebration}
        onComplete={() => {
          setShowCelebration(false);
          setCelebrationPhrase(null);
        }}
        customPhrase={celebrationPhrase || undefined}
      />

      <DifficultyFeedbackModal
        isOpen={showFeedbackModal}
        onFeedbackSelect={handleFeedbackSelect}
        onCancel={handleFeedbackCancel}
      />

      <PurchaseToast
        isVisible={showToast}
        reward={null}
        onComplete={() => setShowToast(false)}
      />
    </div>
    </MotionConfig>
  );
};

export default TimelineView;
