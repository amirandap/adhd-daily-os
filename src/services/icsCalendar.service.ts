/**
 * ICS Calendar Service
 * Servicio para leer y parsear feeds ICS públicos de calendarios
 */
import type { 
  ICSEvent, 
  ChichiCalendarEvent, 
  ICSCalendarConfig, 
  CalendarEventFilter,
  CategoryMapping 
} from '../types/icsCalendar';

class ICSCalendarService {
  private config: ICSCalendarConfig;
  private categoryMappings: CategoryMapping[] = [
    {
      keywords: ['ducha', 'baño', 'dientes', 'cepillar', 'lavarse', 'higiene', 'aseo'],
      category: 'higiene',
      emoji: '🦷',
      coins: 2
    },
    {
      keywords: ['ordenar', 'recoger', 'guardar', 'limpiar', 'organizar', 'cuarto'],
      category: 'orden',
      emoji: '🧹',
      coins: 2
    },
    {
      keywords: ['perro', 'mascota', 'dar comida', 'pasear', 'responsabilidad', 'tarea'],
      category: 'responsabilidad',
      emoji: '🐕',
      coins: 3
    },
    {
      keywords: ['dibujar', 'pintar', 'crear', 'manualidad', 'arte', 'creatividad'],
      category: 'creatividad',
      emoji: '🎨',
      coins: 2
    },
    {
      keywords: ['ejercicio', 'deporte', 'correr', 'bicicleta', 'jugar', 'actividad física'],
      category: 'ejercicio',
      emoji: '🏃',
      coins: 3
    }
  ];

  constructor(config: ICSCalendarConfig) {
    this.config = {
      refreshIntervalMinutes: 30,
      timezone: 'America/Mexico_City',
      maxEventsPerDay: 20,
      ...config
    };
  }

  /**
   * Actualiza la configuración del servicio
   */
  updateConfig(newConfig: Partial<ICSCalendarConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  /**
   * Obtiene la URL del feed configurada
   */
  getFeedUrl(): string | undefined {
    return this.config.feedUrl;
  }

  /**
   * Obtiene eventos del feed ICS
   */
  async fetchEvents(filter?: CalendarEventFilter): Promise<ChichiCalendarEvent[]> {
    if (!this.config.feedUrl) {
      throw new Error('No se ha configurado una URL de feed ICS');
    }

    try {
      console.warn('🔄 Obteniendo eventos del calendario:', this.config.feedUrl);
      
      const response = await fetch(this.config.feedUrl, {
        headers: {
          'Accept': 'text/calendar',
          'User-Agent': 'ChichiRutinas/1.0'
        }
      });

      if (!response.ok) {
        throw new Error(`Error al obtener el feed ICS: ${response.status} ${response.statusText}`);
      }

      const icsText = await response.text();
      const parsedEvents = this.parseICS(icsText);
      const transformedEvents = parsedEvents.map(event => this.transformToChichiEvent(event));
      
      // Aplicar filtros si se proporcionan
      let filteredEvents = transformedEvents;
      if (filter) {
        filteredEvents = this.applyFilters(transformedEvents, filter);
      }

      console.warn(`✅ Obtenidos ${filteredEvents.length} eventos del calendario`);
      return filteredEvents;
    } catch (error) {
      console.error('❌ Error al obtener eventos del calendario:', error);
      throw error;
    }
  }

  /**
   * Parsea contenido ICS y extrae eventos
   */
  private parseICS(icsContent: string): ICSEvent[] {
    const events: ICSEvent[] = [];
    const lines = icsContent.split('\n').map(line => line.trim());
    
    let currentEvent: Partial<ICSEvent> | null = null;
    let multiLineValue = '';
    let multiLineKey = '';

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Manejar líneas que continúan (empiezan con espacio o tab)
      if (line.startsWith(' ') || line.startsWith('\t')) {
        multiLineValue += line.substring(1);
        continue;
      }

      // Si había una línea múltiple pendiente, procesarla
      if (multiLineKey && multiLineValue) {
        this.processICSLine(currentEvent, multiLineKey, multiLineValue);
        multiLineKey = '';
        multiLineValue = '';
      }

      // Empezar nuevo evento
      if (line === 'BEGIN:VEVENT') {
        currentEvent = {};
        continue;
      }

      // Terminar evento actual
      if (line === 'END:VEVENT' && currentEvent) {
        if (this.isValidEvent(currentEvent)) {
          events.push(currentEvent as ICSEvent);
        }
        currentEvent = null;
        continue;
      }

      // Procesar propiedades del evento
      if (currentEvent && line.includes(':')) {
        const colonIndex = line.indexOf(':');
        const key = line.substring(0, colonIndex);
        const value = line.substring(colonIndex + 1);

        // Si el valor parece continuar en la siguiente línea
        if (value && !this.isCompleteValue(value)) {
          multiLineKey = key;
          multiLineValue = value;
        } else {
          this.processICSLine(currentEvent, key, value);
        }
      }
    }

    return events;
  }

