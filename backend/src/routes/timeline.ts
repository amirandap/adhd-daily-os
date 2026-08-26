import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  pool,
  type ActivityLog as ActivityLog
} from '../services/database.js';
import { mapFields } from '../utils/mappers.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';

const router = Router();

const MAX_TIMELINE_LIMIT = 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Desplaza una fecha YYYY-MM-DD N días en UTC y devuelve el mismo formato. */
const shiftUTCDate = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

interface ActivityItem {
  id: number;
  type: string;
  action: string;
  taskName: string | null;
  rewardName: string | null;
  punishmentName: string | null;
  coinsChange: number;
  difficultyFeedback: string | null;
  timestamp: string;
}

/**
 * GET /api/timeline/activity
 *
 * Historial paginado del activity_log. Reemplaza al viejo
 * `GET /api/timeline?mode=history`, donde un query param cambiaba el TIPO de
 * la respuesta (array vs objeto) y el casing de los campos — imposible de
 * tipar en el cliente. Params:
 *   ?type=reward|task  — filtra por tipo de actividad
 *   ?from=YYYY-MM-DD   — inicio del rango, inclusive
 *   ?to=YYYY-MM-DD     — fin del rango, inclusive
 *   ?limit=N           — máximo de filas (default 50, tope 1000)
 *   ?offset=N          — saltar N filas (default 0)
 */
