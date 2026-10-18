import { useCallback, useMemo, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ICSCalendarContext } from './ICSCalendarContext';
import {
  useCalendarEvents, useCalendarSource, calendarSourceQueryKey, loadCalendarSource, saveCalendarSource,
  calendarFeedStatusKey, clearCalendarSource, connectServerCalendar, disconnectServerCalendar, fetchServerCalendarText,
  type StoredCalendarSource,
} from '../hooks/queries/useCalendar';
import { calendarDate, normalizeCalendarUrl } from '../services/icsCalendar.service';
import type { ChichiCalendarEvent, CalendarState } from '../types/icsCalendar';

interface ICSCalendarProviderProps { children: ReactNode; defaultFeedUrl?: string }

export function ICSCalendarProvider({ children, defaultFeedUrl }: ICSCalendarProviderProps) {
  const source = useCalendarSource(defaultFeedUrl);
  const client = useQueryClient();
  const { data: events = [], isLoading: loading, error, refetch, dataUpdatedAt } = useCalendarEvents(source);
  const isConfigured = source.mode !== 'none';
  const state: CalendarState = useMemo(() => ({
    events, loading, error: error?.message || null, feedUrl: source.feedUrl,
    lastFetchTime: dataUpdatedAt ? new Date(dataUpdatedAt) : undefined,
  }), [events, loading, error, source.feedUrl, dataUpdatedAt]);

  // Validate and load before replacing the last valid source. A failed connection
  // must not claim success or erase a working calendar.
  const save = useCallback(async (config: Omit<StoredCalendarSource, 'revision'>) => {
    if (!source.profileId) throw new Error('Espera a que cargue el perfil antes de conectar el calendario.');
    const candidate = { profileId: source.profileId, timeZone: source.timeZone, ...config, revision: crypto.randomUUID() };
    const loaded = await loadCalendarSource(candidate);
    saveCalendarSource(source.profileId, candidate);
    client.setQueryData(calendarSourceQueryKey(candidate), loaded);
  }, [client, source]);
  // La URL se valida y se guarda en el servidor (que la descarga sin CORS). Si falla, no se
  // toca nada: la fuente anterior sigue funcionando.
  const setFeedUrl = useCallback(async (url: string) => {
    if (!source.profileId) throw new Error('Espera a que cargue el perfil antes de conectar el calendario.');
    const status = await connectServerCalendar(normalizeCalendarUrl(url));
    clearCalendarSource(source.profileId);
    client.setQueryData(calendarFeedStatusKey(source.profileId), status);
    await client.invalidateQueries({ queryKey: ['calendar', 'events'] });
  }, [client, source.profileId]);
  const disconnectCalendar = useCallback(async () => {
    if (!source.profileId) return;
    const status = await disconnectServerCalendar();
    client.setQueryData(calendarFeedStatusKey(source.profileId), status);
    await client.invalidateQueries({ queryKey: ['calendar', 'events'] });
  }, [client, source.profileId]);
  const importCalendar = useCallback(async (text: string) => {
    await save({ mode: 'file', text });
  }, [save]);
  const refreshEvents = useCallback(async () => {
    if (!isConfigured) throw new Error('Conecta una URL o importa un archivo .ics primero.');
    if (source.mode === 'server') await fetchServerCalendarText(true); // salta el cache del servidor
    await refetch({ throwOnError: true });
  }, [isConfigured, refetch, source.mode]);
  const getEventsForDate = useCallback(async (date: string) => {
    if (!isConfigured) return [];
    return client.fetchQuery({
      queryKey: calendarSourceQueryKey(source, { date }),
      queryFn: () => loadCalendarSource(source, { date }), staleTime: 60000,
    });
  }, [client, isConfigured, source]);
  const getTodayEvents = useCallback(() => getEventsForDate(calendarDate(new Date(), source.timeZone)), [getEventsForDate, source.timeZone]);
  const markCompleted = useCallback((eventId: string, completed: boolean) => {
    client.setQueryData<ChichiCalendarEvent[]>(calendarSourceQueryKey(source), previous => previous?.map(event => (
      event.id === eventId ? { ...event, isCompleted: completed } : event
    )));
  }, [client, source]);
  const markEventCompleted = useCallback((id: string) => markCompleted(id, true), [markCompleted]);
  const markEventIncomplete = useCallback((id: string) => markCompleted(id, false), [markCompleted]);

  return <ICSCalendarContext.Provider value={{
    state, setFeedUrl, disconnectCalendar, importCalendar, refreshEvents, getTodayEvents, getEventsForDate,
    markEventCompleted, markEventIncomplete, isConfigured, feedUrl: source.feedUrl, sourceMode: source.mode,
  }}>{children}</ICSCalendarContext.Provider>;
}
