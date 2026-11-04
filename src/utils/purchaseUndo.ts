/**
 * Lógica pura de "Deshacer compra": cuenta regresiva y mensajes de error.
 * La ventana real la manda el servidor (`windowSeconds`); acá solo se muestra.
 */

const MS_PER_SECOND = 1000;

/** Oferta de deshacer que llega en la respuesta del canje. */
export interface UndoOffer {
  redemptionId: number;
  windowSeconds: number;
}

/** Oferta ya anclada al reloj del cliente (para no depender de la hora del servidor). */
export interface ActiveUndo {
  redemptionId: number;
  expiresAt: number;
}

export function toActiveUndo(offer: UndoOffer | null | undefined, nowMs: number): ActiveUndo | null {
  if (!offer || !Number.isFinite(offer.redemptionId) || !(offer.windowSeconds > 0)) return null;
  return { redemptionId: offer.redemptionId, expiresAt: nowMs + offer.windowSeconds * MS_PER_SECOND };
}

/** Segundos que quedan, redondeados hacia arriba; nunca negativos. */
export function undoSecondsLeft(expiresAt: number, nowMs: number): number {
  return Math.max(0, Math.ceil((expiresAt - nowMs) / MS_PER_SECOND));
}

export function isUndoExpired(expiresAt: number, nowMs: number): boolean {
  return undoSecondsLeft(expiresAt, nowMs) === 0;
}

/** Texto del botón: siempre con palabras y número, no solo color. */
export function undoButtonLabel(secondsLeft: number): string {
  return `Deshacer compra (${secondsLeft} s)`;
}

/** Texto accesible de la cuenta regresiva. */
export function undoCountdownText(secondsLeft: number): string {
  return secondsLeft === 1
    ? 'Te queda 1 segundo para deshacer'
    : `Te quedan ${secondsLeft} segundos para deshacer`;
}

export function undoSuccessMessage(coinsRefunded: number): string {
  return `Compra deshecha. Te devolvimos ${coinsRefunded} ${coinsRefunded === 1 ? 'moneda' : 'monedas'}.`;
}

const UNDO_ERROR_MESSAGES: Record<string, string> = {
  REDEMPTION_UNDO_EXPIRED: 'Ya pasó el tiempo para deshacer. Pídele a papá o mamá que te ayuden.',
  REDEMPTION_NOT_FOUND: 'Esta compra ya se deshizo o fue devuelta.',
  REDEMPTION_NOT_UNDOABLE: 'Esta compra no se puede deshacer. Pídele a papá o mamá que te ayuden.',
};

const UNDO_FALLBACK_MESSAGE = 'No pudimos deshacer la compra. Inténtalo otra vez.';

/** Ramifica por `code` (nunca por el texto del mensaje del servidor). */
export function describeUndoError(code: string | null | undefined): string {
  return (code && UNDO_ERROR_MESSAGES[code.toUpperCase()]) || UNDO_FALLBACK_MESSAGE;
}

/** Errores tras los cuales reintentar no tiene sentido: se cierra la oferta. */
export function isTerminalUndoError(code: string | null | undefined): boolean {
  return !!code && code.toUpperCase() in UNDO_ERROR_MESSAGES;
}
