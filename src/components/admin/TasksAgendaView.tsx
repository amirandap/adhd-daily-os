import { useEffect, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin, { Draggable } from '@fullcalendar/interaction';
import type { EventContentArg, EventDropArg } from '@fullcalendar/core';
import type { EventReceiveArg, EventResizeDoneArg } from '@fullcalendar/interaction';
import type { Task } from '../../models/interfaces';
import { useRewardCategories } from '../../hooks/reactQuery';
import { useRoutine, useSaveRoutine } from '../../hooks/queries/useRoutine';
import type { RoutineBlock, RoutineSchedule } from '../../types/routine';
import { ShopBlockDialog } from './ShopBlockDialog';
import { IconDisplay } from '../IconDisplay';
import './TasksAgendaView.css';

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

const SHOP_COLOR = '#059669';
const SHOP_PREFIX = 'shop:';
const NEW_SHOP_ID = `${SHOP_PREFIX}new`;
const DEFAULT_SHOP_MINUTES = 30;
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
const toIso = (time: string) => `${ANCHOR_DATE}T${hhmm(time)}:00`;
const formatTime = (date: Date) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

const emptySchedule = (): RoutineSchedule => ({
  enabled: false,
  name: 'Mi rutina',
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Santo_Domingo',
  revision: 0,
  blocks: [],
});

interface ShopDialogState {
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
  const unscheduled = useMemo(() => visibleTasks.filter(task => !task.startTime), [visibleTasks]);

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
  const [shopDialog, setShopDialog] = useState<ShopDialogState | null>(null);
  const [shopError, setShopError] = useState<string | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  // La tienda del Horario es por día: con "Todos" se muestra la de hoy.
  const shopDay = selectedDay ?? todayIsoDay();
  const shopBlocks = useMemo(
    () => (routine?.schedule?.blocks ?? []).filter(block => block.kind === 'shop'),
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
        const names = (block.categoryIds ?? [])
          .map(id => categories.find(category => category.id === id))
          .filter((category): category is NonNullable<typeof category> => !!category)
          .map(category => `${category.emoji} ${category.name}`);
        return {
          id: `${SHOP_PREFIX}${block.id}`,
          title: `${block.title}${names.length ? ` · ${names.join(', ')}` : ''}`,
          extendedProps: {
            icon: '🏪',
            days: block.daysOfWeek,
            minutes: (new Date(toIso(block.endTime)).getTime() - new Date(toIso(block.startTime)).getTime()) / 60_000,
          },
          start: toIso(block.startTime),
          end: toIso(block.endTime),
          backgroundColor: SHOP_COLOR,
          borderColor: SHOP_COLOR,
        };
      });
    return [...taskEvents, ...shopEvents];
  }, [scheduled, shopBlocks, categories, shopDay]);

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
      if (event.id.startsWith(SHOP_PREFIX)) {
        const id = event.id.slice(SHOP_PREFIX.length);
        setMoveError(null);
        await saveBlocks((routine?.schedule?.blocks ?? []).map(block =>
          block.id === id ? { ...block, startTime: formatTime(start), endTime: formatTime(end) } : block));
      } else {
        await onTimeChange(event.id, formatTime(start), formatTime(end));
      }
    } catch (error) {
      info.revert();
      if (event.id.startsWith(SHOP_PREFIX)) {
        setMoveError(error instanceof Error ? error.message : 'No se pudo mover la tienda.');
      }
    }
  };

  const toggleItemDay = async (eventId: string, days: number[], day: number) => {
    const next = toggleDay(days, day);
    if (!next) return;
    setMoveError(null);
    try {
      if (eventId.startsWith(SHOP_PREFIX)) {
        const id = eventId.slice(SHOP_PREFIX.length);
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
      await saveBlocks(exists ? blocks.map(item => (item.id === block.id ? block : item)) : [...blocks, block]);
      setShopDialog(null);
    } catch (error) {
      setShopError(error instanceof Error ? error.message : 'No se pudo guardar la tienda.');
    }
  };

  const deleteShop = async () => {
    if (!shopDialog) return;
    setShopError(null);
    try {
      await saveBlocks((routine?.schedule?.blocks ?? []).filter(block => block.id !== shopDialog.block.id));
      setShopDialog(null);
    } catch (error) {
      setShopError(error instanceof Error ? error.message : 'No se pudo eliminar la tienda.');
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
    if (event.id === NEW_SHOP_ID) {
      // Una tienda nueva se completa en el diálogo (categorías y días) antes de guardarse.
      const shopEnd = new Date(start.getTime() + DEFAULT_SHOP_MINUTES * 60_000);
      if (shopEnd.getDate() !== start.getDate()) return;
      setShopError(null);
      setShopDialog({
        isNew: true,
        block: {
          id: `block-${Date.now()}`,
          kind: 'shop',
          title: 'Tienda',
          categoryIds: [],
          daysOfWeek: [shopDay],
          startTime: formatTime(start),
          endTime: formatTime(shopEnd),
        },
      });
      return;
    }
    const end = new Date(start.getTime() + DEFAULT_TASK_MINUTES * 60_000);
    if (end.getDate() !== start.getDate()) return; // no cruzar medianoche
    try {
      await onTimeChange(event.id, formatTime(start), formatTime(end));
    } catch {
      // si falla, la tarea sigue como burbuja y se puede volver a soltar
    }
  };

  return (
    <div className="tasks-agenda bg-white rounded-lg border border-gray-200 p-2">
      <div ref={bubblesRef} className="px-2 pb-2">
        <p className="pb-1.5 text-xs text-gray-500">
          Arrastra una burbuja al calendario para agendarla (clic para editar)
        </p>
        <div className="flex flex-wrap gap-1.5">
          <div
            data-task-id={NEW_SHOP_ID}
            data-task-title="Tienda"
            role="presentation"
            className="cursor-grab select-none rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-900 hover:bg-emerald-100 active:cursor-grabbing"
          >
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true">🏪</span>
              Tienda
            </span>
          </div>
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
          · 🏪 Tiendas del Horario{selectedDay === null ? ' · de hoy' : ''}
        </span>
      </div>
      {moveError && (
        <p role="alert" className="px-2 pb-2 text-sm text-red-600">
          No se guardó el cambio de la tienda: {moveError} Ábrela (clic) y revisa sus categorías.
        </p>
      )}
      <FullCalendar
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
        slotMinTime="05:00:00"
        slotMaxTime="23:00:00"
        scrollTime="06:00:00"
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
          if (info.event.id.startsWith(SHOP_PREFIX)) {
            const block = shopBlocks.find(item => `${SHOP_PREFIX}${item.id}` === info.event.id);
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
      {shopDialog && (
        <ShopBlockDialog
          block={shopDialog.block}
          isNew={shopDialog.isNew}
          categories={categories}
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
