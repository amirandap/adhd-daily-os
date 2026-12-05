/**
 * Date Utilities - UTC timestamps.
 * Para el "día local" de Chichi usar utils/tz.ts, no estos helpers.
 */

/** Current timestamp as UTC ISO 8601 string. */
export function getNowUTC(): string {
  return new Date().toISOString();
}
