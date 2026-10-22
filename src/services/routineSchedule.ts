import type { ChichiCalendarEvent } from '../types/icsCalendar';
import type { RoutineBlock, RoutineSchedule } from '../types/routine';

export interface ResolvedRoutineBlock {
  block: RoutineBlock;
  start: Date;
  end: Date;
  status: 'completed' | 'expired' | 'waiting' | 'current' | 'upcoming';
  calendarMissing: boolean;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function localParts(instant: Date, timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    formatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(instant);
  const part = (type: string) => parts.find(item => item.type === type)!.value;
  return { date: `${part('year')}-${part('month')}-${part('day')}`, time: `${part('hour')}:${part('minute')}:${part('second')}` };
}

export const routineDate = (instant: Date, timeZone: string) => localParts(instant, timeZone).date;
const wallTimestamp = (instant: Date, timeZone: string) => {
  const { date, time } = localParts(instant, timeZone);
  return Date.parse(`${date}T${time}Z`);
};

/** Convert wall time without depending on the browser's time zone.
 * DST folds choose the first occurrence; gaps move forward by the DST change.
 */
export function routineTime(date: string, time: string, timeZone: string): Date {
  const desired = Date.parse(`${date}T${time.slice(0, 5)}:00Z`);
  if (!Number.isFinite(desired)) throw new Error('Fecha u hora de rutina inválida.');
  let candidate = desired;
  const candidates = new Set<number>();
  for (let index = 0; index < 5; index++) {
    candidates.add(candidate);
    const next = candidate + desired - wallTimestamp(new Date(candidate), timeZone);
    if (next === candidate || candidates.has(next)) { candidates.add(next); break; }
    candidate = next;
  }
  const offsetCandidates = [...candidates];
  for (const delta of [-120, -60, -30, 0, 30, 60, 120]) candidates.add(candidate + delta * 60_000);
  const matching = [...candidates].filter(value => wallTimestamp(new Date(value), timeZone) === desired);
  if (matching.length) return new Date(Math.min(...matching));
  const forward = offsetCandidates.filter(value => wallTimestamp(new Date(value), timeZone) > desired)
    .sort((a, b) => wallTimestamp(new Date(a), timeZone) - wallTimestamp(new Date(b), timeZone));
  if (!forward.length) throw new Error('No se pudo resolver la hora en esta zona.');
  return new Date(forward[0]);
}

const nextDate = (date: string, days = 1) => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

function eventInstant(event: ChichiCalendarEvent, anchor: 'start' | 'end', timeZone: string): Date | null {
  const enhanced = event as ChichiCalendarEvent & { startAt?: string; endAt?: string; allDay?: boolean };
  if (enhanced.allDay) return null;
  const iso = anchor === 'start' ? enhanced.startAt : enhanced.endAt;
  if (iso) {
    const date = new Date(iso);
    return Number.isFinite(date.getTime()) ? date : null;
  }
  const date = anchor === 'end' && event.endTime < event.startTime ? nextDate(event.date) : event.date;
  try { return routineTime(date, anchor === 'start' ? event.startTime : event.endTime, timeZone); }
  catch { return null; }
}

/** "Yoga Kids " y "yoga kids" son el mismo evento: sin mayúsculas, acentos ni espacios extra. */
const normalizeTitle = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Google parte una serie en dos (y cambia el UID) cuando se edita "este y los siguientes":
 * en el feed real de Chichi, "Yoga Kids" son 8 series con UID distinto. Por eso el vínculo
 * acepta el UID guardado O el mismo título.
 */
const eventMatchesLink = (event: ChichiCalendarEvent, link: NonNullable<RoutineBlock['calendarLink']>) =>
  event.originalEventId === link.uid || normalizeTitle(event.name) === normalizeTitle(link.title);

/** Los bloques de incentivos se muestran en la ruta del timeline, pero no son pasos de la rutina lineal. */
const routineSteps = (schedule: RoutineSchedule): RoutineBlock[] => schedule.blocks.filter(block => block.kind !== 'incentive');

function resolveTimes(block: RoutineBlock, date: string, timeZone: string, events: ChichiCalendarEvent[]) {
  const fallback = {
    start: routineTime(date, block.startTime, timeZone),
    end: routineTime(date, block.endTime, timeZone),
    calendarMissing: !!block.calendarLink,
  };
  if (block.kind !== 'task' || !block.calendarLink) return fallback;
  const link = block.calendarLink;
  const starts = events.filter(event => eventMatchesLink(event, link))
    .map(event => eventInstant(event, link.anchor, timeZone))
    .filter((instant): instant is Date => instant !== null)
    .map(instant => new Date(instant.getTime() + link.offsetMinutes * 60_000))
    .filter(instant => routineDate(instant, timeZone) === date)
    .sort((a, b) => a.getTime() - b.getTime());
  if (!starts.length) return fallback;
  const start = starts[0];
  const end = new Date(start.getTime() + (minutes(block.endTime) - minutes(block.startTime)) * 60_000);
  return { start, end, calendarMissing: false };
}

/** Order stays explicit even when calendar anchors move. Only one pending block
 * is actionable; completed and expired blocks release the next. Shops always
 * retain their saved fixed windows, which are independently checked by the API.
 */
/**
 * Pasos de hoy que el calendario canceló: tienen `onMissing: 'skip'`, el calendario cargó bien
 * (`calendarReady`) y no hay ningún evento ese día. Sin `calendarReady` nunca se omite nada:
 * un calendario caído no debe borrar pasos de la rutina.
 */
export function cancelledRoutineBlocks(
  schedule: RoutineSchedule, events: ChichiCalendarEvent[], now: Date, calendarReady: boolean,
): RoutineBlock[] {
  if (!calendarReady) return [];
  const date = routineDate(now, schedule.timeZone);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
  return routineSteps(schedule).filter(block => block.daysOfWeek.includes(weekday)
    && block.kind === 'task' && block.calendarLink?.onMissing === 'skip'
    && resolveTimes(block, date, schedule.timeZone, events).calendarMissing);
}

export function resolveRoutine(
  schedule: RoutineSchedule, events: ChichiCalendarEvent[], now: Date,
  completedTaskIds: string[], completedBlockIds: string[], calendarReady = false,
): ResolvedRoutineBlock[] {
  const date = routineDate(now, schedule.timeZone);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
  const cancelled = new Set(cancelledRoutineBlocks(schedule, events, now, calendarReady).map(block => block.id));
  let foundPending = false;
  return routineSteps(schedule).filter(block => block.daysOfWeek.includes(weekday) && !cancelled.has(block.id)).map(block => {
    const times = resolveTimes(block, date, schedule.timeZone, events);
    let status: ResolvedRoutineBlock['status'];
    if (block.kind === 'task' ? completedTaskIds.includes(block.taskId!) : completedBlockIds.includes(block.id)) {
      status = 'completed';
    } else if (now >= times.end) {
      status = 'expired';
    } else if (foundPending) {
      status = 'upcoming';
    } else {
      foundPending = true;
      status = now < times.start ? 'waiting' : 'current';
    }
    return { block, ...times, status };
  });
}

const escapeIcs = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
const icsTimestamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

/** A four-week snapshot, not a subscription. UTC instants preserve DST and
 * stable per-day UIDs let calendar clients recognize re-exported occurrences.
 */
export function buildRoutineIcs(schedule: RoutineSchedule, events: ChichiCalendarEvent[] = [], now = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Chichirutinas//Rutina diaria//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${escapeIcs(schedule.name)}`];
  const today = routineDate(now, schedule.timeZone);
  for (let offset = 0; offset < 28; offset++) {
    const date = nextDate(today, offset);
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
    for (const block of routineSteps(schedule).filter(item => item.daysOfWeek.includes(weekday))) {
      const { start, end, calendarMissing } = resolveTimes(block, date, schedule.timeZone, events);
      const description = [
        block.kind === 'shop' ? 'Espacio de tienda. Abre la rutina para ver las categorías permitidas.' : 'Actividad de mi rutina.',
        `Paso ${schedule.blocks.indexOf(block) + 1}. Zona: ${schedule.timeZone}.`,
        block.calendarLink ? `Vinculado a: ${block.calendarLink.title}.${calendarMissing ? ' Se usa el horario de respaldo en esta fecha.' : ''}` : '',
        'Exportación de 28 días. Los cambios posteriores requieren otra exportación.',
      ].filter(Boolean).join('\n');
      lines.push('BEGIN:VEVENT', `UID:${escapeIcs(`routine-${block.id}-${date}@chichirutinas`)}`, `DTSTAMP:${icsTimestamp(now)}`, `SEQUENCE:${schedule.revision}`, `DTSTART:${icsTimestamp(start)}`, `DTEND:${icsTimestamp(end)}`, `SUMMARY:${escapeIcs(block.title)}`, `DESCRIPTION:${escapeIcs(description)}`, 'STATUS:CONFIRMED', 'TRANSP:TRANSPARENT', 'END:VEVENT');
    }
  }
  lines.push('END:VCALENDAR');
  // RFC 5545: physical lines may contain at most 75 UTF-8 octets.
  const encoder = new TextEncoder();
  return lines.map(line => {
    const folded: string[] = [];
    let current = '';
    let bytes = 0;
    for (const character of line) {
      const count = encoder.encode(character).length;
      if (bytes + count > 75) { folded.push(current); current = ' '; bytes = 1; }
      current += character;
      bytes += count;
    }
    folded.push(current);
    return folded.join('\r\n');
  }).join('\r\n') + '\r\n';
}

export function downloadRoutineIcs(schedule: RoutineSchedule, events: ChichiCalendarEvent[] = []) {
  const url = URL.createObjectURL(new Blob([buildRoutineIcs(schedule, events)], { type: 'text/calendar;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'mi-rutina-28-dias.ics';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
