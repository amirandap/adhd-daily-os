import { APP_TIME_ZONE } from '../../core/config/timezone';
import { useEffect, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin, { Draggable } from '@fullcalendar/interaction';
import type { EventContentArg, EventDropArg } from '@fullcalendar/core';
import type { EventReceiveArg, EventResizeDoneArg } from '@fullcalendar/interaction';
import type { Task } from '../../models/interfaces';
import { useRewardCategories, useIncentiveCategories } from '../../hooks/reactQuery';
import { useRoutine, useSaveRoutine } from '../../hooks/queries/useRoutine';
import type { RoutineBlock, RoutineSchedule } from '../../types/routine';
import { ScheduleBlockDialog } from './ScheduleBlockDialog';
import { IconDisplay } from '../IconDisplay';
import { planAgendaLayout, type BusyRange } from '../../utils/agendaSegments';
import './TasksAgendaView.css';
import { Logger } from '../../utils/logger';
import { mutationErrorToast } from '../../services/mutationErrorToast.service';

interface TasksAgendaViewProps {
  tasks: Task[];
  onTimeChange: (taskId: string, startTime: string, endTime: string) => Promise<void>;
  onDaysChange: (taskId: string, days: number[]) => Promise<void>;
  onSelect: (task: Task) => void;
}

// Fecha ancla: la agenda es un día genérico, solo importan las horas.
const ANCHOR_DATE = '2000-01-03';
const DEFAULT_TASK_MINUTES = 20;
/** Con el dedo: mantener pulsado este tiempo antes de mover/estirar (FullCalendar usa 1000 ms por defecto). */
const TOUCH_HOLD_MS = 250;
const TIME_FORMAT_12H = { hour: 'numeric', minute: '2-digit', hour12: true, meridiem: 'short' } as const;

/** Bloques del Horario que se agendan junto a las tareas: tienda (premios) e incentivos (tareas). */
type BlockKind = 'shop' | 'incentive';
const BLOCK_STYLE: Record<BlockKind, { prefix: string; color: string; icon: string; title: string }> = {
  shop: { prefix: 'shop:', color: '#059669', icon: '🏪', title: 'Tienda' },
  incentive: { prefix: 'incentive:', color: '#d97706', icon: '⭐', title: 'Incentivos' },
};
const BLOCK_KINDS = Object.keys(BLOCK_STYLE) as BlockKind[];
const DEFAULT_BLOCK_MINUTES = 30;
const newBlockId = (kind: BlockKind) => `${BLOCK_STYLE[kind].prefix}new`;
/** Tipo de bloque al que pertenece un evento del calendario (null = es una tarea). */
const blockKindOfEvent = (eventId: string): BlockKind | null =>
  BLOCK_KINDS.find(kind => eventId.startsWith(BLOCK_STYLE[kind].prefix)) ?? null;
const blockIdOfEvent = (eventId: string, kind: BlockKind) => eventId.slice(BLOCK_STYLE[kind].prefix.length);
const DAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];
/** Eventos más cortos no tienen alto para la fila de días: van en el tooltip. */
const MIN_MINUTES_FOR_DAY_CHIPS = 40;
/** Día ISO de hoy (lunes=1 … domingo=7). */
const todayIsoDay = () => ((new Date().getDay() + 6) % 7) + 1;

/** Días ISO (lunes=1 … domingo=7) en que ocurre una tarea; sin días = todos. */
const parseDays = (value?: string | null): number[] => {
  if (!value) return ALL_DAYS;
  const days = value.split(',').map(Number).filter(day => day >= 1 && day <= 7);
  return days.length ? days : ALL_DAYS;
};
const describeDays = (days: number[]) =>
  days.length === 7 ? 'todos los días' : days.map(day => DAY_NAMES[day - 1]).join(', ');

