/**
 * Daily Roulette routes
 *
 * One incentive task is randomly selected per child per day. If the child
 * completes that task that same day, they earn coins × multiplier (default 3×)
 * instead of the normal value.
 *
 * Endpoints:
 *   GET  /api/roulette/today     → current state for today (404 if not spun)
 *   POST /api/roulette/spin      → spin the roulette (idempotent for the day)
 *   POST /api/roulette/complete  → complete the chosen task with bonus
 */
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import type { PoolConnection } from 'mysql2/promise';
import { pool, TABLES } from '../services/database.js';
import { getRoutineDayWindow } from '../services/routine.js';
import { getBalance, toSqlUtc, withChildLock } from '../services/childBalance.js';
import { invalidateTableCache } from '../utils/cache.js';
import { validateBody } from '../middleware/validation.js';
import { bumpStreakOnTaskComplete } from '../utils/streak.js';
import { strictLimiter } from '../middleware/rateLimiters.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';

import { logger } from '../utils/logger.js';
const router = Router();

const DEFAULT_MULTIPLIER = 3;

interface DailyRouletteRow {
  id: number;
  child_id: number;
  task_id: string;
  date: string;          // YYYY-MM-DD
  spun_at: string | null;
  completed_at: string | null;
  multiplier: number;
}

interface RouletteState {
  taskId: string | null;
  date: string;
  spunAt: string | null;
  completedAt: string | null;
  multiplier: number;
}

function rowToState(row: DailyRouletteRow): RouletteState {
  // DATE_FORMAT in the SELECT already returns YYYY-MM-DD as a string.
  return {
    taskId: row.task_id,
    date: row.date,
    spunAt: row.spun_at ? new Date(row.spun_at).toISOString() : null,
    completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
    multiplier: row.multiplier,
  };
}

/** Un `execute` de pool o de conexión (dentro de una transacción hay que usar la conexión). */
type Db = Pick<PoolConnection, 'execute'>;

/**
 * Clave "hoy" de la ruleta: el día LOCAL del niño (el mismo de las tareas), no
 * el día UTC — que rueda a las 20:00 hora de Santo Domingo y rompía la ruleta
 * (y el bonus) por la noche.
 */
async function getRouletteDay(childId: number, db: Db = pool) {
  return getRoutineDayWindow(childId, new Date(), db);
}

const ROULETTE_SELECT = `SELECT id, child_id, task_id, DATE_FORMAT(date, '%Y-%m-%d') AS date,
            spun_at, completed_at, multiplier FROM daily_roulette`;

async function getTodayEntry(
  childId: number, date: string, db: Db = pool, forUpdate = false
): Promise<DailyRouletteRow | null> {
  const lock = forUpdate ? ' FOR UPDATE' : '';
  const [rows] = await db.execute(
    `${ROULETTE_SELECT} WHERE child_id = ? AND date = ? LIMIT 1${lock}`,
    [childId, date]
  );
  const list = rows as DailyRouletteRow[];
  if (list.length > 0) return list[0];

  // Transición UTC -> día local: antes del cambio la fila se guardaba con la
  // fecha UTC. Un giro hecho entre ~20:00 y 24:00 locales quedó con la fecha
  // UTC del día siguiente; se acepta si se giró dentro de la ventana del día
  // local actual. Solo corre al no encontrar la fila (y cuando ambas fechas difieren).
  const utcDate = new Date().toISOString().slice(0, 10);
  if (utcDate === date) return null;
  const window = await getRoutineDayWindow(childId, new Date(), db);
  if (window.date !== date) return null;
  const [legacy] = await db.execute(
    `${ROULETTE_SELECT} WHERE child_id = ? AND date = ? AND spun_at >= ? AND spun_at < ? LIMIT 1${lock}`,
    [childId, utcDate, window.startUtc, window.endUtc]
  );
  const legacyRows = legacy as DailyRouletteRow[];
  return legacyRows.length > 0 ? legacyRows[0] : null;
}

