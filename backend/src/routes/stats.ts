import { Router, Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2';
import { pool } from '../services/database.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/** Columnas de `child_stats` que expone esta ruta. */
interface ChildStatsRow extends RowDataPacket {
  tasks_completed: number;
  current_streak: number;
}

const router = Router();

// GET /api/stats - Get stats for the resolved child (per-child, multi-tenant)
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;

  const [statsRows] = await pool.execute<ChildStatsRow[]>(
    'SELECT tasks_completed, current_streak FROM child_stats WHERE child_id = ? LIMIT 1',
    [childId]
  );

  // activity_log is the single source of truth — filter by child_id
  const [sumRows] = await pool.execute<RowDataPacket[]>(
    'SELECT COALESCE(SUM(coins_change), 0) AS total FROM activity_log WHERE child_id = ?',
    [childId]
  );
  const availableCoins = Number(sumRows[0].total);

  const stats = statsRows[0];
  if (!stats) {
    res.json({
      totalCoins: availableCoins,
      tasksCompleted: 0,
      currentStreak: 0,
      availableCoins
    });
    return;
  }

  res.json({
    totalCoins: availableCoins,
    tasksCompleted: stats.tasks_completed,
    currentStreak: stats.current_streak,
    availableCoins
  });
}));

// Nota: hubo un PATCH /api/stats que era el único writer de current_streak,
// pero nada en el frontend lo llamaba nunca — el streak quedó en 0 pese a
// tasks_completed=240 en producción. Se eliminó ese endpoint muerto: el streak
// ahora se recalcula en el momento de completar la tarea
// (bumpStreakOnTaskComplete, en progress.ts y roulette.ts), no vía un cron
// nocturno ni vía un PATCH aparte que dependía de que alguien lo llamara.

export default router;
