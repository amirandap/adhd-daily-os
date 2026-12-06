import type { ConsistencyDay } from '../models/interfaces';

/**
 * Mensaje para Chichi sobre su constancia. Siempre neutro y hacia adelante:
 * un día perdido no se nombra ("perdiste", contadores rotos); se invita a
 * empezar de nuevo hoy.
 *
 * @param today fecha local YYYY-MM-DD
 */
export function consistencyMessage(days: readonly ConsistencyDay[], today: string): string | null {
  const scheduled = days.filter(d => d.scheduled && d.date <= today);
  if (scheduled.length === 0) return null;

  const done = scheduled.filter(d => d.completed).length;
  const lastBeforeToday = [...scheduled].reverse().find(d => d.date < today);
  const missedLast = !!lastBeforeToday && !lastBeforeToday.completed;

  if (done === 0 || missedLast) return 'Hoy empieza una nueva racha';
  return `Llevas ${done} de ${scheduled.length} días`;
}
