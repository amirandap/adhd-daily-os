import { useQuery } from '@tanstack/react-query';
import { LoadingState } from '../ui';
import { TaskRepository } from '../../core/services/api.service';
import type { TaskConsistency } from '../../models/interfaces';
import { ConsistencyStrip } from '../ConsistencyStrip';

/**
 * Pestaña "Constancia" del panel de papá.
 *
 * Reemplaza lo que antes hacía el cron de precios por su cuenta: detectaba que
 * una tarea se estaba cayendo y le movía el precio en silencio (subiéndolo,
 * que era justo el incentivo equivocado). Ahora la detección se MUESTRA y la
 * decisión —bajar el precio, partir la tarea en dos, cambiar el reforzador—
 * la toma el padre.
 */
export function ConsistencyTab() {
  const { data: tasks = [], isLoading, isError } = useQuery({
    queryKey: ['tasks', 'consistency'],
    queryFn: TaskRepository.getConsistency,
  });

  if (isLoading) {
    return <LoadingState message="Cargando constancia..." />;
  }

  if (isError) {
    return (
      <div className="p-8 text-center text-red-500 text-sm">
        No pude cargar la constancia. Reintenta en un momento.
      </div>
    );
  }

  const enCaida = tasks.filter(t => t.needsAttention);
  const resto = tasks.filter(t => !t.needsAttention);

  return (
    <div className="space-y-6">
      <p className="text-xs text-gray-500 bg-gray-50 rounded-xl p-3 border border-gray-100">
        Últimos 7 días. Los días en que la tarea no tocaba salen en gris punteado
        y no cuentan. El precio de las tareas ya no se mueve solo — si algo se
        está cayendo, decidís vos qué hacer.
      </p>

      {enCaida.length > 0 && (
        <section>
          <h3 className="font-semibold text-amber-700 mb-3 text-sm">
            ⚠️ Se están cayendo ({enCaida.length})
          </h3>
          <div className="space-y-2">
            {enCaida.map(task => (
              <ConsistencyRow key={task.taskId} task={task} destacada />
            ))}
          </div>
        </section>
      )}

      <section>
        <h3 className="font-semibold text-gray-700 mb-3 text-sm">
          Resto de las tareas ({resto.length})
        </h3>
        {resto.length === 0 ? (
          <p className="text-gray-400 text-sm">Nada más por acá.</p>
        ) : (
          <div className="space-y-2">
            {resto.map(task => (
              <ConsistencyRow key={task.taskId} task={task} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ConsistencyRow({ task, destacada = false }: { task: TaskConsistency; destacada?: boolean }) {
  const porcentaje = Math.round(task.ratio * 100);

  return (
    <div
      className={
        'flex items-center gap-3 rounded-2xl p-4 shadow-xs border ' +
        (destacada ? 'bg-amber-50 border-amber-200' : 'bg-white border-gray-100')
      }
    >
      <span className="text-2xl shrink-0">{task.emoji}</span>

      <div className="flex-1 min-w-0">
        <div className="font-semibold text-gray-800 text-sm truncate">{task.name}</div>
        <div className="text-xs text-gray-500 mb-1.5">
          {task.completedDays} de {task.scheduledDays} días · {porcentaje}%
          {task.bonusCoins > 0 && (
            <span className="text-emerald-600 font-medium"> · bonus +{task.bonusCoins} 🪙</span>
          )}
        </div>
        <ConsistencyStrip days={task.days} taskName={task.name} />
      </div>
    </div>
  );
}

export default ConsistencyTab;
