import { Router, Request, Response } from 'express';
import {
  TABLES,
  sumField,
  pool,
  type ActivityLog as ActivityLog
} from '../services/database.js';
import { batchQueue } from '../utils/batchQueue.js';
import { getNowUTC } from '../utils/dateUtils.js';
import { localCalendarDay } from '../services/rewardPrerequisites.js';
import { validateBody, schemas } from '../middleware/validation.js';
import { toSnakeCase } from '../utils/mappers.js';
import { bumpStreakOnTaskComplete } from '../utils/streak.js';
import {
  awardConsistencyBonus,
  getTodayBonusTotal,
  reverseTodayBonus,
} from '../services/consistencyService.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';

const router = Router();

const DEFAULT_PROGRESS_LIMIT = 200;
const MAX_PROGRESS_LIMIT = 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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

    // SECURITY: never trust a client-supplied coin value for what gets written
    // to activity_log (the sole source of truth for balance) — always look up
    // the task's real coins from the DB, scoped to this child, so a forged
    // request body can't mint arbitrary coins.
    const [taskRows] = await pool.execute(
      `SELECT coins, days_of_week FROM tasks WHERE id = ? AND child_id = ?`,
      [taskId, childId]
    ) as any[];
    const task = (taskRows as any[])[0];
    if (!task) {
      return apiError(res, 404, ERROR_CODES.TASK_NOT_FOUND, 'Esa tarea no existe.');
    }
    const coins = Number(task.coins);

    const now = getNowUTC();

    // Create activity log entry (using mappers)
    const activityData = toSnakeCase({
      type: 'task',
      action: 'complete',
      taskId,
      taskName,
      coinsChange: coins,
      difficultyFeedback: difficultyFeedback || undefined,
      timestamp: now,
      createdAt: now
    });

    await batchQueue.addCreate<ActivityLog>(TABLES.ACTIVITY_LOG, activityData, childId);
    // NOTE: activity_log is the single source of truth for coins.
    // No write to user_stats — balance is always SUM(coins_change) from activity_log.

    try {
      await bumpStreakOnTaskComplete(childId);
    } catch (streakErr) {
      // Non-fatal — la tarea ya quedó registrada, el streak es un extra
      console.warn('[Streak] No se pudo actualizar el streak:', streakErr);
    }

    // Bonus por constancia — se paga EN EL ACTO, en la misma respuesta, para
    // que el extra llegue junto con la conducta que lo produjo. Nunca lanza.
    const bonus = await awardConsistencyBonus({
      childId,
      taskId,
      taskName,
      daysOfWeek: task.days_of_week ?? null,
    });

    console.log('✅ Task completed');
    res.json({
      coins,
      difficultyFeedback,
      consistencyBonus: bonus.bonusCoins,
      consistencyLabel: bonus.label,
      consistencyRatio: bonus.ratio
    });
  } catch (error) {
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

    // Never derive a reversal from tasks.coins: prices can change after
    // the original completion (e.g. lunch 25 -> 5). Read the actual ledger
    // credit for this task on the same Dominican local day instead.
    const [taskRows] = await pool.execute(
      'SELECT id FROM tasks WHERE id = ? AND child_id = ? LIMIT 1',
      [taskId, childId]
    ) as any[];
    if (!(taskRows as any[]).length) {
      return apiError(res, 404, ERROR_CODES.TASK_NOT_FOUND, 'Esa tarea no existe.');
    }

    const now = getNowUTC();
    const { startUtc, endUtc } = localCalendarDay(new Date(now));
    const [previousRows] = await pool.execute(
      `SELECT action, coins_change FROM activity_log
        WHERE child_id=? AND task_id=? AND type='task'
          AND action IN ('complete','uncomplete')
          AND timestamp >= ? AND timestamp < ? AND timestamp <= ?
        ORDER BY timestamp DESC, id DESC LIMIT 1`,
      [childId, taskId, startUtc, endUtc, now.slice(0, 19).replace('T', ' ')]
    ) as any[];
    const latest = (previousRows as Array<{ action: string; coins_change: number }>)[0];
    if (!latest || latest.action !== 'complete') {
      return apiError(res, 409, ERROR_CODES.MISSING_REQUIRED_FIELDS,
        'Esta actividad no está completada hoy.');
    }
    const coins = Number(latest.coins_change);
    if (!Number.isFinite(coins) || coins < 0) {
      return apiError(res, 409, ERROR_CODES.MISSING_REQUIRED_FIELDS,
        'El crédito original de esta actividad no es válido.');
    }

    // Descompletar también revierte el bonus por constancia que esa
    // completación haya pagado hoy — si no, quedaría cobrado sin la tarea
    // que lo justificaba. Entra en el guard de saldo para que la resta
    // combinada tampoco pueda dejar el balance en negativo.
    const bonusHoy = await getTodayBonusTotal(childId, taskId);
    const totalARestar = coins + bonusHoy;

    // Guard: only allow uncomplete if balance won't go negative
    const currentBalance = await sumField(TABLES.ACTIVITY_LOG, 'coins_change', { child_id: childId });
    if (currentBalance < totalARestar) {
      return apiError(
        res, 400, ERROR_CODES.INSUFFICIENT_BALANCE,
        'No tienes saldo suficiente para descompletar esta tarea.',
        { balance: currentBalance, required: totalARestar }
      );
    }

    const bonusRevertido = await reverseTodayBonus(childId, taskId);

    // Create activity log entry (using mappers)
    const activityData = toSnakeCase({
      type: 'task',
      action: 'uncomplete',
      taskId,
      taskName,
      coinsChange: -coins,
      timestamp: now,
      createdAt: now
    });

    await batchQueue.addCreate<ActivityLog>(TABLES.ACTIVITY_LOG, activityData, childId);
    // NOTE: activity_log is the single source of truth for coins.

    console.log('✅ Task uncompleted');
    res.json({
      coins: -coins,
      consistencyBonusReverted: bonusRevertido
    });
  } catch (error) {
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

    const whereParts: string[] = ['child_id = ?', "type = 'task'"];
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
       ORDER BY timestamp DESC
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
