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
  /** Monedas extra que paga completar hoy: dibuja el círculo de hoy en llamas con el monto adentro. */
  todayBonus?: number;
  /** Muestra solo los últimos N días visibles, para que la fila nunca sea más ancha que su contenedor. */
  maxDays?: number;
}

const DAY_INITIALS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

const SIZES = {
  sm: { dot: 'w-2 h-2', gap: 'gap-0.5', text: 'text-[0px]', label: 'text-[0px]' },
  md: { dot: 'w-6 h-6', gap: 'gap-1', text: 'text-xs', label: 'text-xs' },
  lg: { dot: 'w-7 h-7', gap: 'gap-1', text: 'text-sm', label: 'text-xs' },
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
 * que ya pasó sin completarse se ve como un punto neutro (sin rojo ni ✕): no se castiga.
 */
export function ConsistencyStrip({ days, taskName, size = 'md', hideUnscheduled = false, showWeekdays = false, todayBonus = 0, maxDays }: ConsistencyStripProps) {
  const visibles = hideUnscheduled ? days.filter(d => d.scheduled) : days;
  const shown = maxDays ? visibles.slice(-maxDays) : visibles;
  const hechos = shown.filter(d => d.scheduled && d.completed).length;
  const tocaban = shown.filter(d => d.scheduled).length;
  const s = SIZES[size];
  const compacta = size === 'sm';
  // Fecha local YYYY-MM-DD: un día sin completar solo cuenta como fallado si ya pasó.
  const hoy = new Date().toLocaleDateString('en-CA');

  const base = taskName
    ? `${taskName}: ${hechos} de ${tocaban} días`
    : `${hechos} de ${tocaban} días`;
  const resumen = todayBonus > 0 ? `${base}. Si lo completas hoy ganas ${todayBonus} monedas extra` : base;

  return (
    <div
      className={`flex min-w-0 max-w-full ${showWeekdays ? 'items-end' : 'items-center'} ${s.gap} ${todayBonus > 0 && showWeekdays ? 'pt-3' : ''}`}
      role="img"
      aria-label={resumen}
      title={resumen}
    >
      {shown.map(day => {
        const inicial = DAY_INITIALS[new Date(`${day.date}T12:00:00`).getDay()];

        if (!day.scheduled) {
          if (hideUnscheduled) return null;
          return (
            <span
              key={day.date}
              aria-hidden="true"
              className={`cs-dot cs-unscheduled ${s.dot} ${s.text} rounded-full border border-dashed border-gray-200 text-gray-300 flex items-center justify-center`}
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
          : day.completed ? '✓' : fallado ? '' : showWeekdays ? '' : inicial;

        // Hoy es más grande (su ring y su estado son lo primero que se busca); con
        // bono pendiente, además va en llamas con el monto adentro.
        const grande = showWeekdays && esHoy && size === 'lg';
        const enLlamas = grande && !day.completed && todayBonus > 0;
        // Con inicial debajo las columnas se reparten el ancho disponible (nunca desbordan).
        const fluid = showWeekdays && !compacta;
        const dotSize = fluid
          ? (grande ? 'w-full max-w-10 aspect-square' : 'w-full max-w-7 aspect-square')
          : grande ? 'w-10 h-10' : s.dot;
        const dotText = grande ? 'text-base' : s.text;

        const dot = enLlamas ? (
          <span className="relative isolate flex items-center justify-center">
            <span aria-hidden="true" className="absolute -top-3.5 left-1/2 -z-10 -translate-x-1/2 text-2xl leading-none animate-pulse">🔥</span>
            <span aria-hidden="true" className="absolute -left-2 top-0 -z-10 -rotate-[35deg] text-lg leading-none">🔥</span>
            <span aria-hidden="true" className="absolute -right-2 top-0 -z-10 rotate-[35deg] text-lg leading-none">🔥</span>
            <span
              aria-hidden="true"
              className={`${dotSize} ${dotText} flex items-center justify-center rounded-full border-2 border-orange-600 bg-gradient-to-b from-amber-300 to-orange-500 font-black tabular-nums text-white shadow-[0_0_14px_rgba(251,146,60,0.85)]`}
            >
              +{todayBonus}
            </span>
          </span>
        ) : (
          <span
            aria-hidden="true"
            className={
              `cs-dot ${dotSize} ${dotText} rounded-full font-bold flex items-center justify-center transition-colors ` +
              (day.completed
                ? 'cs-done bg-emerald-500 text-white'
                : fallado
                  ? 'cs-missed bg-slate-100 text-slate-400 border border-dashed border-slate-300'
                  : 'cs-pending bg-gray-100 text-gray-400 border border-gray-200') +
              (showWeekdays && esHoy ? ' cs-today ring-2 ring-indigo-400 ring-offset-1' : '')
            }
          >
            {glyph}
          </span>
        );

        if (!showWeekdays || compacta) return <span key={day.date} className="contents">{dot}</span>;

        return (
          <span key={day.date} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
            {dot}
            <span
              aria-hidden="true"
              className={`cs-label ${s.label} leading-none ${esHoy ? 'cs-label-today font-black text-indigo-600' : 'font-semibold text-gray-500'}`}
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
