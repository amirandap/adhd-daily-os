import { Router, Request, Response } from 'express';
import { TABLES, pool } from '../services/database.js';
import type { PoolConnection } from 'mysql2/promise';
import { getNowUTC } from '../utils/dateUtils.js';
import { getRoutineDayWindow } from '../services/routine.js';
import { getInapplicableTaskIds } from '../services/taskApplicability.js';
import { validateBody, schemas } from '../middleware/validation.js';
import { bumpStreakOnTaskComplete } from '../utils/streak.js';
import { awardConsistencyBonus } from '../services/consistencyService.js';
import { invalidateTableCache } from '../utils/cache.js';
import { ERROR_CODES, apiError, internalError, type ErrorCode } from '../errors.js';

import { logger } from '../utils/logger.js';
const router = Router();

const DEFAULT_PROGRESS_LIMIT = 200;
const MAX_PROGRESS_LIMIT = 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Keep the optional bonus inside the same child's queue as complete/undo.
// The database row lock below also protects the ledger across processes.
const childProgressQueue = new Map<number, Promise<void>>();

async function runExclusiveForChild<T>(childId: number, operation: () => Promise<T>): Promise<T> {
  const previous = childProgressQueue.get(childId) ?? Promise.resolve();
  const result = previous.then(operation);
  const settled = result.then(() => undefined, () => undefined);
  childProgressQueue.set(childId, settled);
  void settled.then(() => {
    if (childProgressQueue.get(childId) === settled) childProgressQueue.delete(childId);
  });
  return result;
}

class ProgressRequestError extends Error {
  constructor(readonly status: number, readonly code: ErrorCode, message: string,
    readonly details?: Record<string, unknown>) {
    super(message);
  }
}

async function mutateChildProgress<T>(
  childId: number,
  operation: (connection: PoolConnection) => Promise<T>
): Promise<T> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // A stable row exists even before the first ledger event. Locking it
    // serializes both complete and undo for every task of the same child.
    await connection.execute('SELECT id FROM children WHERE id = ? FOR UPDATE', [childId]);
    const result = await operation(connection);
    await connection.commit();
    invalidateTableCache(TABLES.ACTIVITY_LOG);
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function latestTaskAction(connection: PoolConnection, childId: number, taskId: string, now: string) {
  const day = await getRoutineDayWindow(childId, new Date(now), connection);
  const [rows] = await connection.execute(
    `SELECT action, coins_change FROM activity_log
      WHERE child_id=? AND task_id=? AND type='task'
        AND action IN ('complete','uncomplete')
        AND timestamp >= ? AND timestamp < ? AND timestamp <= ?
      ORDER BY timestamp DESC, id DESC LIMIT 1`,
    [childId, taskId, day.startUtc, day.endUtc, now.slice(0, 19).replace('T', ' ')]
  );
  return { latest: (rows as Array<{ action: string; coins_change: number }>)[0], day };
}

/** Desplaza una fecha YYYY-MM-DD N días en UTC y devuelve el mismo formato. */
const shiftUTCDate = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

// Handler function for task completion
const completeTaskHandler = async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { taskId, taskName, difficultyFeedback } = req.body;

    await runExclusiveForChild(childId, async () => {
      const { coins, daysOfWeek } = await mutateChildProgress(childId, async connection => {
        // Coins always come from this child's task, never the request body.
        const [taskRows] = await connection.execute(
          'SELECT coins, days_of_week FROM tasks WHERE id = ? AND child_id = ?',
          [taskId, childId]
        );
        const task = (taskRows as Array<{ coins: number; days_of_week?: string | null }>)[0];
        if (!task) throw new ProgressRequestError(404, ERROR_CODES.TASK_NOT_FOUND, 'Esa tarea no existe.');

        const now = getNowUTC();
        if ((await getInapplicableTaskIds(childId, new Date(now))).has(taskId)) {
          throw new ProgressRequestError(409, ERROR_CODES.TASK_NOT_APPLICABLE_TODAY,
            'Esta actividad no corresponde hoy porque no aparece en el calendario.');
        }
        const { latest } = await latestTaskAction(connection, childId, taskId, now);
        if (latest?.action === 'complete') {
          throw new ProgressRequestError(409, ERROR_CODES.MISSING_REQUIRED_FIELDS,
            'Esta actividad ya está completada hoy.');
        }
        const coins = Number(task.coins);
        const sqlNow = now.slice(0, 19).replace('T', ' ');
        await connection.execute(
          `INSERT INTO activity_log
             (child_id, type, action, task_id, task_name, coins_change, difficulty_feedback, timestamp, created_at)
           VALUES (?, 'task', 'complete', ?, ?, ?, ?, ?, ?)`,
          [childId, taskId, taskName, coins, difficultyFeedback || null, sqlNow, sqlNow]
        );
        return { coins, daysOfWeek: task.days_of_week ?? null };
      });

      try {
        await bumpStreakOnTaskComplete(childId);
      } catch (streakErr) {
        // The ledger credit is already committed; a streak is optional.
        logger.warn('[Streak] No se pudo actualizar el streak:', streakErr);
      }
      const bonus = await awardConsistencyBonus({ childId, taskId, taskName, daysOfWeek });
      res.json({
        coins,
        difficultyFeedback,
        consistencyBonus: bonus.bonusCoins,
        consistencyLabel: bonus.label,
        consistencyRatio: bonus.ratio
      });
    });
  } catch (error) {
    if (error instanceof ProgressRequestError) return apiError(res, error.status, error.code, error.message, error.details);
    internalError(res, 'Error completing task in database', error);
  }
};