  /**
   * Procesa una línea del ICS y actualiza el evento
   */
  private processICSLine(event: Partial<ICSEvent> | null, key: string, value: string): void {
    if (!event) return;

    // Remover parámetros del key (ej: DTSTART;TZID=America/Mexico_City -> DTSTART)
    const baseKey = key.split(';')[0];

    switch (baseKey) {
      case 'UID':
        event.uid = value;
        break;
      case 'SUMMARY':
        event.summary = this.unescapeValue(value);
        break;
      case 'DESCRIPTION':
        event.description = this.unescapeValue(value);
        break;
      case 'DTSTART':
        event.dtstart = this.parseDateTime(value);
        break;
      case 'DTEND':
        event.dtend = this.parseDateTime(value);
        break;
      case 'LOCATION':
        event.location = this.unescapeValue(value);
        break;
      case 'STATUS':
        event.status = value as ICSEvent['status'];
        break;
      case 'CATEGORIES':
        event.categories = value.split(',').map(cat => cat.trim());
        break;
      case 'URL':
        event.url = value;
        break;
      case 'RRULE':
        event.rrule = value;
        break;
    }
  }

  /**
   * Verifica si un valor está completo o continúa en la siguiente línea
   */
  private isCompleteValue(value: string): boolean {
    // En ICS, las líneas muy largas se dividen y continúan con espacio
    // Esto es una heurística simple
    return value.length < 200;
  }

  /**
   * Verifica si un evento tiene los campos mínimos requeridos
   */
  private isValidEvent(event: Partial<ICSEvent>): event is ICSEvent {
    return !!(event.uid && event.summary && event.dtstart && event.dtend);
  }

  /**
   * Convierte fecha/hora ICS a formato ISO
   */
  private parseDateTime(dateTimeStr: string): string {
    // Formato: YYYYMMDDTHHMMSSZ o YYYYMMDD
    if (dateTimeStr.includes('T')) {
      // Con hora
      const date = dateTimeStr.replace(/[TZ]/g, '');
      const year = date.substring(0, 4);
      const month = date.substring(4, 6);
      const day = date.substring(6, 8);
      const hour = date.substring(8, 10) || '00';
      const minute = date.substring(10, 12) || '00';
      const second = date.substring(12, 14) || '00';
      
      return `${year}-${month}-${day}T${hour}:${minute}:${second}`;
    } else {
      // Solo fecha
      const year = dateTimeStr.substring(0, 4);
      const month = dateTimeStr.substring(4, 6);
      const day = dateTimeStr.substring(6, 8);
      
      return `${year}-${month}-${day}`;
    }
  }

