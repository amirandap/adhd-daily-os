/**
 * ICS Calendar Provider
 * Proveedor del contexto para el calendario ICS
 */
import React, { useState, useEffect, useCallback } from 'react';
import type { ReactNode } from 'react';
import { ICSCalendarContext } from './ICSCalendarContext';
import type { ICSCalendarContextType } from './ICSCalendarContext';
import type { ChichiCalendarEvent, CalendarState, ICSCalendarConfig } from '../types/icsCalendar';
import { ICSCalendarService } from '../services/icsCalendar.service';
import { environment } from '../core/config/environment';

interface ICSCalendarProviderProps {
  children: ReactNode;
  defaultFeedUrl?: string;
}

export const ICSCalendarProvider: React.FC<ICSCalendarProviderProps> = ({ 
  children, 
  defaultFeedUrl 
}) => {
  // Estado del calendario
  const [state, setState] = useState<CalendarState>({
    events: [],
    loading: false,
    error: null,
    feedUrl: defaultFeedUrl || environment.calendar.defaultIcsUrl,
    lastFetchTime: undefined
  });

  // Servicio de calendario (instancia única)
  const [calendarService, setCalendarService] = useState<ICSCalendarService | null>(null);

  // Inicializar servicio cuando se configure la URL
  useEffect(() => {
    if (state.feedUrl) {
      const config: ICSCalendarConfig = {
        feedUrl: state.feedUrl,
        refreshIntervalMinutes: environment.calendar.refreshInterval,
        timezone: 'America/Mexico_City'
      };
      
      const service = new ICSCalendarService(config);
      setCalendarService(service);
    } else {
      setCalendarService(null);
    }
  }, [state.feedUrl]);

  /**
   * Configura la URL del feed ICS
   */
  const setFeedUrl = useCallback((url: string) => {
    setState(prev => ({
      ...prev,
      feedUrl: url,
      error: null
    }));
  }, []);

  /**
   * Refresca los eventos del calendario
   */
  const refreshEvents = useCallback(async () => {
    if (!calendarService) {
      setState(prev => ({
        ...prev,
        error: 'No se ha configurado el calendario'
      }));
      return;
    }

    setState(prev => ({
      ...prev,
      loading: true,
      error: null
    }));

    try {
      const events = await calendarService.fetchEvents();
      setState(prev => ({
        ...prev,
        events,
        loading: false,
        lastFetchTime: new Date()
      }));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Error desconocido';
      setState(prev => ({
        ...prev,
        loading: false,
        error: errorMessage
      }));
    }
  }, [calendarService]);

  /**
   * Obtiene eventos de hoy
   */
  const getTodayEvents = useCallback(async (): Promise<ChichiCalendarEvent[]> => {
    if (!calendarService) {
      throw new Error('No se ha configurado el calendario');
    }

    try {
      return await calendarService.getTodayEvents();
    } catch (error) {
      console.error('Error obteniendo eventos de hoy:', error);
      throw error;
    }
  }, [calendarService]);

  /**
   * Obtiene eventos para una fecha específica
   */
  const getEventsForDate = useCallback(async (date: string): Promise<ChichiCalendarEvent[]> => {
    if (!calendarService) {
      throw new Error('No se ha configurado el calendario');
    }

    try {
      return await calendarService.fetchEvents({ date });
    } catch (error) {
      console.error(`Error obteniendo eventos para ${date}:`, error);
      throw error;
    }
  }, [calendarService]);

  /**
   * Marca un evento como completado
   */
  const markEventCompleted = useCallback((eventId: string) => {
    if (!calendarService) return;

    setState(prev => ({
      ...prev,
      events: calendarService.markEventCompleted(eventId, prev.events)
    }));
  }, [calendarService]);

  /**
   * Marca un evento como no completado
   */
  const markEventIncomplete = useCallback((eventId: string) => {
    if (!calendarService) return;

    setState(prev => ({
      ...prev,
      events: calendarService.markEventIncomplete(eventId, prev.events)
    }));
  }, [calendarService]);

  // Valor del contexto
  const contextValue: ICSCalendarContextType = {
    state,
    setFeedUrl,
    refreshEvents,
    getTodayEvents,
    getEventsForDate,
    markEventCompleted,
    markEventIncomplete,
    isConfigured: !!state.feedUrl && !!calendarService,
    feedUrl: state.feedUrl
  };

  return (
    <ICSCalendarContext.Provider value={contextValue}>
      {children}
    </ICSCalendarContext.Provider>
  );
};