/**
 * Zona horaria del hogar y helpers de "día local".
 *
 * El servidor corre en UTC, así que el día/hora del niño NUNCA se debe leer con
 * getFullYear()/getDate() (hora del servidor): usar estos helpers.
 */

/** Zona horaria del hogar: `APP_TIMEZONE`, o República Dominicana (UTC-4, sin DST). */
export const TZ = process.env.APP_TIMEZONE?.trim() || 'America/Santo_Domingo';

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Fecha ("YYYY-MM-DD") y hora ("HH:MM", 24 h) de `instant` en `timeZone`. */
export function localParts(instant: Date, timeZone: string = TZ): { date: string; time: string } {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    formatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(instant);
  const part = (type: string) => parts.find(item => item.type === type)!.value;
  return { date: `${part('year')}-${part('month')}-${part('day')}`, time: `${part('hour')}:${part('minute')}` };
}

/** "YYYY-MM-DD" de `instant` en `timeZone` (por defecto Santo Domingo). */
export function localDate(instant: Date = new Date(), timeZone: string = TZ): string {
  return localParts(instant, timeZone).date;
}

/** Hoy en Santo Domingo como "YYYY-MM-DD". */
export function todayInTz(timeZone: string = TZ): string {
  return localDate(new Date(), timeZone);
}
