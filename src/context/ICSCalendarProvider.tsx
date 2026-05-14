/**
 * ICS Calendar Provider - Refactorizado con React Query
 * Proveedor del contexto para el calendario ICS usando React Query
 */
import React, { useCallback, useMemo } from 'react';
import type { ReactNode } from 'react';
import { ICSCalendarContext } from './ICSCalendarContext';
import type { ICSCalendarContextType } from './ICSCalendarContext';
import type { ChichiCalendarEvent, CalendarState } from '../types/icsCalendar';

// React Query hooks
import {
  useCalendarEvents,
  useIsCalendarConfigured,
} from '../hooks/reactQuery';
import { environment } from '../core/config/environment';

interface ICSCalendarProviderProps {
  children: ReactNode;
  defaultFeedUrl?: string;
}

export const ICSCalendarProvider: React.FC<ICSCalendarProviderProps> = ({
  children,
  defaultFeedUrl,
}) => {
  const feedUrl = defaultFeedUrl || environment.calendar.defaultIcsUrl;
  const isConfigured = useIsCalendarConfigured();

  // React Query hook para eventos del calendario
  const {
    data: events = [],
    isLoading: loading,
    error: queryError,
    refetch: refreshEvents,
  } = useCalendarEvents();

  // Estado para backward compatibility
  const state: CalendarState = useMemo(
    () => ({
      events,
      loading,
      error: queryError?.message || null,
      feedUrl,
      lastFetchTime: undefined, // React Query maneja esto internamente
    }),
    [events, loading, queryError, feedUrl]
  );

  /**
   * Configura la URL del feed ICS
   * TODO: Implementar con React Query mutation si se necesita cambiar dinámicamente
   */
  const setFeedUrl = useCallback((_url: string) => {
    console.warn('setFeedUrl no implementado dinámicamente con React Query. Usar variable de entorno.');
  }, []);

  /**
   * Obtiene eventos de hoy desde el cache o hace fetch
   * Nota: Para usar esto correctamente, los componentes deberían usar useTodayCalendarEvents directamente
   */
  const getTodayEvents = useCallback(async (): Promise<ChichiCalendarEvent[]> => {
    // Retornar eventos filtrados de hoy desde el cache actual
    const now = new Date();
    const today = now.toISOString().split('T')[0];
    
    return events.filter(event => {
      const eventDate = new Date(event.startTime).toISOString().split('T')[0];
      return eventDate === today;
    });
  }, [events]);

  /**
   * Obtiene eventos para una fecha específica desde el cache
   */
  const getEventsForDate = useCallback(async (date: string): Promise<ChichiCalendarEvent[]> => {
    return events.filter(event => {
      const eventDate = new Date(event.startTime).toISOString().split('T')[0];
      return eventDate === date;
    });
  }, [events]);

  /**
   * Marca un evento como completado
   * TODO: Implementar mutation si el estado se guarda en el servidor
   */
  const markEventCompleted = useCallback((_eventId: string) => {
    console.warn('markEventCompleted no implementado con React Query. Considerar mutation.');
  }, []);

  /**
   * Marca un evento como no completado
   */
  const markEventIncomplete = useCallback((_eventId: string) => {
    console.warn('markEventIncomplete no implementado con React Query. Considerar mutation.');
  }, []);

  // Adapter para refreshEvents
  const handleRefreshEvents = useCallback(async () => {
    await refreshEvents();
  }, [refreshEvents]);

  // Valor del contexto
  const contextValue: ICSCalendarContextType = useMemo(
    () => ({
      state,
      setFeedUrl,
      refreshEvents: handleRefreshEvents,
      getTodayEvents,
      getEventsForDate,
      markEventCompleted,
      markEventIncomplete,
      isConfigured,
      feedUrl,
    }),
    [
      state,
      setFeedUrl,
      handleRefreshEvents,
      getTodayEvents,
      getEventsForDate,
      markEventCompleted,
      markEventIncomplete,
      isConfigured,
      feedUrl,
    ]
  );

  return <ICSCalendarContext.Provider value={contextValue}>{children}</ICSCalendarContext.Provider>;
};