router.get('/activity', async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { from, to, type } = req.query;

    const parsedLimit = parseInt(String(req.query.limit ?? ''), 10);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.min(parsedLimit, MAX_TIMELINE_LIMIT)
      : 50;

    const parsedOffset = parseInt(String(req.query.offset ?? ''), 10);
    const offset = Number.isFinite(parsedOffset) && parsedOffset > 0 ? parsedOffset : 0;

    const whereParts: string[] = ['child_id = ?'];
    const params: any[] = [childId];

    if (type === 'reward') {
      whereParts.push("type = 'reward'");
    } else if (type === 'task') {
      whereParts.push("type = 'task'");
    }

    if (from !== undefined) {
      if (typeof from !== 'string' || !DATE_PATTERN.test(from)) {
        return apiError(res, 400, ERROR_CODES.INVALID_DATE_FORMAT, 'La fecha debe tener el formato YYYY-MM-DD.', { field: 'from' });
      }
      whereParts.push('timestamp >= ?');
      params.push(`${from} 00:00:00`);
    }

    if (to !== undefined) {
      if (typeof to !== 'string' || !DATE_PATTERN.test(to)) {
        return apiError(res, 400, ERROR_CODES.INVALID_DATE_FORMAT, 'La fecha debe tener el formato YYYY-MM-DD.', { field: 'to' });
      }
      whereParts.push('timestamp < ?');
      params.push(`${shiftUTCDate(to, 1)} 00:00:00`);
    }

    const where = 'WHERE ' + whereParts.join(' AND ');

    const [[countRow]] = await pool.execute(
      `SELECT COUNT(*) AS total, SUM(coins_change) AS balance FROM activity_log ${where}`,
      params
    ) as any[];

    const [rows] = await pool.execute(
      `SELECT id, type, action, task_name, reward_name, punishment_name, coins_change, difficulty_feedback, timestamp
       FROM activity_log ${where}
       ORDER BY timestamp DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    ) as any[];

    const items: ActivityItem[] = (rows as any[]).map(r => ({
      id: r.id,
      type: r.type,
      action: r.action,
      taskName: r.task_name,
      rewardName: r.reward_name,
      punishmentName: r.punishment_name,
      coinsChange: r.coins_change,
      difficultyFeedback: r.difficulty_feedback,
      timestamp: r.timestamp,
    }));

    return res.json({
      items,
      total: Number(countRow?.total ?? 0),
      balance: Number(countRow?.balance ?? 0),
      limit,
      offset,
    });
  } catch (error) {
    internalError(res, 'Error fetching activity history', error);
  }
});

/**
 * GET /api/timeline
 *
 * Actividad del día, siempre un array. Params:
 *   ?date=YYYY-MM-DD              — filtra por fecha exacta
 *   ?type=reward|task|punishment  — filtra por tipo de actividad
 *   ?limit=N                      — máximo de filas (default 500, tope 1000)
 *   ?offset=N                     — saltar N filas (default 0)
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { date, type } = req.query;

    const parsedLimit = parseInt(String(req.query.limit ?? ''), 10);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.min(parsedLimit, MAX_TIMELINE_LIMIT)
      : 500;

    const parsedOffset = parseInt(String(req.query.offset ?? ''), 10);
    const offset = Number.isFinite(parsedOffset) && parsedOffset > 0 ? parsedOffset : 0;

    const filterParts: string[] = [];
    if (date && typeof date === 'string') {
      // Strict YYYY-MM-DD validation: `date` is interpolated into a SQL-adjacent
      // formula string below (convertFormulaToWhere has no bind-param support),
      // so anything that isn't exactly this shape is rejected rather than escaped.
      if (!DATE_PATTERN.test(date)) {
        return apiError(res, 400, ERROR_CODES.INVALID_DATE_FORMAT, 'La fecha debe tener el formato YYYY-MM-DD.', { field: 'date' });
      }
      // NOTE: was `IS_SAME(...)`, a non-existent SQL function — this filter was
      // silently failing (query error) for every ?date= request. DATE(...) = '...'
      // is the real MySQL equivalent.
      filterParts.push(`DATE({timestamp}) = '${date}'`);
    }
    // Se empuja a SQL (valor de un whitelist, nunca input crudo) para que el
    // LIMIT de abajo se aplique sobre las filas ya filtradas por tipo.
    if (type === 'reward' || type === 'task' || type === 'punishment') {
      filterParts.push(`{type} = '${type}'`);
    }
    const filterFormula = filterParts.length > 1
      ? `AND(${filterParts.join(', ')})`
      : filterParts[0] ?? '';

    const activities = await getAllRecords<ActivityLog>(
      TABLES.ACTIVITY_LOG,
      {
        filterByFormula: filterFormula || undefined,
        sort: [{ field: 'timestamp', direction: 'desc' }],
        maxRecords: offset + limit,
        childId,
      }
    );

    const getHour = (timestamp: string): string => {
      const d = new Date(timestamp);
      return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
    };

    const mapType = (
      t: string,
      action: string
    ): 'task_complete' | 'task_uncomplete' | 'reward_redemption' | 'punishment_apply' => {
      if (t === 'reward') return 'reward_redemption';
      if (t === 'punishment') return 'punishment_apply';
      if (action === 'uncomplete') return 'task_uncomplete';
      return 'task_complete';
    };

    const filtered = (activities as any[]).filter(r => {
      if (!type) return true;
      const activity = mapFields<any>(r);
      return activity.type === type;
    });

    const sliced = filtered.slice(offset, offset + limit);

    const timeline = sliced.map(r => {
      const activity = mapFields<any>(r);
      const action = activity.action || 'complete';
      const isReward = activity.type === 'reward';
      const isPunishment = activity.type === 'punishment';

      return {
        id: activity.activityId || activity.id,
        type: mapType(activity.type, action),
        timestamp: activity.timestamp,
        hour: getHour(activity.timestamp),
        emoji: isReward ? '🎁' : isPunishment ? '⚠️' : (action === 'uncomplete' ? '↩️' : '✅'),
        title: activity.taskName || activity.rewardName || activity.punishmentName || 'Actividad',
        subtitle: isReward ? 'Premio canjeado' : isPunishment ? 'Castigo aplicado' : undefined,
        coinsChange: activity.coinsChange,
        difficultyFeedback: activity.difficultyFeedback ?? undefined,
      };
    });

    res.json(timeline);
  } catch (error) {
    internalError(res, 'Error fetching timeline from database', error);
  }
});

export default router;
