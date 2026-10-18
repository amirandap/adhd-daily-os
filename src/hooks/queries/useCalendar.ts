import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { useRoutine } from './useRoutine';
import { ICSCalendarService, calendarDate } from '../../services/icsCalendar.service';
import { apiFetch, apiRequest } from '../../services/apiFetch';
import { environment } from '../../core/config/environment';
import type { CalendarEventFilter } from '../../types/icsCalendar';

const CALENDAR_CHANGE_EVENT = 'chichi:calendar-source';
export interface StoredCalendarSource {
  mode: 'feed' | 'file';
  feedUrl?: string;
  text?: string;
  revision: string;
}
export interface CalendarSource {
  profileId: string | null;
  /** 'server': la URL vive en el backend (child_calendar_feeds); el navegador nunca la ve. */
  mode: 'feed' | 'file' | 'server' | 'none';
  feedUrl?: string;
  text?: string;
  revision: string;
  timeZone: string;
}

const storageKey = (profileId: string) => `chichi:calendar:v1:${profileId}`;

export interface CalendarFeedStatus {
  connected: boolean;
  host?: string;
  lastSyncedAt?: string | null;
  lastError?: string | null;
}

export const calendarFeedStatusKey = (profileId: string | null) => ['calendar', 'feed-status', profileId] as const;

export const fetchCalendarFeedStatus = (signal?: AbortSignal) =>
  apiFetch<CalendarFeedStatus>('/api/calendar/feed', { signal, credentials: 'include' });

export const connectServerCalendar = (url: string) =>
  apiFetch<CalendarFeedStatus>('/api/calendar/feed', { method: 'PUT', body: JSON.stringify({ url }), credentials: 'include' });

export const disconnectServerCalendar = () =>
  apiFetch<CalendarFeedStatus>('/api/calendar/feed', { method: 'DELETE', credentials: 'include' });

/** .ics del servidor. `refresh` salta su cache de 5 min. */
export async function fetchServerCalendarText(refresh = false): Promise<string> {
  const response = await apiRequest(`/api/calendar/feed.ics${refresh ? '?refresh=1' : ''}`, { credentials: 'include' });
  return response.text();
}

export function useCalendarFeedStatus(profileId: string | null) {
  return useQuery({
    queryKey: calendarFeedStatusKey(profileId),
    queryFn: ({ signal }) => fetchCalendarFeedStatus(signal),
    enabled: !!profileId,
    staleTime: 1000 * 60,
    retry: false,
  });
}

/** Quita la fuente local (archivo o URL directa) para que mande la conectada al servidor. */
export function clearCalendarSource(profileId: string): void {
  try { localStorage.removeItem(storageKey(profileId)); } catch { /* sin almacenamiento */ }
  window.dispatchEvent(new Event(CALENDAR_CHANGE_EVENT));
}
function subscribe(callback: () => void) {
  window.addEventListener(CALENDAR_CHANGE_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(CALENDAR_CHANGE_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

export function saveCalendarSource(profileId: string, source: StoredCalendarSource): void {
  try { localStorage.setItem(storageKey(profileId), JSON.stringify(source)); }
  catch { throw new Error('No se pudo guardar el calendario en este dispositivo. Libera espacio y vuelve a intentar.'); }
  window.dispatchEvent(new Event(CALENDAR_CHANGE_EVENT));
}

/** Only a server-authorized child ID can join parent and child configuration. */
export function useCalendarSource(defaultFeedUrl?: string): CalendarSource {
  const { user, isAuthenticated } = useAuth();
  const { data: routine } = useRoutine();
  const childId = user?.childId ?? routine?.childId;
  const profileId = isAuthenticated && childId ? `child:${childId}` : null;
  const getSnapshot = useCallback(() => {
    try { return profileId ? localStorage.getItem(storageKey(profileId)) || '' : ''; }
    catch { return ''; }
  }, [profileId]);
  const raw = useSyncExternalStore(subscribe, getSnapshot, () => '');
  const { data: feedStatus } = useCalendarFeedStatus(profileId);
  const serverConnected = !!feedStatus?.connected;
  const timeZone = routine?.schedule?.timeZone || 'America/Santo_Domingo';
  return useMemo(() => {
    let saved: StoredCalendarSource | undefined;
    try { saved = JSON.parse(raw) as StoredCalendarSource; } catch { /* no saved source */ }
    if (profileId && saved?.mode === 'file' && typeof saved.text === 'string') {
      return { profileId, mode: 'file', text: saved.text, revision: saved.revision, timeZone };
    }
    // Un archivo importado manda; luego la URL del servidor; luego la URL directa legada.
    if (profileId && serverConnected) return { profileId, mode: 'server', revision: 'server', timeZone };
    const feedUrl = profileId ? (saved?.mode === 'feed' ? saved.feedUrl : defaultFeedUrl) : '';
    return { profileId, mode: feedUrl ? 'feed' : 'none', feedUrl: feedUrl || undefined, revision: saved?.revision || 'default', timeZone };
  }, [profileId, raw, defaultFeedUrl, timeZone, serverConnected]);
}

export const calendarSourceQueryKey = (source: CalendarSource, filter?: CalendarEventFilter) => [
  'calendar', 'events', source.profileId, source.mode, source.feedUrl || '',
  source.revision, source.timeZone, filter || null,
] as const;

export function loadCalendarSource(source: CalendarSource, filter?: CalendarEventFilter) {
  const service = new ICSCalendarService({ feedUrl: source.feedUrl || '', timezone: source.timeZone });
  if (source.mode === 'file') return Promise.resolve(service.parseEvents(source.text || '', filter));
  if (source.mode === 'feed') return service.fetchEvents(filter);
  if (source.mode === 'server') return fetchServerCalendarText().then(text => service.parseEvents(text, filter));
  return Promise.resolve([]);
}

export function useCalendarEvents(override?: CalendarSource) {
  const configured = useCalendarSource();
  const source = override || configured;
  return useQuery({
    queryKey: calendarSourceQueryKey(source),
    queryFn: () => loadCalendarSource(source),
    staleTime: 1000 * 60 * 5,
    refetchInterval: source.mode === 'feed' || source.mode === 'server' ? 1000 * 60 * environment.calendar.refreshInterval : false,
    enabled: !!source.profileId && source.mode !== 'none',
    retry: false,
  });
}

export function useTodayCalendarEvents() {
  const source = useCalendarSource();
  const filter = { date: calendarDate(new Date(), source.timeZone) };
  return useQuery({
    queryKey: calendarSourceQueryKey(source, filter), queryFn: () => loadCalendarSource(source, filter),
    staleTime: 1000 * 60, refetchInterval: 1000 * 60 * 2,
    enabled: !!source.profileId && source.mode !== 'none', retry: false,
  });
}

export function useCalendarEventsByDate(date: string) {
  const source = useCalendarSource();
  const filter = { date };
  return useQuery({
    queryKey: calendarSourceQueryKey(source, filter), queryFn: () => loadCalendarSource(source, filter),
    staleTime: 1000 * 60 * 5, enabled: !!date && !!source.profileId && source.mode !== 'none', retry: false,
  });
}

export function useIsCalendarConfigured(): boolean {
  return useCalendarSource().mode !== 'none';
}
