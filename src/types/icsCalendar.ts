/**
 * ICS Calendar Types
 * Tipos de datos para la integración con feeds ICS públicos
 */

export interface ICSEvent {
  uid: string;
  summary: string; // Título del evento
  description?: string;
  dtstart: string; // Fecha/hora inicio en formato ISO o YYYYMMDD
  dtend: string; // Fecha/hora fin en formato ISO o YYYYMMDD
  location?: string;
  rrule?: string; // Regla de recurrencia
  status?: 'CONFIRMED' | 'TENTATIVE' | 'CANCELLED';
  categories?: string[]; // Categorías del evento
  url?: string;
}

// Evento transformado para nuestro sistema de rutinas
export interface ChichiCalendarEvent {
  id: string;
  name: string;
  description?: string;
  startTime: string; // HH:MM format
  endTime: string; // HH:MM format
  date: string; // YYYY-MM-DD format
  startAt?: string; // ISO instant, including UTC offset (serialized as UTC)
  endAt?: string;
  allDay?: boolean;
  category: 'higiene' | 'orden' | 'responsabilidad' | 'creatividad' | 'ejercicio' | 'otro';
  location?: string;
  emoji?: string;
  coins?: number; // Recompensa asignada basada en categoría
  isCompleted?: boolean;
  originalEventId: string; // UID del evento ICS original
  recurrence?: boolean; // Si es parte de una serie recurrente
}

// Configuración del feed ICS
export interface ICSCalendarConfig {
  feedUrl: string;
  refreshIntervalMinutes?: number;
  timezone?: string;
  maxEventsPerDay?: number;
  includeCategories?: string[]; // Solo eventos de estas categorías
  excludeCategories?: string[]; // Excluir eventos de estas categorías
}

// Estado del servicio de calendario
export interface CalendarState {
  events: ChichiCalendarEvent[];
  lastFetchTime?: Date;
  loading: boolean;
  error: string | null;
  feedUrl?: string;
}

// Filtros para obtener eventos
export interface CalendarEventFilter {
  date?: string; // YYYY-MM-DD - eventos de un día específico
  startDate?: string; // YYYY-MM-DD - desde esta fecha
  endDate?: string; // YYYY-MM-DD - hasta esta fecha
  category?: string; // Filtrar por categoría
  completed?: boolean; // Filtrar por estado de completado
}

// Mapeo de palabras clave a categorías y emojis
export interface CategoryMapping {
  keywords: string[];
  category: ChichiCalendarEvent['category'];
  emoji: string;
  coins: number;
}