/**
 * GET /api/roulette/today
 * 404 ROULETTE_NOT_SPUN if the roulette has not been spun today. Devolvía
 * `null` con 200, una respuesta que ningún cliente puede tipar como "el
 * recurso no existe" sin inspeccionar el cuerpo.
 */
router.get('/today', async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const today = (await getRouletteDay(childId)).date;
    const entry = await getTodayEntry(childId, today);
    if (!entry) {
      return apiError(res, 404, ERROR_CODES.ROULETTE_NOT_SPUN, 'Todavía no has girado la ruleta hoy.', { date: today });
    }
    return res.json(rowToState(entry));
  } catch (error) {
    internalError(res, 'Error fetching daily roulette', error);
  }
});

/**
 * POST /api/roulette/spin
 * Idempotent: if today's entry already exists it is returned unchanged.
 * Otherwise picks a random active incentive task and persists it.
 */
router.post('/spin', strictLimiter, async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const today = (await getRouletteDay(childId)).date;

    // Idempotency: return existing entry if any
    const existing = await getTodayEntry(childId, today);
    if (existing) {
      return res.json(rowToState(existing));
    }

    // Pick a random incentive task not completed in the last 7 days
    const [taskRows] = await pool.execute(
      `SELECT id FROM tasks
        WHERE child_id = ? AND task_type_id = 'incentivos'
          AND id NOT IN (
            SELECT DISTINCT task_id FROM activity_log
            WHERE child_id = ? AND action = 'complete'
              AND task_id IS NOT NULL
              AND created_at >= ?
          )
        ORDER BY RAND()
        LIMIT 1`,
      [childId, childId, toSqlUtc(new Date(Date.now() - 7 * 86_400_000))]
    );
    const tasks = taskRows as Array<{ id: string }>;

    if (tasks.length === 0) {
      return apiError(res, 404, ERROR_CODES.NO_INCENTIVE_TASKS_AVAILABLE, 'No hay tareas de incentivo disponibles para girar la ruleta.');
    }

    const taskId = tasks[0].id;

    // Insert new entry — UNIQUE(child_id, date) prevents duplicates under races
    try {
      await pool.execute(
        `INSERT INTO daily_roulette (child_id, task_id, date, spun_at, multiplier)
         VALUES (?, ?, ?, UTC_TIMESTAMP(), ?)`,
        [childId, taskId, today, DEFAULT_MULTIPLIER]
      );
    } catch (err: unknown) {
      // Race condition: another request inserted first → return that entry
      if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'ER_DUP_ENTRY') {
        const winner = await getTodayEntry(childId, today);
        if (winner) return res.json(rowToState(winner));
      }
      throw err;
    }

    const created = await getTodayEntry(childId, today);
    if (!created) {
      return internalError(res, 'Error spinning roulette', new Error('Failed to persist roulette spin'));
    }
    return res.json(rowToState(created));
  } catch (error) {
    internalError(res, 'Error spinning roulette', error);
  }
});

const completeRouletteSchema = z.object({
  taskId: z.string().min(1),
  taskName: z.string().min(1),
  difficultyFeedback: z.string().optional(),
});

type CompleteOutcome =
  | { ok: true; coins: number; multiplier: number; coinsRemaining: number }
  | { ok: false; respond: (res: Response) => unknown };

/**
 * POST /api/roulette/complete
 * Completes the chosen task with the daily multiplier applied to coins.
 *
 * Todo corre bajo el lock por niño (el mismo de canjes/castigos/tareas) y en UNA
 * transacción: el bonus se "reclama" primero con un UPDATE condicional
 * (`completed_at IS NULL`), y el crédito se escribe directo en `activity_log`
 * (no por una cola con flush diferido). Si algo falla, el rollback deja el bonus
 * otra vez disponible; si dos requests compiten, solo uno cobra.
 */
