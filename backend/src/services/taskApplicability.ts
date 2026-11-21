/**
 * Fuente central de aplicabilidad de tareas vinculadas al calendario del niño.
 * Se reutiliza en tareas, recompensas y registro de completados.
 *
 * Sin calendario confirmado NO se infiere ausencia de clases: se conservan las
 * tareas para evitar permisos accidentales por fallas de red o datos parciales.
 */
import ICAL from 'ical.js';
import { pool } from './database.js';
import { getFeedIcs, getFeedStatus } from './calendarFeed.js';
import { logger } from '../utils/logger.js';

interface CalendarLink { uid: string; title: string; onMissing?: 'fallback' | 'skip' }
interface CalendarBlock {
  kind: string; taskId?: string; calendarLink?: CalendarLink; daysOfWeek: number[];
}
interface ScheduleRow { blocks: string | CalendarBlock[]; time_zone: string }
const cache = new Map<string, { expires: number; inapplicable: Set<string> }>();
const CACHE_MS = 60_000;

/** Limpia el caché de aplicabilidad. Solo para tests, para no filtrar entre casos. */
export function clearApplicabilityCache(): void {
  cache.clear();
}

function localDay(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Santo_Domingo', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date);
  const get = (key: string) => parts.find(part => part.type === key)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

const normalized = (value: string) => value.normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

interface EventOccurrence { uid: string; title: string; date: string }

/** Expande RRULE, EXDATE y excepciones de una sola ocurrencia (RECURRENCE-ID). */
export function parseCalendarDay(text: string, day: string): EventOccurrence[] {
  const calendar = new ICAL.Component(ICAL.parse(text));
  const components = calendar.getAllSubcomponents('vevent');
  const events = components.map(component => new ICAL.Event(component, { exceptions: [] }));
  const result: EventOccurrence[] = [];
  const cancelled = (event: ICAL.Event) => String(event.component.getFirstPropertyValue('status') || '').toUpperCase() === 'CANCELLED';
  const add = (event: ICAL.Event, at: ICAL.Time) => {
    if (cancelled(event)) return;
    // Calendar is in America/Santo_Domingo; local date is preserved in iCal wall time.
    const date = at.isDate ? at.toString().slice(0, 10) : (() => {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Santo_Domingo', year: 'numeric', month: '2-digit', day: '2-digit'
      }).formatToParts(at.toJSDate());
      const value = (kind: string) => parts.find(part => part.type === kind)?.value || '';
      return `${value('year')}-${value('month')}-${value('day')}`;
    })();
    if (date === day) result.push({ uid: event.uid, title: event.summary || '', date });
  };
  for (const event of events) {
    if (cancelled(event) || !event.startDate) continue;
    if (event.isRecurrenceException()) continue;
    const exceptions = events.filter(item => item.uid === event.uid && item.isRecurrenceException());
    for (const exception of exceptions) event.relateException(exception);
    if (!event.isRecurring()) { add(event, event.startDate); continue; }
    const iterator = event.iterator();
    let occurrence: ICAL.Time | null;
    let iterations = 0;
    while ((occurrence = iterator.next()) && ++iterations <= 20000) {
      const originalDay = occurrence.toString().slice(0, 10);
      if (originalDay > day) break;
      if (originalDay < day) continue;
      const details = event.getOccurrenceDetails(occurrence);
      if (details && !cancelled(details.item)) add(details.item, details.startDate);
    }
    // Exception originally outside the requested day, moved INTO it.
    for (const exception of exceptions) {
      if (cancelled(exception) || !exception.startDate) continue;
      if (exception.recurrenceId.toString().slice(0, 10) === day) continue;
      add(exception, exception.startDate);
    }
  }
  // Orphan moved instances (Google may omit original master after splitting).
  for (const exception of events.filter(event => event.isRecurrenceException())) {
    if (!events.some(parent => parent.uid === exception.uid && !parent.isRecurrenceException()))
      add(exception, exception.startDate);
  }
  return result;
}

export function absentLinkedTasks(blocks: CalendarBlock[], occurrences: EventOccurrence[], weekday: number): Set<string> {
  const skipped = new Set<string>();
  for (const block of blocks) {
    if (block.kind !== 'task' || !block.taskId || !block.daysOfWeek?.includes(weekday)) continue;
    if (block.calendarLink?.onMissing !== 'skip') continue;
    const { uid, title } = block.calendarLink;
    const present = occurrences.some(event => event.uid === uid || (!!title && normalized(event.title) === normalized(title)));
    if (!present) skipped.add(block.taskId);
  }
  return skipped;
}

/**
 * Solo omite bloques explícitamente vinculados y con onMissing=skip.
 * Nunca se omite por feriados genéricos ni por un calendario desconectado.
 */
export async function getInapplicableTaskIds(childId: number, now = new Date()): Promise<Set<string>> {
  const day = localDay(now);
  const key = `${childId}:${day}`;
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return new Set(cached.inapplicable);
  const result = new Set<string>();
  const remember = (inapplicable: Set<string>) => {
    cache.set(key, { expires: Date.now() + CACHE_MS, inapplicable: new Set(inapplicable) });
    return new Set(inapplicable);
  };
  try {
    const [rows] = await pool.execute(
      'SELECT blocks, time_zone FROM routine_schedules WHERE child_id=? LIMIT 1', [childId]
    ) as [ScheduleRow[], unknown];
    if (!rows.length) return remember(result);
    const blocks: CalendarBlock[] = typeof rows[0].blocks === 'string'
      ? JSON.parse(rows[0].blocks) : rows[0].blocks;
    if (!Array.isArray(blocks) || !blocks.some(block => block.calendarLink?.onMissing === 'skip')) return remember(result);
    const status = await getFeedStatus(childId);
    if (!status.connected) return remember(result);
    const ics = await getFeedIcs(childId);
    const updated = await getFeedStatus(childId);
    if (updated.lastError) return remember(result); // Nunca interpretar un feed obsoleto como ausencia.
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay() || 7;
    const absent = absentLinkedTasks(blocks, parseCalendarDay(ics, day), weekday);
    return remember(absent);
  } catch (error) {
    logger.warn('[Calendar applicability] Unable to verify event occurrences; using scheduled tasks', error);
    return result;
  }
}
