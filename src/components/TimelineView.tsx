import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { motion, MotionConfig } from 'framer-motion';
import { useNavigate, useSearchParams } from 'react-router-dom';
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
import { useUserStats } from '../hooks/queries/useUserStats';
import { TaskActivationService } from '../services/task-activation.service';
import { soundPlayer } from '../utils/sounds';
import type { Task } from '../models/interfaces';
import type { FC } from 'react';
import './TimelineView.css';
import { Logger } from '../utils/logger';
import { mutationErrorToast } from '../services/mutationErrorToast.service';
import { fixMojibake } from '../utils/textEncoding';
import { TimelineShopCard } from './mvp/TimelineShopCard';
import { TimelineIncentiveCard } from './mvp/TimelineIncentiveCard';
import { addFreeTimeEntries, buildTimelineEntries, type TimelineEntry, type TimelineSlot } from '../utils/timelineEntries';
import { useRoutine } from '../hooks/queries/useRoutine';
import { buildTimelineTasks, buildIncentiveBlockTasks, pickScrollTarget } from '../utils/timelineTasks';
import { formatTime12h } from '../utils/timeHelpers';
import { CoinToken, DoneBadge } from './CoinToken';
import { isEmbedSession } from '../services/embedSession';
import { isEmbedReadOnly, timelineRoutes, useEmbedScope } from '../services/embedScope';
import { useChildBase } from '../context/ChildBaseContext';
import { useTimelineFit, type TimelineGroupSpan } from '../hooks/useTimelineFit';
import {
  centeredScrollTop,
  offsetTopWithin,
  parseTimelineEmbedParams,
  pickScrollGroup,
  TIMELINE_LANE_WIDTH,
} from '../utils/timelineFit';

// Ancho del carril (max-w-[25rem]) y centro del círculo (la columna del personaje mide w-24 = 96px):
// el conector une el centro del círculo de una tarea con el de la siguiente en zigzag.
// Es bajo y ancho (ángulo abierto) para que la ruta ocupe poco alto.
const LANE_WIDTH = TIMELINE_LANE_WIDTH;
const CIRCLE_CENTER = 48;
// Modo embed (Portal 1280x800, DPR 1): columna de w-28 (112px) y círculo de 100px → centro en 56
const CIRCLE_CENTER_EMBED = 56;
const CONNECTOR_HEIGHT = 32;
// Alto (px) del timeline: aprox. el de la columna de cámaras del dashboard de Home Assistant
const TIMELINE_DEFAULT_HEIGHT = 580;

