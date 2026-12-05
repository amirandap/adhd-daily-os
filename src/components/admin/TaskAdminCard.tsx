import { Clock, Pencil, Trash2 } from 'lucide-react';
import { IconDisplay } from '../IconDisplay';
import { formatTime12h } from '../../utils/timeHelpers';
import type { Task } from '../../models/interfaces';

interface TaskAdminCardProps {
  task: Task;
  onEdit: () => void;
  onDelete: () => void;
}

/** Rutinas en azul, incentivos en ámbar: el mismo lenguaje de color que las tarjetas de premios. */
const TYPE_COLORS: Record<string, { bg: string; border: string }> = {
  rutinas: { bg: 'from-blue-400 to-blue-600', border: 'border-blue-700' },
  incentivos: { bg: 'from-amber-400 to-orange-500', border: 'border-orange-700' },
};

/** Tarjeta compacta de tarea para el panel de papá. */
export function TaskAdminCard({ task, onEdit, onDelete }: TaskAdminCardProps) {
  const colors = TYPE_COLORS[task.taskTypeId || 'rutinas'] ?? TYPE_COLORS.rutinas;
  const hasWindow = !!(task.startTime && task.endTime);

  return (
    <div
      className={`relative rounded-2xl border-2 bg-gradient-to-br ${colors.bg} ${colors.border} shadow-sm
        transition-transform duration-150 ease-out motion-reduce:transition-none
        active:scale-[0.97] [@media(hover:hover)]:hover:-translate-y-0.5`}
    >
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Editar tarea ${task.name}`}
        className="flex w-full min-h-[8.5rem] flex-col items-center gap-1.5 rounded-2xl p-3 pt-4 text-center
          focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/70"
      >
        <IconDisplay icon={task.emoji} size={36} entityType="task" />
        <span className="line-clamp-2 text-xs font-black uppercase leading-tight text-white drop-shadow-md sm:text-sm">
          {task.name}
        </span>
        <span className="mt-auto flex items-center gap-1 rounded-xl border-2 border-yellow-600 bg-yellow-400/90 px-2 py-0.5 text-sm font-black tabular-nums text-yellow-900">
          <span aria-hidden="true">🪙</span>
          {task.coins}
        </span>
        <span className="flex w-full flex-wrap justify-center gap-1">
          {task.skillId && (
            <span className="inline-flex max-w-full items-center rounded-full bg-black/25 px-2 py-0.5 text-xs font-semibold text-white">
              <span className="truncate">{task.skillId}</span>
            </span>
          )}
          {hasWindow && (
            <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-black/25 px-2 py-0.5 text-xs font-semibold text-white">
              <Clock size={12} aria-hidden="true" />
              <span className="sr-only">Ventana horaria: </span>
              <span className="truncate">{formatTime12h(task.startTime)} - {formatTime12h(task.endTime)}</span>
            </span>
          )}
        </span>
      </button>
      <button
        type="button"
        onClick={onDelete}
        aria-label={`Eliminar tarea ${task.name}`}
        title="Eliminar"
        className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-full bg-black/25 text-white
          transition-colors duration-150 hover:bg-red-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/70"
      >
        <Trash2 size={16} aria-hidden="true" />
      </button>
      <Pencil size={14} aria-hidden="true" className="pointer-events-none absolute left-2.5 top-2.5 text-white/80" />
    </div>
  );
}
