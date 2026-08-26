import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  sumField,
  type ChildStats
} from '../services/database.js';
import { mapFields } from '../utils/mappers.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

// GET /api/stats - Get stats for the resolved child (per-child, multi-tenant)
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;

  const records = await getAllRecords<ChildStats>(TABLES.CHILD_STATS, { childId });

  // activity_log is the single source of truth — filter by child_id
  const availableCoins = await sumField(TABLES.ACTIVITY_LOG, 'coins_change', { child_id: childId });

  if (records.length === 0) {
    res.json({
      totalCoins: availableCoins,
      tasksCompleted: 0,
      currentStreak: 0,
      availableCoins
    });
    return;
  }

  const stats = mapFields<any>(records[0]);

  res.json({
    totalCoins: availableCoins,
    tasksCompleted: stats.tasksCompleted,
    currentStreak: stats.currentStreak,
    availableCoins: availableCoins
  });
}));

// Nota: hubo un PATCH /api/stats que era el único writer de current_streak,
// pero nada en el frontend lo llamaba nunca — el streak quedó en 0 pese a
// tasks_completed=240 en producción. Se eliminó ese endpoint muerto: el streak
// ahora se recalcula en el momento de completar la tarea
// (bumpStreakOnTaskComplete, en progress.ts y roulette.ts), no vía un cron
// nocturno ni vía un PATCH aparte que dependía de que alguien lo llamara.

export default router;
