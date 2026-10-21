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
/** Día ISO de hoy (lunes=1 … domingo=7). */
const todayIsoDay = () => ((new Date().getDay() + 6) % 7) + 1;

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

/** Agenda de un día: arrastra una tarea para cambiar su hora, o estira el borde para cambiar su duración. */
export function TasksAgendaView({ tasks, onTimeChange, onSelect }: TasksAgendaViewProps) {
  const scheduled = useMemo(() => tasks.filter(task => task.startTime), [tasks]);
  const unscheduled = useMemo(() => tasks.filter(task => !task.startTime), [tasks]);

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
  const [day, setDay] = useState(todayIsoDay);
  const [shopDialog, setShopDialog] = useState<ShopDialogState | null>(null);
  const [shopError, setShopError] = useState<string | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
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
        extendedProps: { icon: task.emoji },
        start: toIso(task.startTime!),
        end,
        // Sin hora final FullCalendar usa su duración por defecto; la dejamos explícita.
        duration: end ? undefined : { minutes: DEFAULT_TASK_MINUTES },
      };
    });
    const shopEvents = shopBlocks
      .filter(block => block.daysOfWeek.includes(day))
      .map(block => {
        const names = (block.categoryIds ?? [])
          .map(id => categories.find(category => category.id === id))
          .filter((category): category is NonNullable<typeof category> => !!category)
          .map(category => `${category.emoji} ${category.name}`);
        return {
          id: `${SHOP_PREFIX}${block.id}`,
          title: `${block.title}${names.length ? ` · ${names.join(', ')}` : ''}`,
          extendedProps: { icon: '🏪' },
          start: toIso(block.startTime),
          end: toIso(block.endTime),
          backgroundColor: SHOP_COLOR,
          borderColor: SHOP_COLOR,
        };
      });
    return [...taskEvents, ...shopEvents];
  }, [scheduled, shopBlocks, categories, day]);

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
    const icon = arg.event.extendedProps.icon as string | undefined;
    return (
      <div className="fc-event-main-frame">
        {arg.timeText && <div className="fc-event-time">{arg.timeText}</div>}
        <div className="fc-event-title-container">
          <div className="fc-event-title fc-sticky flex items-center gap-1">
            {icon && <IconDisplay icon={icon} size={16} />}
            <span>{arg.event.title}</span>
          </div>
        </div>
      </div>
    );
  };

  const receive = async (info: EventReceiveArg) => {
    const { event } = info;
    const start = event.start;
    // La fila real vuelve por `tasks` cuando se guarda; el evento temporal sobra.
    event.remove();
    if (!start) return;
    if (event.id === NEW_SHOP_ID) {
      // Una tienda nueva se completa en el diálogo (categorías y días) antes de guardarse.
      const end = new Date(start.getTime() + DEFAULT_SHOP_MINUTES * 60_000);
      if (end.getDate() !== start.getDate()) return;
      setShopError(null);
      setShopDialog({
        isNew: true,
        block: {
          id: `block-${Date.now()}`,
          kind: 'shop',
          title: 'Tienda',
          categoryIds: [],
          daysOfWeek: [day],
          startTime: formatTime(start),
          endTime: formatTime(end),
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
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-2 pb-2 text-xs text-gray-500">
        <span>🏪 Tiendas del Horario · día:</span>
        {DAY_LABELS.map((label, index) => (
          <button
            key={label}
            type="button"
            aria-pressed={day === index + 1}
            onClick={() => setDay(index + 1)}
            className={`h-7 w-7 rounded-full font-medium ${
              day === index + 1 ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600'
            }`}
          >
            {label}
          </button>
        ))}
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
        eventContent={renderEvent}
        events={events}
        eventDrop={save}
        eventResize={save}
        eventClick={info => {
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
