import type { ConsistencyDay } from '../models/interfaces';

interface ConsistencyStripProps {
  days: ConsistencyDay[];
  /** Etiqueta accesible; si se omite se arma una genérica. */
  taskName?: string;
}

const DAY_INITIALS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

/**
 * Tira de puntos de la ventana móvil de constancia.
 *
 * Sustituye al contador de racha consecutiva. Dos motivos:
 *
 *  · Un número ("14 días seguidos") resume una historia invisible y se pierde
 *    entero al fallar un día. La tira muestra el estado completo de un
 *    vistazo — un mal día se ve como un hueco, no como volver a cero.
 *  · Externaliza el tiempo en algo visible en lugar de pedirle a la niña que
 *    lo sostenga en la cabeza.
 *
 * Los días en que la tarea no estaba programada se dibujan tenues: no cuentan
 * ni a favor ni en contra.
 */
export function ConsistencyStrip({ days, taskName }: ConsistencyStripProps) {
  const hechos = days.filter(d => d.scheduled && d.completed).length;
  const tocaban = days.filter(d => d.scheduled).length;

  const resumen = taskName
    ? `${taskName}: ${hechos} de ${tocaban} días`
    : `${hechos} de ${tocaban} días`;

  return (
    <div
      className="flex items-center gap-1"
      role="img"
      aria-label={resumen}
      title={resumen}
    >
      {days.map(day => {
        const inicial = DAY_INITIALS[new Date(`${day.date}T12:00:00`).getDay()];

        if (!day.scheduled) {
          return (
            <span
              key={day.date}
              aria-hidden="true"
              className="w-5 h-5 rounded-full border border-dashed border-gray-200 text-[9px] text-gray-300 flex items-center justify-center"
            >
              {inicial}
            </span>
          );
        }

        return (
          <span
            key={day.date}
            aria-hidden="true"
            className={
              'w-5 h-5 rounded-full text-[9px] font-bold flex items-center justify-center transition-colors ' +
              (day.completed
                ? 'bg-emerald-500 text-white'
                : 'bg-gray-100 text-gray-400 border border-gray-200')
            }
          >
            {day.completed ? '✓' : inicial}
          </span>
        );
      })}
    </div>
  );
}

export default ConsistencyStrip;
