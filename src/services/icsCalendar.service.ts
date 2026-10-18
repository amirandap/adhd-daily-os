import ICAL from 'ical.js';
import type {
  ChichiCalendarEvent, ICSCalendarConfig, CalendarEventFilter, CategoryMapping,
} from '../types/icsCalendar';

export const MAX_ICS_BYTES = 2 * 1024 * 1024;

export function normalizeCalendarUrl(value: string): string {
  let url: URL;
  try { url = new URL(value.trim().replace(/^webcal:/i, 'https:')); }
  catch { throw new Error('La URL del calendario no es válida.'); }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Usa una URL HTTPS o webcal sin usuario ni contraseña.');
  }
  return url.toString();
}

/** YYYY-MM-DD in the calendar's display timezone, without a UTC day shift. */
export function calendarDate(date = new Date(), timezone = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find(part => part.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Resolve IANA TZIDs even when the exporter omits its VTIMEZONE component. */
function zonedDate(time: ICAL.Time, timezone: string): Date {
  const wall = Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const representedAt = (instant: number) => {
    const parts = formatter.formatToParts(new Date(instant));
    const get = (type: string) => Number(parts.find(part => part.type === type)?.value);
    return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  };
  const offsets = new Set([-36, 0, 36].map(hours => {
    const instant = wall + hours * 3600000;
    return representedAt(instant) - instant;
  }));
  const candidates = [...offsets].map(offset => wall - offset).sort((a, b) => a - b);
  // RFC 5545: the first occurrence of an ambiguous time; for a nonexistent
  // spring-forward time, use the offset before the gap.
  const exact = candidates.find(instant => representedAt(instant) === wall);
  const afterGap = candidates.filter(instant => representedAt(instant) > wall)
    .sort((a, b) => representedAt(a) - representedAt(b))[0];
  return new Date(exact ?? afterGap ?? candidates[0]);
}

export class ICSCalendarService {
  private config: ICSCalendarConfig;
  private categoryMappings: CategoryMapping[] = [
    { keywords: ['ducha', 'baño', 'dientes', 'cepillar', 'lavarse', 'higiene', 'aseo'], category: 'higiene', emoji: '🦷', coins: 2 },
    { keywords: ['ordenar', 'recoger', 'guardar', 'limpiar', 'organizar', 'cuarto'], category: 'orden', emoji: '🧹', coins: 2 },
    { keywords: ['perro', 'mascota', 'dar comida', 'pasear', 'responsabilidad', 'tarea'], category: 'responsabilidad', emoji: '🐕', coins: 3 },
    { keywords: ['dibujar', 'pintar', 'crear', 'manualidad', 'arte', 'creatividad'], category: 'creatividad', emoji: '🎨', coins: 2 },
    { keywords: ['ejercicio', 'deporte', 'correr', 'bicicleta', 'jugar', 'actividad física'], category: 'ejercicio', emoji: '🏃', coins: 3 },
  ];

  constructor(config: ICSCalendarConfig) {
    this.config = { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...config };
  }

  updateConfig(config: Partial<ICSCalendarConfig>): void { this.config = { ...this.config, ...config }; }
  getFeedUrl(): string | undefined { return this.config.feedUrl; }

  async fetchEvents(filter?: CalendarEventFilter): Promise<ChichiCalendarEvent[]> {
    if (!this.config.feedUrl) throw new Error('No hay un calendario conectado.');
    let response: Response;
    try {
      // Never forward private subscription URLs to a third-party CORS proxy.
      response = await fetch(normalizeCalendarUrl(this.config.feedUrl), {
        headers: { Accept: 'text/calendar' }, credentials: 'omit', referrerPolicy: 'no-referrer',
      });
    } catch {
      throw new Error('No se pudo leer el calendario. El proveedor puede bloquear CORS: descarga el archivo .ics e impórtalo aquí.');
    }
    if (!response.ok) throw new Error(`El calendario respondió con error ${response.status}. Puedes importar un archivo .ics.`);
    if (Number(response.headers.get('content-length')) > MAX_ICS_BYTES) throw new Error('El calendario supera el límite de 2 MB.');
    return this.parseEvents(await response.text(), filter);
  }

  /** Expand a bounded horizon; callers requesting a date/range can select any day. */
  parseEvents(text: string, filter?: CalendarEventFilter): ChichiCalendarEvent[] {
    if (new TextEncoder().encode(text).byteLength > MAX_ICS_BYTES) throw new Error('El archivo supera el límite de 2 MB.');
    try {
      const calendar = new ICAL.Component(ICAL.parse(text));
      if (calendar.name !== 'vcalendar') throw new Error('invalid calendar');
      const components = calendar.getAllSubcomponents('vevent');
      const events = components.map(component => new ICAL.Event(component, { exceptions: [] }));
      const from = filter?.date || filter?.startDate || calendarDate(new Date(Date.now() - 30 * 86400000), this.config.timezone);
      const until = filter?.date || filter?.endDate || calendarDate(new Date(Date.now() + 366 * 86400000), this.config.timezone);
      const shiftDay = (date: string, offset: number) => {
        const value = new Date(`${date}T12:00:00Z`);
        value.setUTCDate(value.getUTCDate() + offset);
        return value.toISOString().slice(0, 10);
      };
      // DTSTART's timezone can put an occurrence on the adjacent display day.
      const expandFrom = shiftDay(from, -2);
      const expandUntil = shiftDay(until, 2);
      const output: ChichiCalendarEvent[] = [];
      for (const event of events) {
        if (this.isCancelled(event)) continue;
        if (event.isRecurrenceException()) {
          if (!events.some(candidate => candidate.uid === event.uid && !candidate.isRecurrenceException())) {
            output.push(this.transform(event, event.startDate, event.endDate, true, event.recurrenceId.toString()));
          }
          continue;
        }
        if (!event.uid || !event.startDate) throw new Error('missing UID or DTSTART');
        const exceptions = events.filter(candidate => candidate.uid === event.uid && candidate.isRecurrenceException());
        for (const exception of exceptions) event.relateException(exception);
        if (!event.isRecurring()) {
          output.push(this.transform(event, event.startDate, event.endDate, false));
          continue;
        }
        const iterator = event.iterator();
        let iterations = 0;
        let occurrence: ICAL.Time | null;
        while ((occurrence = iterator.next())) {
          if (++iterations > 20000) throw new Error('El calendario tiene demasiadas repeticiones para este intervalo.');
          const originalDay = occurrence.toString().slice(0, 10);
          // Include moved exceptions separately below, including those moved into this interval.
          if (originalDay > expandUntil) break;
          if (originalDay < expandFrom) continue;
          const occurrenceAt = this.toDate(occurrence, event, 'dtstart').getTime();
          const matchingException = exceptions.find(exception => this.toDate(exception.recurrenceId, exception, 'recurrence-id').getTime() === occurrenceAt);
          if (exceptions.some(exception => this.isCancelled(exception)
            && (exception === matchingException || (exception.modifiesFuture()
              && this.toDate(exception.recurrenceId, exception, 'recurrence-id').getTime() <= occurrenceAt)))) continue;
          const details = matchingException
            ? { item: matchingException, startDate: matchingException.startDate, endDate: matchingException.endDate }
            : event.getOccurrenceDetails(occurrence);
          if (this.isCancelled(details.item)) continue;
          output.push(this.transform(details.item, details.startDate, details.endDate, true, occurrence.toString()));
        }
        for (const exception of exceptions) {
          if (!exception.startDate || this.isCancelled(exception)) continue;
          const originalDay = exception.recurrenceId.toString().slice(0, 10);
          if (originalDay >= expandFrom && originalDay <= expandUntil) continue;
          const transformed = this.transform(exception, exception.startDate, exception.endDate, true, exception.recurrenceId.toString());
          if (transformed.date >= from && transformed.date <= until) output.push(transformed);
        }
      }
      return this.applyFilters(output, filter).sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
    } catch (error) {
      if (error instanceof Error && error.message.includes('demasiadas repeticiones')) throw error;
      throw new Error('El archivo no es un calendario iCalendar válido. Exporta un archivo .ics completo e inténtalo de nuevo.');
    }
  }

  private isCancelled(event: ICAL.Event): boolean {
    return String(event.component.getFirstPropertyValue('status')).toUpperCase() === 'CANCELLED';
  }

  private toDate(time: ICAL.Time, event: ICAL.Event, property: 'dtstart' | 'dtend' | 'recurrence-id'): Date {
    if (time.zone.tzid === 'UTC') return time.toJSDate();
    if (time.zone.tzid !== 'floating') return time.toJSDate();
    const tzid = event.component.getFirstProperty(property)?.getParameter('tzid')
      || event.component.getFirstProperty('dtstart')?.getParameter('tzid')
      || this.config.timezone!;
    return zonedDate(time, String(tzid));
  }

  private transform(event: ICAL.Event, start: ICAL.Time, end: ICAL.Time, recurrence: boolean, occurrenceId?: string): ChichiCalendarEvent {
    const startAt = this.toDate(start, event, 'dtstart');
    const endAt = this.toDate(end, event, 'dtend');
    const timezone = this.config.timezone;
    const time = (value: Date) => new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(value);
    const mapping = this.categoryMappings.find(category => category.keywords.some(keyword => `${event.summary} ${event.description || ''}`.toLowerCase().includes(keyword)))
      || { category: 'otro' as const, emoji: '📅', coins: 1 };
    return {
      id: `ics_${event.uid}_${occurrenceId || start.toString()}`,
      originalEventId: event.uid,
      name: event.summary || 'Evento sin título', description: event.description || undefined,
      date: start.isDate ? start.toString().slice(0, 10) : calendarDate(startAt, timezone),
      startTime: start.isDate ? '00:00' : time(startAt), endTime: end.isDate ? '00:00' : time(endAt),
      startAt: startAt.toISOString(), endAt: endAt.toISOString(), allDay: start.isDate,
      category: mapping.category, emoji: mapping.emoji, coins: mapping.coins,
      location: event.location || undefined, recurrence, isCompleted: false,
    };
  }

  private applyFilters(events: ChichiCalendarEvent[], filter?: CalendarEventFilter): ChichiCalendarEvent[] {
    return events.filter(event => (!filter?.date || event.date === filter.date)
      && (!filter?.startDate || event.date >= filter.startDate)
      && (!filter?.endDate || event.date <= filter.endDate)
      && (!filter?.category || event.category === filter.category)
      && (filter?.completed === undefined || event.isCompleted === filter.completed));
  }

  getTodayEvents(): Promise<ChichiCalendarEvent[]> {
    return this.fetchEvents({ date: calendarDate(new Date(), this.config.timezone) });
  }

  getWeekEvents(startDate = calendarDate(new Date(), this.config.timezone)): Promise<ChichiCalendarEvent[]> {
    const last = new Date(`${startDate}T12:00:00Z`);
    last.setUTCDate(last.getUTCDate() + 6);
    return this.fetchEvents({ startDate, endDate: last.toISOString().slice(0, 10) });
  }

  markEventCompleted(id: string, events: ChichiCalendarEvent[]): ChichiCalendarEvent[] {
    return events.map(event => event.id === id ? { ...event, isCompleted: true } : event);
  }
  markEventIncomplete(id: string, events: ChichiCalendarEvent[]): ChichiCalendarEvent[] {
    return events.map(event => event.id === id ? { ...event, isCompleted: false } : event);
  }
}