router.post('/complete', strictLimiter, validateBody(completeRouletteSchema), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { taskId, taskName, difficultyFeedback } = req.body as {
      taskId: string;
      taskName: string;
      difficultyFeedback?: string;
    };

    const outcome = await withChildLock<CompleteOutcome>(childId, async connection => {
      const day = await getRouletteDay(childId, connection);
      const today = day.date;
      const fail = (respond: (res: Response) => unknown): CompleteOutcome => ({ ok: false, respond });

      const entry = await getTodayEntry(childId, today, connection, true);
      if (!entry) {
        return fail(r => apiError(r, 400, ERROR_CODES.ROULETTE_NOT_SPUN, 'Todavía no has girado la ruleta hoy.', { date: today }));
      }
      if (entry.task_id !== taskId) {
        return fail(r => apiError(r, 400, ERROR_CODES.ROULETTE_TASK_MISMATCH, 'Esta no es la tarea elegida por la ruleta.', { expectedTaskId: entry.task_id }));
      }
      if (entry.completed_at) {
        return fail(r => apiError(r, 409, ERROR_CODES.ROULETTE_ALREADY_COMPLETED, 'Ya conseguiste el bonus de la ruleta hoy.'));
      }

      // SECURITY: never trust a client-supplied coin value — look up the task's
      // real base coins from the DB, scoped to this child, before multiplying.
      const [taskRows] = await connection.execute(
        `SELECT coins FROM tasks WHERE id = ? AND child_id = ?`,
        [taskId, childId]
      );
      const task = (taskRows as Array<{ coins: number | string }>)[0];
      if (!task) {
        return fail(r => apiError(r, 404, ERROR_CODES.TASK_NOT_FOUND, 'Esa tarea no existe.'));
      }
      const coins = Number(task.coins);

      // Si la tarea ya se completó hoy por /progress/complete (1x), el bonus no
      // puede cobrarse además (1x + 3x). Misma definición de "hoy" que progress.
      const [latestRows] = await connection.execute(
        `SELECT action FROM activity_log
          WHERE child_id = ? AND task_id = ? AND type = 'task'
            AND action IN ('complete','uncomplete')
            AND timestamp >= ? AND timestamp < ?
          ORDER BY timestamp DESC, id DESC LIMIT 1`,
        [childId, taskId, day.startUtc, day.endUtc]
      );
      if ((latestRows as Array<{ action: string }>)[0]?.action === 'complete') {
        return fail(r => apiError(r, 409, ERROR_CODES.ROULETTE_ALREADY_COMPLETED, 'Esta actividad ya está completada hoy.'));
      }

      // Reclamo atómico: solo una request puede pasar de NULL a completada.
      const [claim] = await connection.execute(
        `UPDATE daily_roulette SET completed_at = UTC_TIMESTAMP() WHERE id = ? AND completed_at IS NULL`,
        [entry.id]
      );
      if ((claim as { affectedRows: number }).affectedRows !== 1) {
        return fail(r => apiError(r, 409, ERROR_CODES.ROULETTE_ALREADY_COMPLETED, 'Ya conseguiste el bonus de la ruleta hoy.'));
      }

      const multiplier = entry.multiplier || DEFAULT_MULTIPLIER;
      const totalCoins = coins * multiplier;
      const sqlNow = toSqlUtc(new Date());
      await connection.execute(
        `INSERT INTO activity_log
           (child_id, type, action, task_id, task_name, coins_change, difficulty_feedback, timestamp, created_at)
         VALUES (?, 'task', 'complete', ?, ?, ?, ?, ?, ?)`,
        [childId, taskId, taskName, totalCoins, difficultyFeedback || null, sqlNow, sqlNow]
      );

      return { ok: true, coins: totalCoins, multiplier, coinsRemaining: await getBalance(connection, childId) };
    });

    if (!outcome.ok) return outcome.respond(res);
    invalidateTableCache(TABLES.ACTIVITY_LOG);

    try {
      await bumpStreakOnTaskComplete(childId);
    } catch (streakErr) {
      // Non-fatal — la tarea ya quedó registrada, el streak es un extra
      logger.warn('[Streak] No se pudo actualizar el streak:', streakErr);
    }

    res.json({
      coins: outcome.coins,
      multiplier: outcome.multiplier,
      coinsRemaining: outcome.coinsRemaining,
    });
  } catch (error) {
    internalError(res, 'Error completing roulette task', error);
  }
});

export default router;