const hhmm = (value: string) => value.slice(0, 5);
const toMinutes = (time: string) => Number(hhmm(time).slice(0, 2)) * 60 + Number(hhmm(time).slice(3, 5));
const minutesToSlot = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00`;
const clock12 = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  return `${hours % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
};
const lengthLabel = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} h` : '', rest ? `${rest} min` : ''].filter(Boolean).join(' ');
};
const toIso = (time: string) => `${ANCHOR_DATE}T${hhmm(time)}:00`;
const formatTime = (date: Date) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

const emptySchedule = (): RoutineSchedule => ({
  enabled: false,
  name: 'Mi rutina',
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || APP_TIME_ZONE,
  revision: 0,
  blocks: [],
});

/**
 * Un bloque nuevo entra antes del primer bloque que empieza más tarde: el orden del arreglo es el
 * orden de la rutina lineal, y al final de la lista una tienda quedaría detrás de todo lo demás.
 */
function insertChronologically(blocks: RoutineBlock[], block: RoutineBlock): RoutineBlock[] {
  const index = blocks.findIndex(item => item.startTime > block.startTime);
  return index === -1 ? [...blocks, block] : [...blocks.slice(0, index), block, ...blocks.slice(index)];
}

interface BlockDialogState {
  block: RoutineBlock;
  isNew: boolean;
}

/** Agrega o quita un día; siempre queda al menos uno (devuelve null si se intenta quitar el último). */
const toggleDay = (days: number[], day: number): number[] | null => {
  if (!days.includes(day)) return [...days, day].sort((a, b) => a - b);
  return days.length > 1 ? days.filter(item => item !== day) : null;
};

/**
 * Los 7 días con los que aplican encendidos: así se distingue Bicicross (L X) de Fútbol (M J).
 * Con `onToggle` cada bolita es un botón que enciende/apaga ese día. Se acomodan en varias
 * filas cuando el evento es angosto.
 */
function DayChips({ days, tone, onToggle }: { days: number[]; tone: 'event' | 'bubble'; onToggle?: (day: number) => void }) {
  return (
    <span className="flex max-w-full flex-wrap gap-0.5" role={onToggle ? 'group' : 'img'} aria-label={`Días: ${describeDays(days)}`}>
      {DAY_LABELS.map((label, index) => {
        const day = index + 1;
        const on = days.includes(day);
        const colors =
          tone === 'event'
            ? on ? 'bg-white text-blue-700' : 'bg-white/20 text-white/70'
            : on ? 'bg-indigo-600 text-white' : 'bg-gray-200 text-gray-500';
        const shape = `flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold leading-none ${colors}`;
        if (!onToggle) {
          return <span key={label + index} aria-hidden="true" className={shape}>{label}</span>;
        }
        return (
          <button
            key={label + index}
            type="button"
            data-day-chip
            aria-pressed={on}
            aria-label={DAY_NAMES[index]}
            onClick={event => { event.stopPropagation(); onToggle(day); }}
            className={`${shape} cursor-pointer hover:ring-2 hover:ring-white/60`}
          >
            {label}
          </button>
        );
      })}
    </span>
  );
}

/** Agenda de un día: arrastra una tarea para cambiar su hora, o estira el borde para cambiar su duración. */
export function TasksAgendaView({ tasks, onTimeChange, onDaysChange, onSelect }: TasksAgendaViewProps) {
  // null = todos los días; si no, solo las tareas que ocurren ese día (lunes=1 … domingo=7).
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const visibleTasks = useMemo(
    () => (selectedDay === null ? tasks : tasks.filter(task => parseDays(task.daysOfWeek).includes(selectedDay))),
    [tasks, selectedDay],
  );
  const scheduled = useMemo(() => visibleTasks.filter(task => task.startTime), [visibleTasks]);
  // Las tareas de incentivo no son burbujas: se organizan en Categorías → Categorías de Incentivos y se
  // ofrecen en un bloque «Incentivos». Si tienen hora siguen viéndose como evento.
  const unscheduled = useMemo(
    () => visibleTasks.filter(task => !task.startTime && task.taskTypeId !== 'incentivos'),
    [visibleTasks],
  );

  // Las tareas sin hora son burbujas arrastrables: al soltarlas en el calendario
  // reciben su hora de inicio (la duración por defecto la pone `eventReceive`).
  const bubblesRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = bubblesRef.current;
    if (!container) return;
    const draggable = new Draggable(container, {
      itemSelector: '[data-task-id]',
      eventData: el => ({
        id: el.dataset.taskId,
        title: el.dataset.taskTitle,
        duration: { minutes: DEFAULT_TASK_MINUTES },
      }),
    });
    return () => draggable.destroy();
  }, []);

  // Momentos de tienda del Horario: la categoría de los premios es la misma
  // (time_slot) que se elige en cada "Momento de tienda" de /admin/horario.
  const { data: routine } = useRoutine();
  const saveRoutine = useSaveRoutine();
  const { data: categories = [] } = useRewardCategories();
  const { data: incentiveCategories = [] } = useIncentiveCategories();
  const [shopDialog, setShopDialog] = useState<BlockDialogState | null>(null);
  const [shopError, setShopError] = useState<string | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  // La tienda del Horario es por día: con "Todos" se muestra la de hoy.
  const shopDay = selectedDay ?? todayIsoDay();
  const shopBlocks = useMemo(
    () => (routine?.schedule?.blocks ?? []).filter(block => block.kind === 'shop' || block.kind === 'incentive'),
    [routine],
  );

  const events = useMemo(() => {
    const taskEvents = scheduled.map(task => {
      const end = task.endTime ? toIso(task.endTime) : undefined;
      return {
        id: task.id,
        title: task.name,
        // `emoji` puede ser un emoji o la ruta de un SVG (/icons/…): lo resuelve IconDisplay.
        extendedProps: {
          icon: task.emoji,
          days: parseDays(task.daysOfWeek),
          minutes: end ? (new Date(end).getTime() - new Date(toIso(task.startTime!)).getTime()) / 60_000 : DEFAULT_TASK_MINUTES,
        },
        start: toIso(task.startTime!),
        end,
        // Sin hora final FullCalendar usa su duración por defecto; la dejamos explícita.
        duration: end ? undefined : { minutes: DEFAULT_TASK_MINUTES },
      };
    });
    const shopEvents = shopBlocks
      .filter(block => block.daysOfWeek.includes(shopDay))
      .map(block => {
        const kind: BlockKind = block.kind === 'incentive' ? 'incentive' : 'shop';
        const style = BLOCK_STYLE[kind];
        const names = (block.categoryIds ?? [])
          .map(id => (kind === 'incentive' ? incentiveCategories : categories).find(category => category.id === id))
          .filter((category): category is NonNullable<typeof category> => !!category)
          .map(category => `${category.emoji} ${category.name}`);
        return {
          id: `${style.prefix}${block.id}`,
          title: `${block.title}${names.length ? ` · ${names.join(', ')}` : ''}`,
          extendedProps: {
            icon: style.icon,
            days: block.daysOfWeek,
            minutes: (new Date(toIso(block.endTime)).getTime() - new Date(toIso(block.startTime)).getTime()) / 60_000,
          },
          start: toIso(block.startTime),
          end: toIso(block.endTime),
          backgroundColor: style.color,
          borderColor: style.color,
        };
      });
    return [...taskEvents, ...shopEvents];
  }, [scheduled, shopBlocks, categories, incentiveCategories, shopDay]);

  // Las horas sin nada (las del colegio, la madrugada…) se colapsan en una barra; se expanden a demanda.
  const [expandedGaps, setExpandedGaps] = useState<ReadonlySet<string>>(new Set());
  const toggleGap = (key: string, open: boolean) =>
    setExpandedGaps(current => {
      const next = new Set(current);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });
  const busyRanges = useMemo<BusyRange[]>(() => [
    ...scheduled.map(task => {
      const start = toMinutes(task.startTime!);
      return { start, end: task.endTime ? toMinutes(task.endTime) : start + DEFAULT_TASK_MINUTES };
    }),
    ...shopBlocks
      .filter(block => block.daysOfWeek.includes(shopDay))
      .map(block => ({ start: toMinutes(block.startTime), end: toMinutes(block.endTime) })),
  ], [scheduled, shopBlocks, shopDay]);
  const layout = useMemo(() => planAgendaLayout(busyRanges, { expanded: expandedGaps }), [busyRanges, expandedGaps]);

  /** Guarda los bloques del Horario completos (el servidor valida la revisión). */
  const saveBlocks = (blocks: RoutineBlock[]) =>
    saveRoutine.mutateAsync({ ...(routine?.schedule ?? emptySchedule()), blocks });

  const save = async (info: EventDropArg | EventResizeDoneArg) => {
    const { event } = info;
    const start = event.start;
    if (!start) return info.revert();
    const end = event.end ?? new Date(start.getTime() + DEFAULT_TASK_MINUTES * 60_000);
    if (end.getDate() !== start.getDate()) return info.revert(); // no cruzar medianoche
    try {
      const kind = blockKindOfEvent(event.id);
      if (kind) {
        const id = blockIdOfEvent(event.id, kind);
        setMoveError(null);
        await saveBlocks((routine?.schedule?.blocks ?? []).map(block =>
          block.id === id ? { ...block, startTime: formatTime(start), endTime: formatTime(end) } : block));
      } else {
        await onTimeChange(event.id, formatTime(start), formatTime(end));
      }
    } catch (error) {
      info.revert();
      if (blockKindOfEvent(event.id)) {
        setMoveError(error instanceof Error ? error.message : 'No se pudo mover el bloque.');
      }
    }
  };

  const toggleItemDay = async (eventId: string, days: number[], day: number) => {
    const next = toggleDay(days, day);
    if (!next) return;
    setMoveError(null);
    try {
      const kind = blockKindOfEvent(eventId);
      if (kind) {
        const id = blockIdOfEvent(eventId, kind);
        await saveBlocks((routine?.schedule?.blocks ?? []).map(block => (block.id === id ? { ...block, daysOfWeek: next } : block)));
      } else {
        await onDaysChange(eventId, next);
      }
    } catch (error) {
      setMoveError(error instanceof Error ? error.message : 'No se pudieron cambiar los días.');
    }
  };

  const saveShop = async (block: RoutineBlock) => {
    const blocks = routine?.schedule?.blocks ?? [];
    const exists = blocks.some(item => item.id === block.id);
    setShopError(null);
    try {
      await saveBlocks(exists ? blocks.map(item => (item.id === block.id ? block : item)) : insertChronologically(blocks, block));
      setShopDialog(null);
    } catch (error) {
      setShopError(error instanceof Error ? error.message : 'No se pudo guardar el bloque.');
    }
  };

  const deleteShop = async () => {
    if (!shopDialog) return;
    setShopError(null);
    try {
      await saveBlocks((routine?.schedule?.blocks ?? []).filter(block => block.id !== shopDialog.block.id));
      setShopDialog(null);
    } catch (error) {
      setShopError(error instanceof Error ? error.message : 'No se pudo eliminar el bloque.');
    }
  };

  const renderEvent = (arg: EventContentArg) => {
    const { icon, days, minutes } = arg.event.extendedProps as { icon?: string; days?: number[]; minutes?: number };
    return (
      <div className="fc-event-main-frame agenda-event-frame">
        {arg.timeText && <div className="fc-event-time agenda-event-time">{arg.timeText}</div>}
        <div className="fc-event-title-container">
          <div className="fc-event-title fc-sticky flex items-start gap-1">
            {icon && <span className="shrink-0"><IconDisplay icon={icon} size={20} /></span>}
            <span className="min-w-0">{arg.event.title}</span>
          </div>
        </div>
        {days && (minutes ?? 0) >= MIN_MINUTES_FOR_DAY_CHIPS && (
          <div className="mt-auto pt-1">
            <DayChips days={days} tone="event" onToggle={day => void toggleItemDay(arg.event.id, days, day)} />
          </div>
        )}
      </div>
    );
  };

  const setBodyClass = (name: string, on: boolean) => document.body.classList.toggle(name, on);
  // Si la vista se desmonta a mitad de un gesto, no dejar el cursor forzado.
  useEffect(() => () => {
    document.body.classList.remove('agenda-resizing', 'agenda-dragging');
  }, []);

  const receive = async (info: EventReceiveArg) => {
    const { event } = info;
    const start = event.start;
    // La fila real vuelve por `tasks` cuando se guarda; el evento temporal sobra.
    event.remove();
    if (!start) return;
    const newKind = BLOCK_KINDS.find(kind => event.id === newBlockId(kind));
    if (newKind) {
      // Un bloque nuevo se completa en el diálogo (categorías y días) antes de guardarse.
      const blockEnd = new Date(start.getTime() + DEFAULT_BLOCK_MINUTES * 60_000);
      if (blockEnd.getDate() !== start.getDate()) return;
      setShopError(null);
      setShopDialog({
        isNew: true,
        block: {
          id: `block-${Date.now()}`,
          kind: newKind,
          title: BLOCK_STYLE[newKind].title,
          categoryIds: [],
          daysOfWeek: [shopDay],
          startTime: formatTime(start),
          endTime: formatTime(blockEnd),
        },
      });
      return;
    }
    const end = new Date(start.getTime() + DEFAULT_TASK_MINUTES * 60_000);
    if (end.getDate() !== start.getDate()) return; // no cruzar medianoche
    try {
      await onTimeChange(event.id, formatTime(start), formatTime(end));
    } catch (error) {
      // la tarea sigue como burbuja y se puede volver a soltar
      Logger.error('Failed to schedule task from agenda', error);
      mutationErrorToast.notify('No se pudo agendar la tarea. Revisa la conexión y vuelve a soltarla en el calendario.');
    }
  };

  return (
    <div className="tasks-agenda bg-white rounded-lg border border-gray-200 p-2">
      <div ref={bubblesRef} className="px-2 pb-2">
        <p className="pb-1.5 text-xs text-gray-500">
          Arrastra una burbuja al calendario para agendarla (clic para editar)
        </p>
        <div className="flex flex-wrap gap-1.5">
          {BLOCK_KINDS.map(kind => (
            <div
              key={kind}
              data-task-id={newBlockId(kind)}
              data-task-title={BLOCK_STYLE[kind].title}
              role="presentation"
              className={`cursor-grab select-none rounded-full border px-3 py-1 text-sm font-medium active:cursor-grabbing ${
                kind === 'shop'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                  : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true">{BLOCK_STYLE[kind].icon}</span>
                {BLOCK_STYLE[kind].title}
              </span>
            </div>
          ))}
          {unscheduled.map(task => (
            <div
              key={task.id}
              data-task-id={task.id}
              data-task-title={task.name}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(task)}
              onKeyDown={event => event.key === 'Enter' && onSelect(task)}
              className="cursor-grab select-none rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-sm font-medium text-indigo-900 hover:bg-indigo-100 active:cursor-grabbing"
            >
              <span className="inline-flex items-center gap-1.5">
                <IconDisplay icon={task.emoji} size={16} />
                {task.name}
                <DayChips days={parseDays(task.daysOfWeek)} tone="bubble" onToggle={day => void toggleItemDay(task.id, parseDays(task.daysOfWeek), day)} />
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-2 pb-2 text-xs text-gray-500">
        <span>Ver día:</span>
        <button
          type="button"
          aria-pressed={selectedDay === null}
          onClick={() => setSelectedDay(null)}
          className={`h-7 rounded-full px-3 font-medium ${
            selectedDay === null ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600'
          }`}
        >
          Todos
        </button>
        {DAY_LABELS.map((label, index) => (
          <button
            key={label + index}
            type="button"
            aria-pressed={selectedDay === index + 1}
            aria-label={DAY_NAMES[index]}
            onClick={() => setSelectedDay(index + 1)}
            className={`h-7 w-7 rounded-full font-medium ${
              selectedDay === index + 1 ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600'
            }`}
          >
            {label}
          </button>
        ))}
        <span>
          · 🏪⭐ Tiendas e incentivos del Horario{selectedDay === null ? ' · de hoy' : ''}
        </span>
      </div>
      {moveError && (
        <p role="alert" className="px-2 pb-2 text-sm text-red-600">
          No se guardó el cambio de la tienda: {moveError} Ábrela (clic) y revisa sus categorías.
        </p>
      )}
      {layout.expandedGaps.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-2 pb-2 text-xs text-gray-500">
          <span>Horas vacías expandidas:</span>
          {layout.expandedGaps.map(gap => (
            <button key={gap.key} type="button" onClick={() => toggleGap(gap.key, false)} className="rounded-full bg-gray-100 px-3 py-1 font-medium text-gray-700 hover:bg-gray-200">
              Ocultar {clock12(gap.from)}–{clock12(gap.to)}
            </button>
          ))}
        </div>
      )}
      {layout.pieces.map(piece => piece.type === 'gap' ? (
        <button
          key={piece.key}
          type="button"
          onClick={() => toggleGap(piece.key, true)}
          aria-label={`Expandir las horas vacías de ${clock12(piece.from)} a ${clock12(piece.to)}`}
          className="my-1 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-2 text-sm text-gray-600 hover:bg-gray-100"
        >
          <span aria-hidden="true">▾</span>
          Sin actividades de {clock12(piece.from)} a {clock12(piece.to)} ({lengthLabel(piece.to - piece.from)}) · Expandir
        </button>
      ) : (
      <FullCalendar
        key={`${piece.from}-${piece.to}`}
        plugins={[timeGridPlugin, interactionPlugin]}
        initialView="timeGridDay"
        initialDate={ANCHOR_DATE}
        headerToolbar={false}
        allDaySlot={false}
        editable
        droppable
        eventReceive={receive}
        slotEventOverlap={false}
        eventDurationEditable
        eventStartEditable
        snapDuration="00:05:00"
        slotDuration="00:15:00"
        slotMinTime={minutesToSlot(piece.from)}
        slotMaxTime={minutesToSlot(piece.to)}
        height="auto"
        locale="en"
        dayHeaders={false}
        slotLabelFormat={TIME_FORMAT_12H}
        eventTimeFormat={TIME_FORMAT_12H}
        eventResizableFromStart
        eventLongPressDelay={TOUCH_HOLD_MS}
        longPressDelay={TOUCH_HOLD_MS}
        eventOrder="start,-duration,title"
        eventOrderStrict
        eventContent={renderEvent}
        eventDidMount={info => {
          const days = info.event.extendedProps.days as number[] | undefined;
          if (days) info.el.title = `${info.event.title} · ${describeDays(days)}`;
        }}
        eventResizeStart={() => setBodyClass('agenda-resizing', true)}
        eventResizeStop={() => setBodyClass('agenda-resizing', false)}
        eventDragStart={() => setBodyClass('agenda-dragging', true)}
        eventDragStop={() => setBodyClass('agenda-dragging', false)}
        events={events}
        eventDrop={save}
        eventResize={save}
        eventClick={info => {
          // Tocar una bolita de día cambia el día; no abre el editor.
          if ((info.jsEvent.target as HTMLElement).closest('[data-day-chip]')) return;
          const clickedKind = blockKindOfEvent(info.event.id);
          if (clickedKind) {
            const block = shopBlocks.find(item => item.id === blockIdOfEvent(info.event.id, clickedKind));
            if (block) {
              setShopError(null);
              setShopDialog({ block, isNew: false });
            }
            return;
          }
          const task = tasks.find(item => item.id === info.event.id);
          if (task) onSelect(task);
        }}
      />
      ))}
      {shopDialog && (
        <ScheduleBlockDialog
          block={shopDialog.block}
          isNew={shopDialog.isNew}
          categories={shopDialog.block.kind === 'incentive' ? incentiveCategories : categories}
          saving={saveRoutine.isPending}
          error={shopError}
          onSave={saveShop}
          onDelete={deleteShop}
          onCancel={() => setShopDialog(null)}
        />
      )}
    </div>
  );
}
