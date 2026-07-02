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

const router = Router();

// GET /api/stats - Get user stats
router.get('/', async (req: Request, res: Response) => {
  try {
    const childId = (req as any).childId ?? DEFAULT_CHILD_ID;
    const records = await getAllRecords<UserStats>(TABLES.USER_STATS);

    if (records.length === 0) {
      return res.json({
        totalCoins: 0,
        tasksCompleted: 0,
        currentStreak: 0,
        availableCoins: 0
      });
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
  } catch (error) {
    console.error('Error fetching stats from database:', error);
    
    // If table doesn't exist, return default values
    if (error instanceof Error && error.message && error.message.includes('user_stats')) {
      console.warn('user_stats table not found, returning default stats');
      return res.json({
        totalCoins: 0,
        tasksCompleted: 0,
        currentStreak: 0,
        availableCoins: 0
      });
    }
    
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// PUT /api/stats - Update non-coin user stats (streak, tasks_completed only)
// totalCoins is NOT accepted here — activity_log is the single source of truth
router.put('/', async (req: Request, res: Response) => {
  try {
    const { tasksCompleted, currentStreak } = req.body;

    const records = await getAllRecords<UserStats>(TABLES.USER_STATS);
    
    if (records.length === 0) {
      console.warn('user_stats table not found or empty, cannot update stats');
      return res.status(404).json({ error: 'Stats not found - database table may not exist' });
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
  } catch (error) {
    console.error('Error updating stats in database:', error);
    res.status(500).json({ error: 'Failed to update stats' });
  }
});

export default router;
