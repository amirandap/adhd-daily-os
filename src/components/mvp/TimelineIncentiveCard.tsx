import type { FC } from 'react';
import { motion } from 'framer-motion';
import { IconDisplay } from '../IconDisplay';
import { formatTime12h } from '../../utils/timeHelpers';
import type { TimelineTask } from '../../utils/timelineTasks';
import { CoinToken } from '../CoinToken';

const ENTER_EASE = [0.23, 1, 0.32, 1] as const;

interface TimelineIncentiveCardProps {
  /** Hora de inicio y fin del bloque (HH:MM). */
  from: string;
  to: string;
  /** Tareas de incentivo de las categorías del bloque, con su estado de hoy. */
  tasks: TimelineTask[];
  /** El bloque está en su ventana de hora: solo entonces se pueden completar. */
  isOpen: boolean;
  /** Lado de la ruta, igual que las tarjetas de tarea. */
  position: 'left' | 'right';
  index: number;
  onSelectTask: (taskId: string) => void;
}

/**
 * Bloque de incentivos en la ruta, con el mismo formato que una actividad: horas en burbuja, círculo
 * con ⭐ y una tarjeta con las tareas de incentivo en un carrusel horizontal. Tocar una tarea la
 * completa (mismo flujo que una tarea de la ruta) y gana sus monedas.
 */
export const TimelineIncentiveCard: FC<TimelineIncentiveCardProps> = ({ from, to, tasks, isOpen, position, index, onSelectTask }) => {
  if (tasks.length === 0) return null;
  const pending = tasks.filter(task => !task.completed).length;

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 6) * 0.04, duration: 0.3, ease: ENTER_EASE }}
      aria-label="Tareas de incentivo"
      data-tl-card
      className={`mx-auto flex w-full max-w-[25rem] items-center gap-4 ${position === 'right' ? 'flex-row-reverse' : 'flex-row'}`}
    >
      <div className="flex w-24 flex-shrink-0 flex-col items-center gap-1.5">
        <span
          aria-label={`Empieza a las ${formatTime12h(from)}`}
          className={`tl-time-badge flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-extrabold tabular-nums shadow-md ring-1 ring-black/5 ${isOpen ? 'tl-meta-now text-orange-600' : 'text-indigo-700'}`}
        >
          {formatTime12h(from)}
        </span>
        <div
          aria-hidden="true"
          className="tl-circle tl-circle-shop no-select flex h-20 w-20 flex-shrink-0 items-center justify-center rounded-full border-4 border-white bg-gradient-to-br from-yellow-200 to-orange-100 shadow-xl"
        >
          <span className="text-4xl leading-none">⭐</span>
        </div>
        <span
          aria-label={`Termina a las ${formatTime12h(to)}`}
          className="tl-time-badge flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-indigo-700 shadow-md ring-1 ring-black/5"
        >
          <span aria-hidden="true">🏁</span>{formatTime12h(to)}
        </span>
      </div>

      <div className="tl-label flex min-h-[8.5rem] min-w-0 flex-1 flex-col justify-center rounded-3xl border-2 border-white bg-white p-2 shadow-md">
        <ul className="flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1" aria-label={`Tareas de incentivo (${pending} por hacer)`}>
          {tasks.map(task => {
            const canTap = isOpen && !task.completed;
            return (
              <li key={task.id} className="w-24 shrink-0 snap-start">
                <motion.button
                  type="button"
                  disabled={!canTap}
                  whileTap={canTap ? { scale: 0.97 } : undefined}
                  transition={{ duration: 0.15, ease: ENTER_EASE }}
                  onClick={() => onSelectTask(task.id)}
                  aria-label={
                    task.completed ? `${task.name}, completada` : canTap ? `Completar ${task.name} y ganar ${task.coins} monedas` : `${task.name}, disponible desde las ${formatTime12h(from)}`
                  }
                  className={`tl-reward flex h-full min-h-24 w-full flex-col items-center justify-between gap-1 rounded-2xl border p-1.5 text-center ${
                    task.completed ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'
                  } ${canTap ? 'cursor-pointer' : 'cursor-default opacity-70'}`}
                >
                  <IconDisplay icon={task.emoji} size={32} />
                  <span className={`tl-title line-clamp-2 text-xs font-bold leading-tight ${task.completed ? 'text-gray-500 line-through' : 'text-gray-800'}`}>{task.name}</span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-xs font-extrabold tabular-nums ${task.completed ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>
                    {task.completed ? '✅' : <>+{task.coins} <CoinToken size={14} /></>}
                  </span>
                </motion.button>
              </li>
            );
          })}
        </ul>
      </div>
    </motion.section>
  );
};

export default TimelineIncentiveCard;
