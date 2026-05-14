/**
 * useCalendar Hook  
 * Hook de React Query para gestionar el calendario ICS
 */
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../config/queryClient';
import { ICSCalendarService } from '../../services/icsCalendar.service';
import { environment } from '../../core/config/environment';
import type { ICSCalendarConfig } from '../../types/icsCalendar';

// Crear instancia del servicio de calendario
const calendarConfig: ICSCalendarConfig = {
  feedUrl: environment.calendar.defaultIcsUrl,
  refreshIntervalMinutes: environment.calendar.refreshInterval,
  timezone: 'America/Mexico_City'
};

const calendarService = new ICSCalendarService(calendarConfig);

/**
 * Hook para obtener todos los eventos del calendario
 */
export function useCalendarEvents() {
  return useQuery({
    queryKey: queryKeys.calendarEvents,
    queryFn: () => calendarService.fetchEvents(),
    staleTime: 1000 * 60 * 5, // 5 minutos
    refetchInterval: 1000 * 60 * environment.calendar.refreshInterval,
    enabled: !!environment.calendar.defaultIcsUrl,
  });
}

/**
 * Hook para obtener los eventos de hoy
 */
export function useTodayCalendarEvents() {
  return useQuery({
    queryKey: queryKeys.calendarTodayEvents,
    queryFn: () => calendarService.getTodayEvents(),
    staleTime: 1000 * 60, // 1 minuto
    refetchInterval: 1000 * 60 * 2, // Refetch cada 2 minutos
    enabled: !!environment.calendar.defaultIcsUrl,
  });
}

/**
 * Hook para obtener eventos de una fecha específica
 */
export function useCalendarEventsByDate(date: string) {
  return useQuery({
    queryKey: queryKeys.calendarEventsByDate(date),
    queryFn: () => calendarService.fetchEvents({ date }),
    enabled: !!date && !!environment.calendar.defaultIcsUrl,
    staleTime: 1000 * 60 * 5, // 5 minutos
  });
}

/**
 * Hook para verificar si el calendario está configurado
 */
export function useIsCalendarConfigured(): boolean {
  return !!environment.calendar.defaultIcsUrl;
}