const PathConnector: FC<{ fromLeft: boolean; done: boolean; embed?: boolean }> = ({ fromLeft, done, embed = false }) => {
  const center = embed ? CIRCLE_CENTER_EMBED : CIRCLE_CENTER;
  const [x1, x2] = fromLeft
    ? [center, LANE_WIDTH - center]
    : [LANE_WIDTH - center, center];
  const h = CONNECTOR_HEIGHT;
  return (
    <svg
      viewBox={`0 0 ${LANE_WIDTH} ${h}`}
      preserveAspectRatio="none"
      className="mx-auto block w-full max-w-[25rem]"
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
  /** Solo lectura (iframe de HA): la tarea no se puede completar desde aquí. */
  readOnly?: boolean;
  /** Iframe de HA en el Portal (DPR 1): ficha y check más grandes (el círculo lo agranda el CSS de .timeline-embed). */
  embed?: boolean;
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
  readOnly = false,
  embed = false,
}) => {
  const colors = CATEGORY_COLORS[task.skillId as keyof typeof CATEGORY_COLORS] || {
    bg: 'from-gray-200 to-gray-100',
    shadow: 'shadow-gray-200',
    emoji: '😊',
  };

  const isLocked = !isAvailable && !isCompleted;
  const isInteractive = isAvailable && !isCompleted && !readOnly;
  const statusLabel = isCompleted
    ? 'Completada'
    : isLocked
      ? 'Bloqueada'
      : isNextTask
        ? 'Próxima actividad'
        : 'Disponible';
  const name = fixMojibake(task.name);
  const coins = task.coins || 0;

  // Constancia de los últimos 7 días: la misma tira que ve papá, y el extra que paga hoy ese ritmo.
  const { data: consistencyEntries } = useTaskConsistency();
  const consistency = consistencyEntries?.find(entry => entry.taskId === task.id);
  const extraCoins = isCompleted ? 0 : (consistency?.bonusCoins ?? 0);
  const scheduledDays = consistency?.days.filter(day => day.scheduled).length ?? 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 6) * 0.04, duration: 0.3, ease: ENTER_EASE }}
      data-tl-card
      className={`mx-auto flex w-full max-w-[25rem] items-center gap-4 ${
        position === 'right' ? 'flex-row-reverse' : 'flex-row'
      }`}
    >
      {/* Columna del personaje: hora de inicio arriba, círculo de 80px (su centro coincide con el conector) y hora de fin abajo */}
      <div className="tl-col flex w-24 flex-shrink-0 flex-col items-center gap-1.5">
        {task.startTime && (
          <span
            aria-label={`Empieza a las ${hhmm(task.startTime)}`}
            className={`tl-time-badge flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-extrabold tabular-nums shadow-md ring-1 ring-black/5 ${
              isNextTask && !isCompleted ? 'tl-meta-now text-orange-600' : 'text-indigo-700'
            }`}
          >
            {isLocked && <span aria-hidden="true">🔒</span>}
            {hhmm(task.startTime)}
          </span>
        )}
        {/* El círculo es la acción: la ficha con las monedas que paga (tocarla completa la tarea), el ✅ al terminar, o la ficha apagada con ⏳ mientras está bloqueada */}
        <motion.button
          type="button"
          disabled={!isInteractive}
          whileTap={isInteractive ? { scale: 0.94 } : undefined}
          transition={{ duration: 0.15, ease: ENTER_EASE }}
          onClick={isInteractive ? onClick : undefined}
          aria-label={
            isCompleted
              ? `${name}. Completada, ganaste ${coins} monedas`
              : isInteractive
                ? `Completar ${name} y ganar ${coins} monedas`
                : `${name}. ${statusLabel}, ganas ${coins} monedas${task.startTime ? ` a partir de las ${hhmm(task.startTime)}` : ''}`
          }
          className={`
            relative h-20 w-20 flex-shrink-0 rounded-full border-4 border-white
            flex items-center justify-center shadow-xl no-select timeline-interactive tl-circle
            ${isCompleted ? 'tl-circle-done bg-green-100' : 'bg-white/90'}
            ${isNextTask && !isCompleted ? 'ring-4 ring-amber-300 task-available-pulse' : ''}
            ${isInteractive ? 'cursor-pointer' : 'cursor-default'}
          `}
        >
          {isCompleted ? (
            <DoneBadge size={embed ? 68 : 52} />
          ) : (
            <>
              <CoinToken value={coins} size={embed ? 72 : 52} className={isLocked ? (embed ? 'opacity-70' : 'opacity-45') : ''} />
              {isLocked && <span aria-hidden="true" className="absolute -right-1 -top-1 text-xl leading-none">⏳</span>}
            </>
          )}
        </motion.button>
        {task.endTime && (
          <span
            aria-label={`Termina a las ${hhmm(task.endTime)}`}
            className="tl-time-badge flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-indigo-700 shadow-md ring-1 ring-black/5"
          >
            <span aria-hidden="true">🏁</span>
            {hhmm(task.endTime)}
          </span>
        )}
      </div>

      {/* Etiqueta: nombre, horario, estado y acción en una sola tarjeta */}
      <div
        className={`tl-label flex min-h-[8.5rem] min-w-0 flex-1 flex-col justify-center gap-2 rounded-3xl border-2 p-3 shadow-md ${
          isCompleted ? 'tl-label-done' : isLocked ? 'tl-label-locked' : ''
        } ${
          isCompleted
            ? 'border-gray-300 bg-gray-100'
            : isLocked
              ? 'border-gray-200 bg-white/70'
              : 'border-white bg-white'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br shadow-md ${isCompleted ? 'from-gray-200 to-gray-300' : colors.bg} ${isLocked ? 'grayscale opacity-70' : ''}`}>
            <IconDisplay icon={task.emoji || colors.emoji} size={28} />
          </span>
          <p className={`tl-title min-w-0 text-lg font-extrabold leading-snug ${isCompleted ? 'tl-title-done text-gray-500 line-through decoration-2' : 'text-gray-800'}`}>
            {name}
            <span className="sr-only"> — {statusLabel}</span>
          </p>
        </div>

        {/* Constancia: la fila grande de la tarjeta; hoy va en llamas si completarla paga un extra */}
        {consistency && scheduledDays > 0 && (
          <ConsistencyStrip
            days={consistency.days}
            taskName={name}
            size="lg"
            hideUnscheduled
            showWeekdays
            maxDays={5}
            todayBonus={extraCoins}
          />
        )}
      </div>
    </motion.div>
  );
};

