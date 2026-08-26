import { pool } from '../services/database.js';

/**
 * Actualiza current_streak/best_streak al completar una tarea.
 * Streak = días consecutivos con al menos una tarea completada.
 * Un solo UPDATE atómico (upsert): sin lectura previa, sin race entre
 * requests concurrentes. Se apoya en el orden de evaluación izquierda→derecha
 * de MySQL/MariaDB dentro de un mismo SET (current_streak ya recalculado
 * está visible para la expresión de best_streak que le sigue).
 */
export async function bumpStreakOnTaskComplete(childId: number): Promise<void> {
  await pool.execute(
    `INSERT INTO child_stats (child_id, current_streak, best_streak, last_activity_date)
     VALUES (?, 1, 1, CURDATE())
     ON DUPLICATE KEY UPDATE
       current_streak = CASE
         WHEN last_activity_date = CURDATE() THEN current_streak
         WHEN last_activity_date = CURDATE() - INTERVAL 1 DAY THEN current_streak + 1
         ELSE 1
       END,
       best_streak = GREATEST(best_streak, current_streak),
       last_activity_date = CURDATE()`,
    [childId]
  );
}
