import { coarseMinutes, minutesLeft, remainingFraction, timerLabel, timerTone } from '../../utils/timerMath';

interface VisualTimerProps {
  start: Date;
  end: Date;
  now: Date;
  /** 'ring' para tarjetas compactas. */
  size?: 'md' | 'sm';
  /** Oculta el texto visible (el rol timer conserva la alternativa de texto). */
  hideLabel?: boolean;
}

const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Disco que se va vaciando: muestra "cuánto queda" como una forma, sin cuenta atrás de números.
 * El texto solo cambia por minutos gruesos para no saturar a los lectores de pantalla.
 */
export function VisualTimer({ start, end, now, size = 'md', hideLabel }: VisualTimerProps) {
  const fraction = remainingFraction(start, end, now);
  const label = timerLabel(minutesLeft(end, now));
  const coarse = coarseMinutes(minutesLeft(end, now));
  const tone = timerTone(fraction);
  const stroke = tone === 'teal' ? 'stroke-teal-500' : 'stroke-amber-500';
  const text = tone === 'teal' ? 'text-teal-800' : 'text-amber-800';
  const box = size === 'sm' ? 'h-12 w-12' : 'h-24 w-24 sm:h-28 sm:w-28';

  return (
    <div role="timer" aria-label={label} aria-live="off" data-coarse-minutes={coarse} className="mx-auto flex flex-col items-center gap-2">
      <svg viewBox="0 0 100 100" aria-hidden="true" className={`${box} -rotate-90`}>
        <circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="10" className="stroke-slate-100" />
        <circle
          cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="10" strokeLinecap="round"
          className={`${stroke} motion-safe:transition-[stroke-dashoffset] motion-safe:duration-[3000ms] motion-safe:ease-linear`}
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
        />
      </svg>
      {!hideLabel && <p aria-hidden="true" className={`text-base font-semibold ${text}`}>{label}</p>}
    </div>
  );
}
