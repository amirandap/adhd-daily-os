import { useMemo, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import type { EventDropArg } from '@fullcalendar/core';
import type { EventResizeDoneArg } from '@fullcalendar/interaction';
import type { Task } from '../../models/interfaces';
import { useRewardCategories } from '../../hooks/reactQuery';
import { useRoutine } from '../../hooks/queries/useRoutine';

interface TasksAgendaViewProps {
  tasks: Task[];
  onTimeChange: (taskId: string, startTime: string, endTime: string) => Promise<void>;
  onSelect: (task: Task) => void;
}

// Fecha ancla: la agenda es un día genérico, solo importan las horas.
const ANCHOR_DATE = '2000-01-03';
const DEFAULT_TASK_MINUTES = 20;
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
  const unscheduledCount = tasks.length - scheduled.length;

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
        title: `${task.emoji} ${task.name}`,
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

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-2">
      {unscheduledCount > 0 && (
        <p className="text-xs text-gray-500 px-2 pb-2">
          {unscheduledCount} tarea{unscheduledCount === 1 ? '' : 's'} sin hora no aparece{unscheduledCount === 1 ? '' : 'n'} aquí; asígnales una hora desde la lista.
        </p>
      )}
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
