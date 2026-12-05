import { pool } from '../services/database.js';
import { getRoutineDayWindow } from '../services/routine.js';

/**
 * ⚠️  DECISIÓN (2026-08-26): esta racha NO se muestra a la niña.
 *
 * La métrica canónica de progreso que ve Chichi es la CONSTANCIA en ventana
 * móvil (`services/consistency.ts` + `ConsistencyStrip`), no los días
 * consecutivos. Motivo: una racha consecutiva se pierde entera al fallar un
 * día, así que su costo de fallar crece con lo bien que venía haciéndolo —
 * funciona como castigo creciente ("no rompas la cadena") en vez de refuerzo
 * positivo. En una niña con TEA/TDAH ese es un modo de falla conocido.
 *
 * Se sigue registrando porque `best_streak` es un dato histórico útil para el
 * panel de papá y el UPDATE es atómico y barato. Si alguien la va a mostrar,
 * que sea en la vista de papá — nunca en la de la niña como contador a
 * defender.
 *
 * Actualiza current_streak/best_streak al completar una tarea.
 * Streak = días consecutivos con al menos una tarea completada.
 * Un solo UPDATE atómico (upsert): sin lectura previa, sin race entre
 * requests concurrentes. Se apoya en el orden de evaluación izquierda→derecha
 * de MySQL/MariaDB dentro de un mismo SET (current_streak ya recalculado
 * está visible para la expresión de best_streak que le sigue).
 */
export async function bumpStreakOnTaskComplete(childId: number): Promise<void> {
  // "Hoy"/"ayer" son días LOCALES de la rutina (ventana de getRoutineDayWindow),
  // no CURDATE() de la BD: en una sesión UTC éste rueda a las 20:00 hora de
  // Santo Domingo y partiría la racha de una tarea hecha de noche.
  const today = (await getRoutineDayWindow(childId)).date;
  const yesterday = shiftDate(today, -1);
  await pool.execute(
    `INSERT INTO child_stats (child_id, current_streak, best_streak, last_activity_date)
     VALUES (?, 1, 1, ?)
     ON DUPLICATE KEY UPDATE
       current_streak = CASE
         WHEN last_activity_date = ? THEN current_streak
         WHEN last_activity_date = ? THEN current_streak + 1
         ELSE 1
       END,
       best_streak = GREATEST(best_streak, current_streak),
       last_activity_date = ?`,
    [childId, today, today, yesterday, today]
  );
}

/** Desplaza una fecha YYYY-MM-DD N días (aritmética de calendario en UTC). */
function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
