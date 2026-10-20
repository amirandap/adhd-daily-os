import type { ConsistencyDay } from '../models/interfaces';

interface ConsistencyStripProps {
  days: ConsistencyDay[];
  /** Etiqueta accesible; si se omite se arma una genérica. */
  taskName?: string;
  /**
   * 'md' (default) muestra la inicial del día — para el panel de papá.
   * 'sm' son puntos sin texto, para las tarjetas de la grilla de Chichi,
   * donde el ancho es de ~90px y las letras no entrarían.
   * 'lg' agranda los puntos (con la inicial del día debajo) para la tarjeta del timeline.
   */
  size?: 'sm' | 'md' | 'lg';
  /** Omite los días en que la tarea no tocaba (en vez de dibujarlos tenues). */
  hideUnscheduled?: boolean;
  /** Pone la inicial del día debajo de cada punto, para saber de qué día es cada marca. */
  showWeekdays?: boolean;
}

const DAY_INITIALS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

const SIZES = {
  sm: { dot: 'w-2 h-2', gap: 'gap-0.5', text: 'text-[0px]', label: 'text-[0px]' },
  md: { dot: 'w-5 h-5', gap: 'gap-1', text: 'text-[9px]', label: 'text-[9px]' },
  lg: { dot: 'w-7 h-7', gap: 'gap-1', text: 'text-sm', label: 'text-[11px]' },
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
 * Los días en que la tarea no estaba programada se dibujan tenues (o se omiten
 * con `hideUnscheduled`): no cuentan ni a favor ni en contra. Un día programado
 * que ya pasó sin completarse se marca en rojo.
 */
export function ConsistencyStrip({ days, taskName, size = 'md', hideUnscheduled = false, showWeekdays = false }: ConsistencyStripProps) {
  const hechos = days.filter(d => d.scheduled && d.completed).length;
  const tocaban = days.filter(d => d.scheduled).length;
  const s = SIZES[size];
  const compacta = size === 'sm';
  // Fecha local YYYY-MM-DD: un día sin completar solo cuenta como fallado si ya pasó.
  const hoy = new Date().toLocaleDateString('en-CA');

  const resumen = taskName
    ? `${taskName}: ${hechos} de ${tocaban} días`
    : `${hechos} de ${tocaban} días`;

  return (
    <div
      className={`flex ${showWeekdays ? 'items-start' : 'items-center'} ${s.gap}`}
      role="img"
      aria-label={resumen}
      title={resumen}
    >
      {days.map(day => {
        const inicial = DAY_INITIALS[new Date(`${day.date}T12:00:00`).getDay()];

        if (!day.scheduled) {
          if (hideUnscheduled) return null;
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

        const fallado = !day.completed && day.date < hoy;
        const esHoy = day.date === hoy;
        // Con inicial debajo, el punto lleva solo el estado; sin ella, la inicial
        // de los pendientes es lo único que dice de qué día se trata.
        const glyph = compacta
          ? ''
          : day.completed ? '✓' : fallado ? '✕' : showWeekdays ? '' : inicial;

        const dot = (
          <span
            aria-hidden="true"
            className={
              `${s.dot} ${s.text} rounded-full font-bold flex items-center justify-center transition-colors ` +
              (day.completed
                ? 'bg-emerald-500 text-white'
                : fallado
                  ? 'bg-red-100 text-red-600 border border-red-400'
                  : 'bg-gray-100 text-gray-400 border border-gray-200') +
              (showWeekdays && esHoy ? ' ring-2 ring-indigo-400 ring-offset-1' : '')
            }
          >
            {glyph}
          </span>
        );

        if (!showWeekdays || compacta) return <span key={day.date} className="contents">{dot}</span>;

        return (
          <span key={day.date} className="flex flex-col items-center gap-0.5">
            {dot}
            <span
              aria-hidden="true"
              className={`${s.label} leading-none ${esHoy ? 'font-black text-indigo-600' : 'font-semibold text-gray-500'}`}
            >
              {inicial}
            </span>
          </span>
        );
      })}
    </div>
  );
}

export default ConsistencyStrip;
