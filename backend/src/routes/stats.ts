import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  updateRecord,
  type UserStats as UserStats,
  type ActivityLog as ActivityLog
} from '../services/database.js';
import { mapFields, toSnakeCase } from '../utils/mappers.js';

const router = Router();

// GET /api/stats - Get user stats
router.get('/', async (req: Request, res: Response) => {
  try {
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
    
    // Calculate availableCoins from Activity_Log (source of truth)
    const activityLogs = await getAllRecords<ActivityLog>(TABLES.ACTIVITY_LOG);
    const availableCoins = activityLogs.reduce((sum, log) => {
      const activity = mapFields<any>(log);
      return sum + (activity.coinsChange || 0);
    }, 0);
    
    res.json({
      totalCoins: Math.max(availableCoins, stats.totalCoins),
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

// PUT /api/stats - Update user stats
router.put('/', async (req: Request, res: Response) => {
  try {
    const { totalCoins, tasksCompleted, currentStreak } = req.body;

    const records = await getAllRecords<UserStats>(TABLES.USER_STATS);
    
    if (records.length === 0) {
      console.warn('user_stats table not found or empty, cannot update stats');
      return res.status(404).json({ error: 'Stats not found - database table may not exist' });
    }

    const recordId = records[0].id;
    const now = new Date().toISOString();

    const dbUpdate = toSnakeCase({
      totalCoins,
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
