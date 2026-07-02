import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  updateRecord,
  sumField,
  type ChildStats
} from '../services/database.js';
import { mapFields, toSnakeCase } from '../utils/mappers.js';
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

// PATCH /api/stats - Update non-coin stats (streak, tasks_completed only) for the resolved child
// totalCoins is NOT accepted here — activity_log is the single source of truth
router.patch('/', asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const { tasksCompleted, currentStreak } = req.body;

  const records = await getAllRecords<ChildStats>(TABLES.CHILD_STATS, { childId });

  if (records.length === 0) {
    res.status(404).json({ error: 'Stats not found for this child' });
    return;
  }

  const dbUpdate = toSnakeCase({
    tasksCompleted,
    currentStreak
  });

  await updateRecord<ChildStats>(TABLES.CHILD_STATS, records[0].id, dbUpdate, false, childId);

  res.json({ message: 'Stats updated successfully' });
}));

export default router;
