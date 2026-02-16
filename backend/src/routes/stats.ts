import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  updateRecord,
  type UserStats as UserStats,
  type ActivityLog as ActivityLog
} from '../services/database.js';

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

    const stats = records[0].fields;
    
    // Calculate availableCoins from Activity_Log (source of truth)
    const activityLogs = await getAllRecords<ActivityLog>(TABLES.ACTIVITY_LOG);
    const availableCoins = activityLogs.reduce((sum, log) => {
      return sum + (log.fields.coins_change || 0);
    }, 0);
    
    res.json({
      totalCoins: Math.max(availableCoins, stats.total_coins), // Use max to handle debounced updates
      tasksCompleted: stats.tasks_completed,
      currentStreak: stats.current_streak,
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

    await updateRecord<UserStats>(TABLES.USER_STATS, recordId, {
      total_coins: totalCoins,
      tasks_completed: tasksCompleted,
      current_streak: currentStreak,
      last_updated: now
    });

    res.json({ message: 'Stats updated successfully' });
  } catch (error) {
    console.error('Error updating stats in database:', error);
    res.status(500).json({ error: 'Failed to update stats' });
  }
});

export default router;
