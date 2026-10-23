/** Shared wire contract for /api/routine; revision protects concurrent edits. */
export interface RoutineCalendarLink {
  uid: string;
  title: string;
  anchor: 'start' | 'end';
  offsetMinutes: number;
  /**
   * Si el calendario cargó bien y ese día no hay evento (cancelado o movido a otro día):
   * 'fallback' (por defecto) usa el horario fijo del bloque; 'skip' omite el paso ese día.
   */
  onMissing?: 'fallback' | 'skip';
}

export interface RoutineBlock {
  id: string;
  /** 'shop' ofrece premios, 'incentive' ofrece tareas de incentivo; ambos por categorías. */
  kind: 'task' | 'shop' | 'incentive';
  title: string;
  taskId?: string;
  categoryIds?: string[];
  /** ISO weekdays: Monday=1, Sunday=7. */
  daysOfWeek: number[];
  /** Fixed daily window; also fallback when an iCalendar event is unavailable. */
  startTime: string;
  endTime: string;
  calendarLink?: RoutineCalendarLink;
  /** Solo 'incentive': se abre antes de su hora si ya se completaron las tareas anteriores de la ruta. */
  earlyUnlock?: boolean;
}

export interface RoutineSchedule {
  enabled: boolean;
  name: string;
  timeZone: string;
  revision: number;
  blocks: RoutineBlock[];
}

export interface RoutineShopAccess {
  blockId: string;
  categoryIds: string[];
  startTime: string;
  endTime: string;
}

export interface RoutineState {
  childId: number;
  schedule: RoutineSchedule | null;
  date: string;
  completedTaskIds: string[];
  completedBlockIds: string[];
  shopAccess: RoutineShopAccess[];
}
