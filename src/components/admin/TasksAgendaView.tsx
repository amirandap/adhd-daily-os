import { useEffect, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin, { Draggable } from '@fullcalendar/interaction';
import type { EventContentArg, EventDropArg } from '@fullcalendar/core';
import type { EventReceiveArg, EventResizeDoneArg } from '@fullcalendar/interaction';
import type { Task } from '../../models/interfaces';
import { useRewardCategories } from '../../hooks/reactQuery';
import { useRoutine } from '../../hooks/queries/useRoutine';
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
const DAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
/** Día ISO de hoy (lunes=1 … domingo=7). */
const todayIsoDay = () => ((new Date().getDay() + 6) % 7) + 1;

const hhmm = (value: string) => value.slice(0, 5);
const toIso = (time: string) => `${ANCHOR_DATE}T${hhmm(time)}:00`;
const formatTime = (date: Date) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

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
  const { data: categories = [] } = useRewardCategories();
  const [day, setDay] = useState(todayIsoDay);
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
          id: `shop:${block.id}`,
          title: `🏪 ${block.title}${names.length ? ` · ${names.join(', ')}` : ''}`,
          start: toIso(block.startTime),
          end: toIso(block.endTime),
          editable: false, // se edita en /admin/horario
          backgroundColor: SHOP_COLOR,
          borderColor: SHOP_COLOR,
        };
      });
    return [...taskEvents, ...shopEvents];
  }, [scheduled, shopBlocks, categories, day]);

  const save = async (info: EventDropArg | EventResizeDoneArg) => {
    const { event } = info;
    const start = event.start;
    if (!start) return info.revert();
    const end = event.end ?? new Date(start.getTime() + DEFAULT_TASK_MINUTES * 60_000);
    if (end.getDate() !== start.getDate()) return info.revert(); // no cruzar medianoche
    try {
      await onTimeChange(event.id, formatTime(start), formatTime(end));
    } catch {
      info.revert();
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
        {unscheduled.length > 0 && (
          <>
            <p className="pb-1.5 text-xs text-gray-500">
              Sin hora · arrastra una al calendario para asignarla (clic para editar)
            </p>
            <div className="flex flex-wrap gap-1.5">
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
          </>
        )}
      </div>
      {shopBlocks.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-2 pb-2 text-xs text-gray-500">
          <span>🏪 Tienda del Horario (se edita en Horario) · día:</span>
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
          const task = tasks.find(item => item.id === info.event.id);
          if (task) onSelect(task);
        }}
      />
    </div>
  );
}
