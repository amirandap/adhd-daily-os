import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecords,
  updateRecordDebounced,
  type AirtableUserProgress,
  type AirtableTaskActivity,
  type AirtableUserStats
} from '../services/airtable.js';
import { batchQueue } from '../utils/batchQueue.js';
import { DebouncedCache } from '../utils/debounce.js';
import { getNowUTC } from '../utils/dateUtils.js';

const router = Router();

// Cache for user stats (30s TTL to reduce reads)
const statsCache = new DebouncedCache<{ id: string; fields: AirtableUserStats }>(30000);

// POST /api/progress/complete - Mark task as complete (OPTIMIZED)
router.post('/complete', async (req: Request, res: Response) => {
  try {
    const { taskId, taskName, coins, difficultyFeedback } = req.body;

    if (!taskId || !taskName || typeof coins !== 'number') {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const now = getNowUTC();

    // OPTIMIZATION 1: Use batch queue for creates (groups into single request)
    const progressPromise = batchQueue.addCreate<AirtableUserProgress>(TABLES.USER_PROGRESS, {
      task_id: taskId,
      completed: true,
      completed_at: now,
      coins_earned: coins,
      difficulty_feedback: difficultyFeedback || undefined,
      created_at: now
    });

    const activityPromise = batchQueue.addCreate<AirtableTaskActivity>(TABLES.TASK_ACTIVITIES, {
      task_id: taskId,
      action: 'complete',
      timestamp: now,
      task_name: taskName,
      coins_change: coins,
      difficulty_feedback: difficultyFeedback || undefined,
      created_at: now
    });

    // Wait for both creates to be batched
    await Promise.all([progressPromise, activityPromise]);

    // OPTIMIZATION 2: Use cached stats to avoid extra read
    let statsRecord = statsCache.get('user_stats');
    if (!statsRecord) {
      const statsRecords = await getAllRecords<AirtableUserStats>(TABLES.USER_STATS);
      if (statsRecords.length > 0) {
        statsRecord = statsRecords[0];
        statsCache.set('user_stats', statsRecord);
      }
    }

    // OPTIMIZATION 3: Use debounced update for stats (groups rapid updates)
    if (statsRecord) {
      const stats = statsRecord.fields;
      const updatedFields = {
        total_coins: stats.total_coins + coins,
        tasks_completed: stats.tasks_completed + 1,
        last_updated: now
      };

      // Update cache immediately for next request
      statsCache.set('user_stats', {
        id: statsRecord.id,
        fields: { ...stats, ...updatedFields }
      });

      // Use debounced update (waits 1s before executing)
      updateRecordDebounced(
        TABLES.USER_STATS,
        statsRecord.id,
        updatedFields
      ).catch(err => {
        console.error('Error updating stats (debounced):', err);
      });
    }

    console.log('✅ Task complete optimized: 0-1 requests instead of 4');
    res.json({
      message: 'Task completed successfully',
      coins,
      difficultyFeedback
    });
  } catch (error) {
    console.error('Error completing task in Airtable:', error);
    res.status(500).json({ error: 'Failed to complete task' });
  }
});

// POST /api/progress/uncomplete - Mark task as incomplete (OPTIMIZED)
router.post('/uncomplete', async (req: Request, res: Response) => {
  try {
    const { taskId, taskName, coins } = req.body;

    if (!taskId || !taskName || typeof coins !== 'number') {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const now = getNowUTC();

    // OPTIMIZATION: Use batch queue for create
    await batchQueue.addCreate<AirtableTaskActivity>(TABLES.TASK_ACTIVITIES, {
      task_id: taskId,
      action: 'uncomplete',
      timestamp: now,
      task_name: taskName,
      coins_change: -coins,
      created_at: now
    });

    // OPTIMIZATION: Use cached stats
    let statsRecord = statsCache.get('user_stats');
    if (!statsRecord) {
      const statsRecords = await getAllRecords<AirtableUserStats>(TABLES.USER_STATS);
      if (statsRecords.length > 0) {
        statsRecord = statsRecords[0];
        statsCache.set('user_stats', statsRecord);
      }
    }

    if (statsRecord) {
      const stats = statsRecord.fields;
      const updatedFields = {
        total_coins: Math.max(0, stats.total_coins - coins),
        tasks_completed: Math.max(0, stats.tasks_completed - 1),
        last_updated: now
      };

      // Update cache
      statsCache.set('user_stats', {
        id: statsRecord.id,
        fields: { ...stats, ...updatedFields }
      });

      // Use debounced update
      updateRecordDebounced(
        TABLES.USER_STATS,
        statsRecord.id,
        updatedFields
      ).catch(err => {
        console.error('Error updating stats (debounced):', err);
      });
    }

    console.log('✅ Uncomplete optimized: 0-1 requests instead of 3');
    res.json({
      message: 'Task uncompleted successfully',
      coins: -coins
    });
  } catch (error) {
    console.error('Error uncompleting task in Airtable:', error);
    res.status(500).json({ error: 'Failed to uncomplete task' });
  }
});

// GET /api/progress - Get all progress records
router.get('/', async (req: Request, res: Response) => {
  try {
    const records = await getAllRecords<AirtableUserProgress>(TABLES.USER_PROGRESS, {
      sort: [{ field: 'completed_at', direction: 'desc' }]
    });

    const progress = records.map(r => ({
      id: r.fields.progress_id,
      taskId: r.fields.task_id,
      completed: r.fields.completed,
      completedAt: r.fields.completed_at,
      coinsEarned: r.fields.coins_earned,
      difficultyFeedback: r.fields.difficulty_feedback
    }));

    res.json(progress);
  } catch (error) {
    console.error('Error fetching progress from Airtable:', error);
    res.status(500).json({ error: 'Failed to fetch progress' });
  }
});

export default router;