// POST /api/progress/complete - Mark task as complete
router.post('/complete', validateBody(schemas.completeTask), completeTaskHandler);

// POST /api/progress/uncomplete - Mark task as incomplete
router.post('/uncomplete', validateBody(schemas.uncompleteTask), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { taskId, taskName } = req.body;

    await runExclusiveForChild(childId, async () => {
      const result = await mutateChildProgress(childId, async connection => {
        const [taskRows] = await connection.execute(
          'SELECT id FROM tasks WHERE id = ? AND child_id = ? LIMIT 1',
          [taskId, childId]
        );
        if (!(taskRows as any[]).length) {
          throw new ProgressRequestError(404, ERROR_CODES.TASK_NOT_FOUND, 'Esa tarea no existe.');
        }
        const now = getNowUTC();
        const { latest, day } = await latestTaskAction(connection, childId, taskId, now);
        if (!latest || latest.action !== 'complete') {
          throw new ProgressRequestError(409, ERROR_CODES.MISSING_REQUIRED_FIELDS,
            'Esta actividad no está completada hoy.');
        }
        // Undo the historical credit even if the task's price has changed.
        const coins = Number(latest.coins_change);
        if (!Number.isFinite(coins) || coins < 0) {
          throw new ProgressRequestError(409, ERROR_CODES.MISSING_REQUIRED_FIELDS,
            'El crédito original de esta actividad no es válido.');
        }
        const [bonusRows] = await connection.execute(
          `SELECT COALESCE(SUM(coins_change), 0) AS total FROM activity_log
            WHERE child_id=? AND task_id=? AND action='consistency_bonus'
              AND timestamp >= ? AND timestamp < ?`,
          [childId, taskId, day.startUtc, day.endUtc]
        );
        const bonusCoins = Math.max(0, Number((bonusRows as Array<{ total: number }>)[0]?.total ?? 0));
        const [balanceRows] = await connection.execute(
          'SELECT COALESCE(SUM(coins_change), 0) AS balance FROM activity_log WHERE child_id=?',
          [childId]
        );
        const balance = Number((balanceRows as Array<{ balance: number }>)[0]?.balance ?? 0);
        if (balance < coins + bonusCoins) {
          throw new ProgressRequestError(400, ERROR_CODES.INSUFFICIENT_BALANCE,
            'No tienes saldo suficiente para descompletar esta tarea.',
            { balance, required: coins + bonusCoins });
        }
        if (bonusCoins > 0) {
          // The derived bonus and reversal commit together: a failed insert
          // must not silently remove the bonus from a completed activity.
          await connection.execute(
            `DELETE FROM activity_log WHERE child_id=? AND task_id=?
              AND action='consistency_bonus' AND timestamp >= ? AND timestamp < ?`,
            [childId, taskId, day.startUtc, day.endUtc]
          );
        }
        const sqlNow = now.slice(0, 19).replace('T', ' ');
        await connection.execute(
          `INSERT INTO activity_log
             (child_id, type, action, task_id, task_name, coins_change, timestamp, created_at)
           VALUES (?, 'task', 'uncomplete', ?, ?, ?, ?, ?)`,
          [childId, taskId, taskName, -coins, sqlNow, sqlNow]
        );
        return { coins: -coins, consistencyBonusReverted: bonusCoins };
      });
      res.json(result);
    });
  } catch (error) {
    if (error instanceof ProgressRequestError) return apiError(res, error.status, error.code, error.message, error.details);
    internalError(res, 'Error uncompleting task in database', error);
  }
});

/**
 * GET /api/progress
 *
 * Registros de tipo 'task' del activity_log. Params:
 *   ?date=YYYY-MM-DD — acota a la ventana UTC que puede contener ese día local
 *                      (±1 día, cubre cualquier offset horario del cliente)
 *   ?limit=N         — máximo de filas (default 200, tope 1000)
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { date } = req.query;

    const parsedLimit = parseInt(String(req.query.limit ?? ''), 10);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.min(parsedLimit, MAX_PROGRESS_LIMIT)
      : DEFAULT_PROGRESS_LIMIT;

    const whereParts: string[] = ['child_id = ?', "type = 'task'", "action IN ('complete','uncomplete')"];
    const params: any[] = [childId];

    if (date !== undefined) {
      if (typeof date !== 'string' || !DATE_PATTERN.test(date)) {
        return apiError(res, 400, ERROR_CODES.INVALID_DATE_FORMAT, 'La fecha debe tener el formato YYYY-MM-DD.', { field: 'date' });
      }
      whereParts.push('timestamp >= ?', 'timestamp < ?');
      params.push(`${shiftUTCDate(date, -1)} 00:00:00`, `${shiftUTCDate(date, 2)} 00:00:00`);
    }

    const [rows] = await pool.execute(
      `SELECT id, task_id, action, coins_change, difficulty_feedback, timestamp
       FROM activity_log
       WHERE ${whereParts.join(' AND ')}
       ORDER BY timestamp DESC, id DESC
       LIMIT ?`,
      [...params, limit]
    ) as any[];

    const progress = (rows as any[]).map(r => ({
      id: r.id,
      taskId: r.task_id,
      completed: r.action === 'complete',
      completedAt: r.timestamp,
      coinsEarned: r.coins_change || 0,
      difficultyFeedback: r.difficulty_feedback
    }));

    res.json(progress);
  } catch (error) {
    internalError(res, 'Error fetching progress from database', error);
  }
});

export default router;
