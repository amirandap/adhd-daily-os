/**
 * Ventanas horarias de desbloqueo de premios (`rewards.unlock_windows`).
 *
 * Semántica: si ninguna regla aplica al día de hoy, no hay restricción ese
 * día. Si alguna aplica, la hora actual debe caer dentro de al menos una de
 * las que aplican. Lista vacía = sin restricción.
 *
 * Días: 1=Lunes … 7=Domingo (igual que `tasks.days_of_week`).
 * Horas: "HH:MM", `from` inclusivo y `until` exclusivo.
 *
 * Se evalúa en la zona horaria de la familia, no la del servidor (el droplet
 * corre en UTC): 2:15 PM de Chichi no es 2:15 PM del servidor.
 */

import { TZ } from './tz.js';

export const REWARD_WINDOWS_TIMEZONE = TZ;

export interface UnlockWindow {
  days?: number[];
  from?: string;
  until?: string;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const WEEKDAY_TO_APP_DAY: Record<string, number> = {
  Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7,
};

/** Valida el shape de una lista de ventanas. Devuelve el mensaje de error o null. */
export function validateUnlockWindows(windows: UnlockWindow[]): string | null {
  for (const w of windows) {
    if (w.from !== undefined && !HHMM.test(w.from)) return `Hora "desde" inválida: ${w.from}`;
    if (w.until !== undefined && !HHMM.test(w.until)) return `Hora "hasta" inválida: ${w.until}`;
    if (w.from !== undefined && w.until !== undefined && w.from >= w.until) {
      return `La hora "desde" (${w.from}) debe ser menor que "hasta" (${w.until}).`;
    }
    if (w.from === undefined && w.until === undefined && !w.days?.length) {
      return 'Cada ventana necesita al menos una hora o días.';
    }
  }
  return null;
}

/** Parsea la columna JSON (string de mysql2 o ya objeto). Falla cerrado a "sin ventanas" solo si es NULL. */
export function parseUnlockWindows(raw: unknown): UnlockWindow[] {
  if (raw === null || raw === undefined || raw === '') return [];
  const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!Array.isArray(parsed)) throw new Error('unlock_windows no es un arreglo');
  return parsed as UnlockWindow[];
}

/** Día de la semana (1-7) y "HH:MM" de `now` en la zona horaria de la familia. */
export function localDayAndTime(now: Date, timeZone = REWARD_WINDOWS_TIMEZONE): { day: number; time: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '';
  return { day: WEEKDAY_TO_APP_DAY[get('weekday')], time: `${get('hour')}:${get('minute')}` };
}

export interface WindowCheck {
  allowed: boolean;
  /** Ventanas que aplican hoy (para armar el mensaje al niño). */
  applicable: UnlockWindow[];
}

export function checkUnlockWindows(windows: UnlockWindow[], now: Date = new Date()): WindowCheck {
  const { day, time } = localDayAndTime(now);
  const applicable = windows.filter(w => !w.days?.length || w.days.includes(day));
  if (applicable.length === 0) return { allowed: true, applicable };
  const allowed = applicable.some(w => (w.from === undefined || time >= w.from) && (w.until === undefined || time < w.until));
  return { allowed, applicable };
}

/** Mensaje amigable explicando por qué está bloqueado ahora. */
export function describeWindowBlock(applicable: UnlockWindow[], now: Date = new Date()): string {
  const { time } = localDayAndTime(now);
  const upcoming = applicable.filter(w => w.from !== undefined && time < w.from).map(w => w.from as string).sort();
  if (upcoming.length > 0) return `Este premio se desbloquea hoy a las ${formatHHMM(upcoming[0])}.`;
  return 'Este premio ya no está disponible por hoy. ¡Inténtalo mañana!';
}

function formatHHMM(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${suffix}`;
}
