import { Router, Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2';
import { pool } from '../services/database.js';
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

/** Columnas de `activity_log` que lee el timeline. */
interface ActivityRow extends RowDataPacket {
  id: number;
  type: 'task' | 'reward' | 'punishment';
  action: string;
  task_name: string | null;
  reward_name: string | null;
  punishment_name: string | null;
  coins_change: number;
  difficulty_feedback: string | null;
  timestamp: Date | string;
}

interface ActivityItem {
  id: number;
  type: string;
  action: string;
  taskName: string | null;
  rewardName: string | null;
  punishmentName: string | null;
  coinsChange: number;
  difficultyFeedback: string | null;
  /** Date del driver; Express lo serializa como ISO. */
  timestamp: Date | string;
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
    const params: Array<string | number> = [childId];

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

    const [[countRow]] = await pool.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS total, SUM(coins_change) AS balance FROM activity_log ${where}`,
      params
    );

    const [rows] = await pool.execute<ActivityRow[]>(
      `SELECT id, type, action, task_name, reward_name, punishment_name, coins_change, difficulty_feedback, timestamp
       FROM activity_log ${where}
       ORDER BY timestamp DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const items: ActivityItem[] = rows.map(r => ({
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
    const filterParams: Array<string> = [];
    if (date && typeof date === 'string') {
      // Validación estricta YYYY-MM-DD; además va como parámetro enlazado.
      if (!DATE_PATTERN.test(date)) {
        return apiError(res, 400, ERROR_CODES.INVALID_DATE_FORMAT, 'La fecha debe tener el formato YYYY-MM-DD.', { field: 'date' });
      }
      filterParts.push('DATE(timestamp) = ?');
      filterParams.push(date);
    }
    // Se empuja a SQL para que el LIMIT de abajo se aplique sobre las filas ya filtradas por tipo.
    if (type === 'reward' || type === 'task' || type === 'punishment') {
      filterParts.push('type = ?');
      filterParams.push(type);
    }

    // Tipo desconocido: no hay filas posibles (antes se filtraba en JS tras leer).
    if (type && type !== 'reward' && type !== 'task' && type !== 'punishment') {
      return res.json([]);
    }

    const where = ['child_id = ?', ...filterParts].join(' AND ');
    const [activities] = await pool.execute<ActivityRow[]>(
      `SELECT id, type, action, task_name, reward_name, punishment_name, coins_change, difficulty_feedback, timestamp
       FROM activity_log WHERE ${where}
       ORDER BY timestamp DESC
       LIMIT ? OFFSET ?`,
      [childId, ...filterParams, limit, offset]
    );

    const getHour = (timestamp: Date | string): string => {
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

    const timeline = activities.map(r => {
      const action = r.action || 'complete';
      const isReward = r.type === 'reward';
      const isPunishment = r.type === 'punishment';

      return {
        id: r.id,
        type: mapType(r.type, action),
        timestamp: r.timestamp,
        hour: getHour(r.timestamp),
        emoji: isReward ? '🎁' : isPunishment ? '⚠️' : (action === 'uncomplete' ? '↩️' : '✅'),
        title: r.task_name || r.reward_name || r.punishment_name || 'Actividad',
        subtitle: isReward ? 'Premio canjeado' : isPunishment ? 'Castigo aplicado' : undefined,
        coinsChange: r.coins_change,
        difficultyFeedback: r.difficulty_feedback ?? undefined,
      };
    });

    res.json(timeline);
  } catch (error) {
    internalError(res, 'Error fetching timeline from database', error);
  }
});

export default router;