  /**
   * Desescapa valores ICS (quita escape characters)
   */
  private unescapeValue(value: string): string {
    return value
      .replace(/\\n/g, '\n')
      .replace(/\\,/g, ',')
      .replace(/\\;/g, ';')
      .replace(/\\\\/g, '\\');
  }

  /**
   * Transforma un evento ICS a formato ChichiCalendarEvent
   */
  private transformToChichiEvent(icsEvent: ICSEvent): ChichiCalendarEvent {
    const startDate = new Date(icsEvent.dtstart);
    const endDate = new Date(icsEvent.dtend);
    
    // Extraer fecha y horas
    const date = startDate.toISOString().split('T')[0];
    const startTime = startDate.toTimeString().substring(0, 5); // HH:MM
    const endTime = endDate.toTimeString().substring(0, 5); // HH:MM

    // Determinar categoría basada en el título y descripción
    const categoryMapping = this.determineCategoryFromText(
      `${icsEvent.summary} ${icsEvent.description || ''}`
    );

    return {
      id: `ics_${icsEvent.uid}_${date}`,
      name: icsEvent.summary,
      description: icsEvent.description,
      startTime,
      endTime,
      date,
      category: categoryMapping.category,
      location: icsEvent.location,
      emoji: categoryMapping.emoji,
      coins: categoryMapping.coins,
      isCompleted: false,
      originalEventId: icsEvent.uid,
      recurrence: !!icsEvent.rrule
    };
  }

  /**
   * Determina la categoría de un evento basado en su texto
   */
  private determineCategoryFromText(text: string): CategoryMapping {
    const lowercaseText = text.toLowerCase();
    
    for (const mapping of this.categoryMappings) {
      for (const keyword of mapping.keywords) {
        if (lowercaseText.includes(keyword)) {
          return mapping;
        }
      }
    }

    // Categoría por defecto
    return {
      keywords: [],
      category: 'otro',
      emoji: '📅',
      coins: 1
    };
  }

  /**
   * Aplica filtros a una lista de eventos
   */
  private applyFilters(events: ChichiCalendarEvent[], filter: CalendarEventFilter): ChichiCalendarEvent[] {
    return events.filter(event => {
      // Filtro por fecha específica
      if (filter.date && event.date !== filter.date) {
        return false;
      }

      // Filtro por rango de fechas
      if (filter.startDate && event.date < filter.startDate) {
        return false;
      }
      if (filter.endDate && event.date > filter.endDate) {
        return false;
      }

      // Filtro por categoría
      if (filter.category && event.category !== filter.category) {
        return false;
      }

      // Filtro por estado de completado
      if (filter.completed !== undefined && event.isCompleted !== filter.completed) {
        return false;
      }

      return true;
    });
  }

  /**
   * Obtiene eventos de hoy
   */
  async getTodayEvents(): Promise<ChichiCalendarEvent[]> {
    const today = new Date().toISOString().split('T')[0];
    return this.fetchEvents({ date: today });
  }

  /**
   * Obtiene eventos de una semana
   */
  async getWeekEvents(startDate?: string): Promise<ChichiCalendarEvent[]> {
    const start = startDate || new Date().toISOString().split('T')[0];
    const endDateObj = new Date(start);
    endDateObj.setDate(endDateObj.getDate() + 6);
    const end = endDateObj.toISOString().split('T')[0];

    return this.fetchEvents({ startDate: start, endDate: end });
  }

  /**
   * Marca un evento como completado
   */
  markEventCompleted(eventId: string, events: ChichiCalendarEvent[]): ChichiCalendarEvent[] {
    return events.map(event => 
      event.id === eventId 
        ? { ...event, isCompleted: true }
        : event
    );
  }

  /**
   * Desmarca un evento como no completado
   */
  markEventIncomplete(eventId: string, events: ChichiCalendarEvent[]): ChichiCalendarEvent[] {
    return events.map(event => 
      event.id === eventId 
        ? { ...event, isCompleted: false }
        : event
    );
  }
}

export { ICSCalendarService };