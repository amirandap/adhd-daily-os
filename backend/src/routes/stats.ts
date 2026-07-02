import { Router, Request, Response } from 'express';
import {
  TABLES,
  DEFAULT_CHILD_ID,
  getAllRecords,
  updateRecord,
  sumField,
  type UserStats as UserStats
} from '../services/database.js';
import { mapFields, toSnakeCase } from '../utils/mappers.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

// GET /api/stats - Get user stats
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const childId = (req as any).childId ?? DEFAULT_CHILD_ID;
  let records: Awaited<ReturnType<typeof getAllRecords<UserStats>>>;
  try {
    records = await getAllRecords<UserStats>(TABLES.USER_STATS);
  } catch (error) {
    // If table doesn't exist, return default values instead of a 500
    if (error instanceof Error && error.message && error.message.includes('user_stats')) {
      console.warn('user_stats table not found, returning default stats');
      res.json({
        totalCoins: 0,
        tasksCompleted: 0,
        currentStreak: 0,
        availableCoins: 0
      });
      return;
    }
    throw error;
  }

  if (records.length === 0) {
    res.json({
      totalCoins: 0,
      tasksCompleted: 0,
      currentStreak: 0,
      availableCoins: 0
    });
    return;
  }

  const stats = mapFields<any>(records[0]);

  // activity_log is the single source of truth — filter by child_id
  const availableCoins = await sumField(TABLES.ACTIVITY_LOG, 'coins_change', { child_id: childId });

  res.json({
    totalCoins: availableCoins,
    tasksCompleted: stats.tasksCompleted,
    currentStreak: stats.currentStreak,
    availableCoins: availableCoins
  });
}));

// PATCH /api/stats - Update non-coin user stats (streak, tasks_completed only)
// (was PUT — this only ever updates 2 of the singleton's fields, which is
// partial-update/PATCH semantics, not full-resource-replacement PUT semantics)
// totalCoins is NOT accepted here — activity_log is the single source of truth
router.patch('/', asyncHandler(async (req: Request, res: Response) => {
  const { tasksCompleted, currentStreak } = req.body;

  const records = await getAllRecords<UserStats>(TABLES.USER_STATS);

  if (records.length === 0) {
    console.warn('user_stats table not found or empty, cannot update stats');
    res.status(404).json({ error: 'Stats not found - database table may not exist' });
    return;
  }

  const recordId = records[0].id;
  const now = new Date().toISOString();

  const dbUpdate = toSnakeCase({
    tasksCompleted,
    currentStreak,
    lastUpdated: now
  });

  await updateRecord<UserStats>(TABLES.USER_STATS, recordId, dbUpdate);

  res.json({ message: 'Stats updated successfully' });
}));

export default router;
