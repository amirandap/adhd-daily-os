/**
 * ICS Calendar Context
 * Contexto React para gestionar el estado del calendario ICS
 */
import { createContext } from 'react';
import type { ChichiCalendarEvent, CalendarState } from '../types/icsCalendar';

export interface ICSCalendarContextType {
  // Estado del calendario
  state: CalendarState;
  
  // Acciones
  setFeedUrl: (url: string) => Promise<void>;
  /** Borra la URL guardada en el servidor para este perfil. */
  disconnectCalendar: () => Promise<void>;
  importCalendar: (text: string) => Promise<void>;
  refreshEvents: () => Promise<void>;
  getTodayEvents: () => Promise<ChichiCalendarEvent[]>;
  getEventsForDate: (date: string) => Promise<ChichiCalendarEvent[]>;
  markEventCompleted: (eventId: string) => void;
  markEventIncomplete: (eventId: string) => void;
  
  // Configuración
  isConfigured: boolean;
  feedUrl?: string;
  sourceMode: 'feed' | 'file' | 'server' | 'none';
}

export const ICSCalendarContext = createContext<ICSCalendarContextType | null>(null);
