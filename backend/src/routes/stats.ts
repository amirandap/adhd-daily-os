import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  updateRecord,
  type AirtableUserStats
} from '../services/airtable.js';

const router = Router();

// GET /api/stats - Get user stats
router.get('/', async (req: Request, res: Response) => {
  try {
    const records = await getAllRecords<AirtableUserStats>(TABLES.USER_STATS);
    
    if (records.length === 0) {
      return res.json({
        totalCoins: 0,
        tasksCompleted: 0,
        currentStreak: 0
      });
    }

    const stats = records[0].fields;
    res.json({
      totalCoins: stats.total_coins,
      tasksCompleted: stats.tasks_completed,
      currentStreak: stats.current_streak
    });
  } catch (error) {
    console.error('Error fetching stats from Airtable:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// PUT /api/stats - Update user stats
router.put('/', async (req: Request, res: Response) => {
  try {
    const { totalCoins, tasksCompleted, currentStreak } = req.body;

    const records = await getAllRecords<AirtableUserStats>(TABLES.USER_STATS);
    
    if (records.length === 0) {
      return res.status(404).json({ error: 'Stats not found' });
    }

    const recordId = records[0].id;
    const now = new Date().toISOString();

    await updateRecord<AirtableUserStats>(TABLES.USER_STATS, recordId, {
      total_coins: totalCoins,
      tasks_completed: tasksCompleted,
      current_streak: currentStreak,
      last_updated: now
    });

    res.json({ message: 'Stats updated successfully' });
  } catch (error) {
    console.error('Error updating stats in Airtable:', error);
    res.status(500).json({ error: 'Failed to update stats' });
  }
});

export default router;
