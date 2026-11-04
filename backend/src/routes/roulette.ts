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
import { pool, TABLES, sumField, type ActivityLog } from '../services/database.js';
import { batchQueue } from '../utils/batchQueue.js';
import { getNowUTC, getTodayUTC } from '../utils/dateUtils.js';
import { validateBody } from '../middleware/validation.js';
import { toSnakeCase } from '../utils/mappers.js';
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

async function getTodayEntry(childId: number, date: string): Promise<DailyRouletteRow | null> {
  const [rows] = await pool.execute(
    `SELECT id, child_id, task_id, DATE_FORMAT(date, '%Y-%m-%d') AS date,
            spun_at, completed_at, multiplier
       FROM daily_roulette
      WHERE child_id = ? AND date = ?
      LIMIT 1`,
    [childId, date]
  );
  const list = rows as DailyRouletteRow[];
  return list.length > 0 ? list[0] : null;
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
    const today = getTodayUTC();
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
    const today = getTodayUTC();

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
              AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
          )
        ORDER BY RAND()
        LIMIT 1`,
      [childId, childId]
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

/**
 * POST /api/roulette/complete
 * Completes the chosen task with the daily multiplier applied to coins.
 */
router.post('/complete', strictLimiter, validateBody(completeRouletteSchema), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const today = getTodayUTC();
    const { taskId, taskName, difficultyFeedback } = req.body as {
      taskId: string;
      taskName: string;
      difficultyFeedback?: string;
    };

    const entry = await getTodayEntry(childId, today);
    if (!entry) {
      return apiError(res, 400, ERROR_CODES.ROULETTE_NOT_SPUN, 'Todavía no has girado la ruleta hoy.', { date: today });
    }
    if (entry.task_id !== taskId) {
      return apiError(res, 400, ERROR_CODES.ROULETTE_TASK_MISMATCH, 'Esta no es la tarea elegida por la ruleta.', { expectedTaskId: entry.task_id });
    }
    if (entry.completed_at) {
      return apiError(res, 409, ERROR_CODES.ROULETTE_ALREADY_COMPLETED, 'Ya conseguiste el bonus de la ruleta hoy.');
    }

    // SECURITY: never trust a client-supplied coin value — look up the task's
    // real base coins from the DB, scoped to this child, before multiplying.
    const [taskRows] = await pool.execute(
      `SELECT coins FROM tasks WHERE id = ? AND child_id = ?`,
      [taskId, childId]
    ) as any[];
    const task = (taskRows as any[])[0];
    if (!task) {
      return apiError(res, 404, ERROR_CODES.TASK_NOT_FOUND, 'Esa tarea no existe.');
    }
    const coins = Number(task.coins);

    const multiplier = entry.multiplier || DEFAULT_MULTIPLIER;
    const totalCoins = coins * multiplier;
    const now = getNowUTC();

    // Log the activity with bonus coins
    const activityData = toSnakeCase({
      type: 'task',
      action: 'complete',
      taskId,
      taskName,
      coinsChange: totalCoins,
      difficultyFeedback: difficultyFeedback || undefined,
      timestamp: now,
      createdAt: now,
    });
    await batchQueue.addCreate<ActivityLog>(TABLES.ACTIVITY_LOG, activityData, childId);

    // Mark roulette as completed
    await pool.execute(
      `UPDATE daily_roulette SET completed_at = UTC_TIMESTAMP() WHERE id = ?`,
      [entry.id]
    );

    try {
      await bumpStreakOnTaskComplete(childId);
    } catch (streakErr) {
      // Non-fatal — la tarea ya quedó registrada, el streak es un extra
      logger.warn('[Streak] No se pudo actualizar el streak:', streakErr);
    }

    // Read fresh balance for response (best-effort)
    let coinsRemaining: number | undefined;
    try {
      coinsRemaining = await sumField(TABLES.ACTIVITY_LOG, 'coins_change', { child_id: childId });
    } catch {
      coinsRemaining = undefined;
    }

    res.json({
      coins: totalCoins,
      multiplier,
      coinsRemaining,
    });
  } catch (error) {
    internalError(res, 'Error completing roulette task', error);
  }
});

export default router;
