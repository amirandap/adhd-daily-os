/** Lógica pura del temporizador visual y los avisos de transición. */

export const WARNING_MINUTES = [5, 1] as const;
export type WarningMinutes = typeof WARNING_MINUTES[number];

const MINUTE = 60_000;

/** Fracción de tiempo que queda (1 = recién empezó, 0 = terminó). Siempre entre 0 y 1. */
export function remainingFraction(start: Date | number, end: Date | number, now: Date | number): number {
  const s = +start;
  const total = +end - s;
  if (!(total > 0)) return 0;
  return Math.min(1, Math.max(0, (+end - +now) / total));
}

export function remainingMs(end: Date | number, now: Date | number): number {
  return Math.max(0, +end - +now);
}

/** Minutos enteros restantes redondeando hacia arriba (00:00:01 queda como 1). */
export function minutesLeft(end: Date | number, now: Date | number): number {
  return Math.ceil(remainingMs(end, now) / MINUTE);
}

/**
 * Minutos "anunciables": paso de 1 min por debajo de 10 y de 5 min por encima,
 * así el texto (y los lectores de pantalla) cambia poco.
 */
export function coarseMinutes(minutes: number): number {
  if (minutes <= 10) return Math.max(0, Math.ceil(minutes));
  return Math.ceil(minutes / 5) * 5;
}

export function timerLabel(minutes: number): string {
  const m = coarseMinutes(minutes);
  if (m <= 0) return 'Ya casi termina';
  if (m === 1) return 'Queda 1 minuto';
  return `Quedan ${m} minutos`;
}

export type TimerTone = 'teal' | 'amber';

/** Tono calmado: de verde azulado a ámbar cuando queda un cuarto o menos. Nunca rojo. */
export function timerTone(fraction: number): TimerTone {
  return fraction <= 0.25 ? 'amber' : 'teal';
}

/** Solo se muestra para pasos con una ventana válida que ya empezó y no terminó. */
export function isTimerActive(start: Date | number, end: Date | number, now: Date | number): boolean {
  return +end > +start && +now >= +start && +now < +end;
}

/**
 * Qué aviso corresponde ahora, o null. Devuelve el umbral más pequeño ya cruzado
 * que no se haya avisado, de modo que abrir la app a T-1 no dispare dos avisos.
 * Se omiten umbrales mayores o iguales a la duración del paso.
 */
export function dueWarning(
  msLeft: number,
  durationMs: number,
  fired: readonly number[],
  enabled = true,
): WarningMinutes | null {
  if (!enabled || !(msLeft > 0) || !(durationMs > 0)) return null;
  const crossed = WARNING_MINUTES.filter(
    minutes => msLeft <= minutes * MINUTE && durationMs > minutes * MINUTE,
  );
  if (!crossed.length) return null;
  const smallest = Math.min(...crossed) as WarningMinutes;
  return fired.includes(smallest) ? null : smallest;
}

export function warningMessage(minutes: number, nextTitle?: string): string {
  const head = minutes === 1 ? 'En 1 minuto termina esto.' : `En ${minutes} minutos termina esto.`;
  return nextTitle ? `${head} Prepárate para lo siguiente: ${nextTitle}` : head;
}
