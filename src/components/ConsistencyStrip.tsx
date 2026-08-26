import type { ConsistencyDay } from '../models/interfaces';

interface ConsistencyStripProps {
  days: ConsistencyDay[];
  /** Etiqueta accesible; si se omite se arma una genérica. */
  taskName?: string;
  /**
   * 'md' (default) muestra la inicial del día — para el panel de papá.
   * 'sm' son puntos sin texto, para las tarjetas de la grilla de Chichi,
   * donde el ancho es de ~90px y las letras no entrarían.
   */
  size?: 'sm' | 'md';
}

const DAY_INITIALS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

const SIZES = {
  sm: { dot: 'w-2 h-2', gap: 'gap-0.5', text: 'text-[0px]' },
  md: { dot: 'w-5 h-5', gap: 'gap-1', text: 'text-[9px]' },
} as const;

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
export function ConsistencyStrip({ days, taskName, size = 'md' }: ConsistencyStripProps) {
  const hechos = days.filter(d => d.scheduled && d.completed).length;
  const tocaban = days.filter(d => d.scheduled).length;
  const s = SIZES[size];
  const compacta = size === 'sm';

  const resumen = taskName
    ? `${taskName}: ${hechos} de ${tocaban} días`
    : `${hechos} de ${tocaban} días`;

  return (
    <div
      className={`flex items-center ${s.gap}`}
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
              className={`${s.dot} ${s.text} rounded-full border border-dashed border-gray-200 text-gray-300 flex items-center justify-center`}
            >
              {compacta ? '' : inicial}
            </span>
          );
        }

        return (
          <span
            key={day.date}
            aria-hidden="true"
            className={
              `${s.dot} ${s.text} rounded-full font-bold flex items-center justify-center transition-colors ` +
              (day.completed
                ? 'bg-emerald-500 text-white'
                : 'bg-gray-100 text-gray-400 border border-gray-200')
            }
          >
            {compacta ? '' : (day.completed ? '✓' : inicial)}
          </span>
        );
      })}
    </div>
  );
}

export default ConsistencyStrip;
