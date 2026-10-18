import { useMemo, useState } from 'react';
import type { Task } from '../../models/interfaces';
import { formatTime12h } from '../../utils/timeHelpers';

interface TasksSimpleViewProps {
  tasks: Task[];
  onTimeChange: (taskId: string, startTime: string, endTime: string) => Promise<void>;
  onEdit: (task: Task) => void;
}

const hhmm = (time?: string | null) => (time ? time.slice(0, 5) : '');

/** Mismo criterio que el timeline de Chichi: por hora de inicio (o de fin si no hay inicio). */
const sortKey = (task: Task) => task.startTime || task.endTime || '00:00';

interface CardProps {
  order: number;
  task: Task;
  overlapsPrevious: boolean;
  onTimeChange: TasksSimpleViewProps['onTimeChange'];
  onEdit: (task: Task) => void;
}

function TaskOrderCard({ order, task, overlapsPrevious, onTimeChange, onEdit }: CardProps) {
  const [start, setStart] = useState(hhmm(task.startTime));
  const [end, setEnd] = useState(hhmm(task.endTime));
  const [error, setError] = useState<string | null>(null);

  const commit = async (nextStart: string, nextEnd: string) => {
    if (nextStart === hhmm(task.startTime) && nextEnd === hhmm(task.endTime)) return;
    if (!nextStart || !nextEnd) {
      setError('Pon hora de inicio y de fin.');
      return;
    }
    if (nextEnd <= nextStart) {
      setError('El fin debe ser después del inicio.');
      return;
    }
    setError(null);
    try {
      await onTimeChange(task.id, nextStart, nextEnd);
    } catch {
      setError('No se pudo guardar.');
      setStart(hhmm(task.startTime));
      setEnd(hhmm(task.endTime));
    }
  };

  return (
    <li className="bg-white rounded-lg border border-gray-200 p-3 flex items-center gap-3">
      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
        {order}
      </span>
      <button type="button" onClick={() => onEdit(task)} className="min-w-0 flex-1 text-left">
        <span className="block truncate font-semibold text-gray-800">{task.emoji} {task.name}</span>
        <span className="block text-sm text-gray-500">
          {formatTime12h(start)} - {formatTime12h(end)}
        </span>
        {overlapsPrevious && <span className="block text-xs font-medium text-amber-600">Se solapa con la anterior</span>}
        {error && <span role="alert" className="block text-xs font-medium text-red-600">{error}</span>}
      </button>
      <div className="flex flex-shrink-0 items-center gap-2">
        <input
          type="time"
          aria-label={`Inicio de ${task.name}`}
          value={start}
          onChange={event => setStart(event.target.value)}
          onBlur={() => commit(start, end)}
          className="rounded border border-gray-300 px-2 py-1 text-sm"
        />
        <span aria-hidden="true" className="text-gray-400">→</span>
        <input
          type="time"
          aria-label={`Fin de ${task.name}`}
          value={end}
          onChange={event => setEnd(event.target.value)}
          onBlur={() => commit(start, end)}
          className="rounded border border-gray-300 px-2 py-1 text-sm"
        />
      </div>
    </li>
  );
}

/** Una columna con el orden en que las tareas salen en el timeline de Chichi. */
export function TasksSimpleView({ tasks, onTimeChange, onEdit }: TasksSimpleViewProps) {
  const { scheduled, unscheduled } = useMemo(() => ({
    scheduled: tasks.filter(task => task.startTime || task.endTime)
      .sort((a, b) => sortKey(a).localeCompare(sortKey(b))),
    unscheduled: tasks.filter(task => !task.startTime && !task.endTime),
  }), [tasks]);

  return (
    <div className="max-w-2xl space-y-4">
      <ol className="space-y-2">
        {scheduled.map((task, index) => {
          const previous = scheduled[index - 1];
          const overlapsPrevious = !!previous?.endTime && !!task.startTime && task.startTime < previous.endTime;
          return (
            <TaskOrderCard
              // La key incluye las horas: al guardar, la tarjeta se remonta con los valores nuevos.
              key={`${task.id}-${task.startTime}-${task.endTime}`}
              order={index + 1}
              task={task}
              overlapsPrevious={overlapsPrevious}
              onTimeChange={onTimeChange}
              onEdit={onEdit}
            />
          );
        })}
      </ol>
      {unscheduled.length > 0 && (
        <section aria-label="Tareas sin hora">
          <h3 className="mb-2 text-sm font-semibold text-gray-500">
            Sin hora ({unscheduled.length}): no salen en el timeline
          </h3>
          <ul className="space-y-1">
            {unscheduled.map(task => (
              <li key={task.id}>
                <button type="button" onClick={() => onEdit(task)} className="text-sm text-gray-600 hover:text-indigo-600">
                  {task.emoji} {task.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
