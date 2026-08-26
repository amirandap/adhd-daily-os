/**
 * Utilidades de calendario para los días programados de una tarea.
 *
 * Formato de `tasks.days_of_week`: '1,2,3,4,5,6,7' con 1=Lunes … 7=Domingo
 * (el mismo convenio que usa el frontend). NULL o vacío = todos los días.
 *
 * OJO con `Date.getDay()`: devuelve 0 para domingo, no 7. La conversión vive
 * en un solo lugar (`isScheduledOn`) a propósito — duplicarla es cómo se
 * cuelan los bugs de "las tareas de domingo no cuentan".
 *
 * Todas las funciones aceptan `today` explícito para que sean testeables sin
 * depender del día en que se ejecutan.
 */

/** Fecha en formato YYYY-MM-DD usando la zona horaria LOCAL del servidor. */
export function toISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** ¿La tarea está programada para ese día de la semana? */
export function isScheduledOn(daysOfWeek: string | null | undefined, date: Date): boolean {
  if (!daysOfWeek || daysOfWeek.trim() === '') return true;

  const scheduled = new Set(
    daysOfWeek.split(',').map(day => parseInt(day.trim(), 10))
  );

  // getDay(): 0=domingo → convertir al formato 1=lunes … 7=domingo de la app
  const jsDay = date.getDay();
  const appDay = jsDay === 0 ? 7 : jsDay;

  return scheduled.has(appDay);
}

/**
 * Las últimas `windowDays` fechas terminando en `today`, de la más vieja a la
 * más reciente. Se normalizan al mediodía para que un cambio de horario de
 * verano no corra la fecha un día.
 */
export function windowDates(windowDays: number, today: Date = new Date()): Date[] {
  if (windowDays <= 0) return [];

  const base = new Date(
    today.getFullYear(), today.getMonth(), today.getDate(), 12, 0, 0, 0
  );

  return Array.from({ length: windowDays }, (_, index) => {
    const date = new Date(base);
    date.setDate(base.getDate() - (windowDays - 1 - index));
    return date;
  });
}

/**
 * Cuántos días de la ventana coinciden con los días programados de la tarea.
 *
 * Devuelve el conteo REAL — sin forzar un mínimo de 1. `services/consistency.ts`
 * decide con este número si la tarea es demasiado esporádica para dar bonus,
 * y un piso artificial rompería esa decisión. Los callers que lo usen como
 * denominador deben aplicar su propio guard contra el cero.
 */
export function scheduledDaysInWindow(
  daysOfWeek: string | null | undefined,
  windowDays: number,
  today: Date = new Date()
): number {
  return windowDates(windowDays, today)
    .filter(date => isScheduledOn(daysOfWeek, date))
    .length;
}
