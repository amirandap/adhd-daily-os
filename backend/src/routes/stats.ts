import { Router, Request, Response } from 'express';
import { getUserStats, updateUserStats } from '../database/database.js';
import type { UserStats } from '../types.js';

const router = Router();

// GET /api/stats - Get user stats
router.get('/', async (req: Request, res: Response) => {
  try {
    const row = await getUserStats();

    if (!row) {
      return res.status(404).json({ error: 'User stats not found' });
    }

    // Enhanced stats format for the new frontend
    const stats: UserStats = {
      totalCoins: row.total_coins,
      availableCoins: row.total_coins, // For now, available = total
      tasksCompleted: row.tasks_completed,
      completedTasks: row.tasks_completed, // Legacy field for compatibility
      spentCoins: 0, // To be implemented in the future
      redeemedRewards: 0, // To be implemented in the future
      currentStreak: row.current_streak
    };

    res.json(stats);
  } catch (error) {
    console.error('Error fetching user stats:', error);
    res.status(500).json({ error: 'Failed to fetch user stats' });
  }
});

// PUT /api/stats - Update user stats
router.put('/', async (req: Request, res: Response) => {
  try {
    const { totalCoins, tasksCompleted, currentStreak } = req.body;

    if (typeof totalCoins !== 'number' || typeof tasksCompleted !== 'number' || typeof currentStreak !== 'number') {
      return res.status(400).json({ error: 'Invalid data types for stats fields' });
    }

    await updateUserStats(totalCoins, tasksCompleted, currentStreak);
    res.json({ message: 'User stats updated successfully' });
  } catch (error) {
    console.error('Error updating user stats:', error);
    res.status(500).json({ error: 'Failed to update user stats' });
  }
});

// POST /api/stats/reset - Reset day (set tasks as not completed)
router.post('/reset', (req: Request, res: Response) => {
  try {
    // This would typically reset task completion status for the day
    // For now, we'll just return success as the frontend handles the reset
    res.json({ message: 'Day reset successfully' });
  } catch (error) {
    console.error('Error resetting day:', error);
    res.status(500).json({ error: 'Failed to reset day' });
  }
});

export default router;