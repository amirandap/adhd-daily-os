import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  DEFAULT_CHILD_ID,
  pool,
  type ActivityLog as ActivityLog
} from '../services/database.js';
import { mapFields } from '../utils/mappers.js';

const router = Router();

/**
 * GET /api/timeline
 *
 * Universal activity log endpoint. Params:
 *   ?date=YYYY-MM-DD   — filter by exact date (timeline widget)
 *   ?type=reward|task  — filter by activity type
 *   ?limit=N           — max rows (default: all for timeline, 50 for history)
 *   ?offset=N          — skip N rows (default: 0)
 *   ?mode=history      — returns { items, total, balance } instead of flat array
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const childId = (req as any).childId ?? DEFAULT_CHILD_ID;
    const { date, type, mode } = req.query;
    const isHistory = mode === 'history';
    const limit  = req.query.limit  ? parseInt(req.query.limit  as string) : (isHistory ? 50 : 500);
    const offset = req.query.offset ? parseInt(req.query.offset as string) : 0;

    // ── History mode: raw SQL with full control ──────────────────────────
    if (isHistory) {
      const whereParts: string[] = ['child_id = ?'];
      const params: any[] = [childId];

      if (type === 'reward') {
        whereParts.push("type = 'reward'");
      } else if (type === 'task') {
        whereParts.push("type = 'task'");
      }

      const where = 'WHERE ' + whereParts.join(' AND ');

      const [[countRow]] = await pool.execute(
        `SELECT COUNT(*) AS total, SUM(coins_change) AS balance FROM activity_log ${where}`,
        params
      ) as any[];

      const [rows] = await pool.execute(
        `SELECT id, type, action, task_name, reward_name, coins_change, difficulty_feedback, timestamp
         FROM activity_log ${where}
         ORDER BY timestamp DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      ) as any[];

      return res.json({
        items: rows,
        total: Number(countRow?.total ?? 0),
        balance: Number(countRow?.balance ?? 0),
        limit,
        offset,
      });
    }

    // ── Timeline mode: keep existing mapped format ───────────────────────
    let filterFormula = '';
    if (date && typeof date === 'string') {
      // Strict YYYY-MM-DD validation: `date` is interpolated into a SQL-adjacent
      // formula string below (convertFormulaToWhere has no bind-param support),
      // so anything that isn't exactly this shape is rejected rather than escaped.
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res.status(400).json({ error: 'Invalid date format, expected YYYY-MM-DD' });
      }
      // NOTE: was `IS_SAME(...)`, a non-existent SQL function — this filter was
      // silently failing (query error) for every ?date= request. DATE(...) = '...'
      // is the real MySQL equivalent.
      filterFormula = `DATE({timestamp}) = '${date}'`;
    }

    const activities = await getAllRecords<ActivityLog>(
      TABLES.ACTIVITY_LOG,
      {
        filterByFormula: filterFormula || undefined,
        sort: [{ field: 'timestamp', direction: 'desc' }],
        ...(limit < 500 ? { maxRecords: limit } : {}),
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
    ): 'task_complete' | 'task_uncomplete' | 'reward_redemption' => {
      if (t === 'reward') return 'reward_redemption';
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

      return {
        id: activity.activityId || activity.id,
        type: mapType(activity.type, action),
        timestamp: activity.timestamp,
        hour: getHour(activity.timestamp),
        emoji: isReward ? '🎁' : (action === 'uncomplete' ? '↩️' : '✅'),
        title: activity.taskName || activity.rewardName || 'Actividad',
        subtitle: isReward ? 'Premio canjeado' : undefined,
        coinsChange: activity.coinsChange,
        difficultyFeedback: activity.difficultyFeedback ?? undefined,
      };
    });

    res.json(timeline);
  } catch (error) {
    console.error('Error fetching timeline from database:', error);
    res.status(500).json({ error: 'Failed to fetch timeline' });
  }
});

export default router;
