/**
 * Logger mínimo del backend.
 *
 * Delega en `console` en el momento de la llamada (no al importar), de modo que
 * el formato de salida de PM2 no cambia y los tests pueden seguir espiando
 * `console.*`. Centraliza el punto de salida para poder filtrar por nivel o
 * cambiar de backend (pino, etc.) sin tocar a los llamadores.
 */
export const logger = {
  debug: (...args: unknown[]): void => console.debug(...args),
  info: (...args: unknown[]): void => console.log(...args),
  warn: (...args: unknown[]): void => console.warn(...args),
  error: (...args: unknown[]): void => console.error(...args),
};

export type Logger = typeof logger;