export const TimelineView: FC = () => {
  // ?embed=1: el timeline va dentro de un iframe de Home Assistant (tema glass, fondo transparente)
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  // Sesión embed (/embed/timeline con token): solo el alcance `interactive` completa tareas y abre tienda/incentivos;
  // con `read` (o un alcance desconocido) todo queda deshabilitado.
  const inEmbedSession = isEmbedSession();
  const readOnly = isEmbedReadOnly(inEmbedSession, useEmbedScope());
  const routes = timelineRoutes(inEmbedSession, useChildBase());
  const isEmbed = inEmbedSession || searchParams.get('embed') === '1';
  // Embed y vista normal comparten alto (?height=px, por defecto TIMELINE_DEFAULT_HEIGHT) y hacen scroll dentro; solo cambia el fondo
  const timelineHeight = Number(searchParams.get('height')) || TIMELINE_DEFAULT_HEIGHT;
  // Opt-in (?rows=N&fit=width|height|contain&pad=px): el embed se adapta solo al espacio del iframe. Sin params, todo como siempre.
  const { rows, fit, sidePadding } = useMemo(() => parseTimelineEmbedParams(searchParams, isEmbed), [searchParams, isEmbed]);
  const rootStyle = fit
    ? { transformOrigin: '0 0', width: '100%', height: '100%' }
    : { height: timelineHeight, maxHeight: '100dvh' };
  const sidePaddingStyle = { paddingLeft: sidePadding, paddingRight: sidePadding };
  const laneWidth = LANE_WIDTH + 2 * sidePadding;

  const { 
    state: taskState, 
    completeTask: completeTaskAction,
    getTaskById 
  } = useTaskContext();
  const { data: userStats = null } = useUserStats();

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

  const now = useNow();

  // Ruta cronológica: todas las tareas con horario que tocan hoy (ver buildTimelineTasks).
  const scheduledTasks = useMemo(
    () => buildTimelineTasks(taskState.tasks, taskState.todayProgress, task => TaskActivationService.isTaskActiveToday(task)),
    [taskState.tasks, taskState.todayProgress]
  );

  // Tareas de incentivo con categoría: no son pasos de la ruta, las ofrecen los bloques de incentivos.
  const incentiveTasks = useMemo(
    () => buildIncentiveBlockTasks(taskState.tasks, taskState.todayProgress, task => TaskActivationService.isTaskActiveToday(task)),
    [taskState.tasks, taskState.todayProgress]
  );

  // Tiendas y bloques de incentivos del Horario (los de hoy se intercalan en la ruta); sin ninguna tienda, una por hueco libre.
  // Mientras carga el Horario no se dibuja ninguno: si no, las tiendas de hueco aparecían y desaparecían, moviendo el scroll.
  const { data: routine, isLoading: routineLoading } = useRoutine();
  const slotBlocks = useMemo(
    () => (routine?.schedule?.blocks ?? []).filter(block => block.kind === 'shop' || block.kind === 'incentive'),
    [routine],
  );
  const tasksOfIncentive = useCallback(
    (categoryIds?: string[]) => incentiveTasks.filter(task => !categoryIds?.length || categoryIds.includes(task.timeSlotId ?? '')),
    [incentiveTasks],
  );
  const hhmmNow = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  // Tiempo libre = ninguna tarea pendiente se puede completar ahora: ahí reaparecen los incentivos abiertos y la tienda
  const hasOpenTask = scheduledTasks.some(task => !task.completed && TaskActivationService.canCompleteTask(task));
  const entries = useMemo<TimelineEntry[]>(
    () => routineLoading
      ? scheduledTasks.map(task => ({ kind: 'task', task }))
      : addFreeTimeEntries(
          buildTimelineEntries(scheduledTasks, slotBlocks, ((now.getDay() + 6) % 7) + 1),
          hhmmNow,
          hasOpenTask,
        )
          // Un bloque de incentivos sin tareas hoy no deja un hueco vacío en la ruta.
          .filter(entry => entry.kind !== 'incentive' || tasksOfIncentive(entry.incentive.categoryIds).length > 0),
    [scheduledTasks, slotBlocks, routineLoading, now, tasksOfIncentive, hhmmNow, hasOpenTask],
  );

  // El visor de incentivos recibe las categorías del bloque y su horario (solo dentro de él se completan), y conserva ?embed y ?height
  const openIncentives = (incentive: TimelineSlot) => {
    const params = new URLSearchParams(searchParams);
    if (incentive.categoryIds?.length) params.set('cat', incentive.categoryIds.join(','));
    params.set('from', incentive.from);
    params.set('to', incentive.to);
    navigate(`${routes.incentives}?${params.toString()}`);
  };

  // Un bloque de incentivos está abierto dentro de su hora
  const isIncentiveOpen = (incentive: TimelineSlot) => hhmmNow >= incentive.from && hhmmNow <= incentive.to;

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

  // Destino del auto-scroll: la próxima actividad por completar (la primera
  // pendiente; con todas hechas, la última) junto con las entradas que la rodean
  // (con `rows`, el grupo de N filas; por defecto, solo la que la precede: lo último hecho o la tienda).
  // Una pendiente con la ventana ya cerrada se brinca. Se devuelve como texto para que el scroll no
  // se repita cada vez que `entries` se recalcula con el reloj.
  const scrollAnchors = useMemo(() => {
    const target = pickScrollTarget(scheduledTasks, hhmmNow);
    if (!target) return '';
    const entryIds = entries.map(entry => (entry.kind === 'task' ? entry.task.id : entry.kind === 'shop' ? entry.shop.id : entry.incentive.id));
    const targetIndex = entryIds.indexOf(target.id);
    if (targetIndex < 0) return '';
    return pickScrollGroup(entryIds, targetIndex, rows).join('|');
  }, [scheduledTasks, entries, hhmmNow, rows]);

  // Alto del grupo destino en px sin escalar (offsetTop no depende de transform ni de la animación de entrada)
  const measureGroup = useCallback((): TimelineGroupSpan | null => {
    const container = timelineContainerRef.current;
    if (!container || !scrollAnchors) return null;
    // Una tienda sin premios no pinta tarjeta: el grupo se mide con las que sí existen.
    const cards = scrollAnchors
      .split('|')
      .map(id => taskRefs.current[id]?.querySelector<HTMLElement>('[data-tl-card]'))
      .filter((card): card is HTMLElement => !!card);
    if (cards.length === 0) return null;
    const last = cards[cards.length - 1];
    return {
      top: offsetTopWithin(cards[0], container),
      bottom: offsetTopWithin(last, container) + last.offsetHeight,
    };
  }, [scrollAnchors]);

  // Se desplaza el contenedor (no scrollIntoView): dentro de un iframe,
  // scrollIntoView también mueve la página padre. Centra verticalmente el grupo
  // (por defecto [anterior, próxima]): se ven exactamente esas tarjetas con aire arriba y abajo.
  const scrollToTarget = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const container = timelineContainerRef.current;
    const span = measureGroup();
    if (!container || !span) return;
    container.scrollTo({ top: centeredScrollTop(span.top, span.bottom, container.clientHeight), behavior });
  }, [measureGroup]);

  const recenterNow = useCallback(() => scrollToTarget('instant'), [scrollToTarget]);
  const { frameRef, rootRef, barRef } = useTimelineFit({
    fit,
    recenterOnResize: rows !== null,
    laneWidth,
    ready: !taskState.loading && !routineLoading,
    measureGroup,
    containerRef: timelineContainerRef,
    onRecenter: recenterNow,
  });

  // Carga inicial, cambio de destino (al completar una tarea o cambiar el día)
  // y cierre de modales. Depender de `loading` evita intentar el scroll antes
  // de que exista la lista renderizada.
  useEffect(() => {
    if (taskState.loading || routineLoading || showCelebration || showFeedbackModal) return;
    const timer = setTimeout(() => scrollToTarget(), 300);
    return () => clearTimeout(timer);
  }, [taskState.loading, routineLoading, showCelebration, showFeedbackModal, scrollToTarget]);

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
    if (readOnly) return;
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
      soundPlayer.playTaskComplete();
      
      const phrase = getTaskCompletionPhrase();
      setCelebrationPhrase(phrase);
      setShowCelebration(true);
    } catch (error) {
      Logger.error('❌ Error completing task:', error);
      mutationErrorToast.notify('No se pudo completar la tarea. Inténtalo otra vez.');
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

  const timelineRoot = (
    <div ref={rootRef} style={rootStyle} className={`timeline-root ${isEmbed ? 'timeline-embed' : ''} bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 flex flex-col overflow-hidden`}>
      {/* Embed: el balance va en su propia fila fija sobre el scroll, así nunca tapa la ruta */}
      {isEmbed && (
        <div ref={barRef} className="tl-balance-row mx-auto flex w-full shrink-0 justify-end pb-2 pt-3" style={{ maxWidth: laneWidth, ...sidePaddingStyle }}>
          <div className="tl-balance flex items-center gap-2.5 rounded-full py-1.5 pl-2.5 pr-5" role="status" aria-label={`${totalCoins} monedas`}>
            <CoinToken size={44} />
            <span className="text-4xl font-extrabold tabular-nums leading-none">{totalCoins}</span>
          </div>
        </div>
      )}
      {/* Timeline de tareas */}
      <div 
        ref={timelineContainerRef}
        className="relative flex-1 overflow-y-auto overflow-x-hidden smooth-scroll"
        style={{ 
          overscrollBehavior: 'contain',
          WebkitOverflowScrolling: 'touch'
        }}
      >
        {/* Balance (vista normal): chip pegado arriba a la derecha del carril (mismo ancho que las tarjetas: max-w-[25rem] + px-4), flota sobre el scroll sin ocupar una fila */}
        {!isEmbed && (
          <div className="pointer-events-none sticky top-0 z-10 mx-auto flex h-0 max-w-[27rem] justify-end px-4">
            <div
              className="tl-balance pointer-events-auto mt-3 flex items-center gap-1.5 rounded-full px-3.5 py-1.5 shadow-md"
              role="status"
              aria-label={`${totalCoins} monedas`}
            >
              <CoinToken size={26} />
              <span className="text-xl font-extrabold tabular-nums">{totalCoins}</span>
            </div>
          </div>
        )}
        <div className="mx-auto max-w-3xl pb-12 pt-4" style={sidePaddingStyle}>
          {scheduledTasks.length === 0 && (
            <div className="tl-empty text-center py-16 px-6">
              <div className="text-6xl mb-4">🗺️</div>
              <p className="text-xl font-bold text-gray-600 mb-1">Sin ruta todavía</p>
              <p className="text-gray-600">
                Ninguna tarea tiene horario asignado. Agrega una hora de inicio o fin
                a las tareas en Admin para que aparezcan aquí.
              </p>
            </div>
          )}
          {entries.map((entry, index) => {
            const position = index % 2 === 0 ? 'left' : 'right';
            const showCurve = index < entries.length - 1;
            // El conector sale del círculo de esta entrada hacia el de la siguiente
            const connector = showCurve && (
              <PathConnector
                fromLeft={position === 'left'}
                done={entry.kind === 'task' ? entry.task.completed : false}
                embed={isEmbed}
              />
            );

            if (entry.kind === 'incentive') {
              const { incentive } = entry;
              return (
                <div
                  key={incentive.id}
                  ref={(el) => { taskRefs.current[incentive.id] = el; }}
                  className="relative timeline-task-card"
                >
                  <TimelineIncentiveCard
                    from={incentive.from}
                    to={incentive.to}
                    tasks={tasksOfIncentive(incentive.categoryIds)}
                    isOpen={isIncentiveOpen(incentive)}
                    position={position}
                    index={index}
                    onOpen={() => openIncentives(incentive)}
                    readOnly={readOnly}
                  />
                  {connector}
                </div>
              );
            }

            if (entry.kind === 'shop') {
              return (
                <div
                  key={entry.shop.id}
                  ref={(el) => { taskRefs.current[entry.shop.id] = el; }}
                  className="relative timeline-task-card"
                >
                  <TimelineShopCard
                    from={entry.shop.from}
                    to={entry.shop.to}
                    categoryIds={entry.shop.categoryIds}
                    generic={!!entry.shop.free && entry.shop.from === entry.shop.to}
                    position={position}
                    index={index}
                    readOnly={readOnly}
                  />
                  {connector}
                </div>
              );
            }

            const { task } = entry;
            return (
              <div
                key={task.id}
                ref={(el) => { taskRefs.current[task.id] = el; }}
                className="relative timeline-task-card"
              >
                <TimelineTaskCard
                  task={task}
                  isAvailable={TaskActivationService.canCompleteTask(task)}
                  isCompleted={task.completed}
                  isNextTask={findNextAvailableTask?.id === task.id}
                  onClick={() => handleTaskClick(task.id)}
                  position={position}
                  index={index}
                  readOnly={readOnly}
                  embed={isEmbed}
                />
                {connector}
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
  );

  return (
    <MotionConfig reducedMotion="user">
      {/* Con ?fit el marco ocupa todo el iframe y la raíz se escala dentro (ver useTimelineFit); oculto hasta el primer ajuste para no parpadear */}
      {fit ? (
        <div ref={frameRef} style={{ position: 'relative', width: '100%', height: '100dvh', overflow: 'hidden', visibility: 'hidden' }}>
          {timelineRoot}
        </div>
      ) : timelineRoot}
    </MotionConfig>
  );
};

export default TimelineView;
