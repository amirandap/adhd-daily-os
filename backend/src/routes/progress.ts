import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecords,
  updateRecordDebounced,
  type ActivityLog as ActivityLog,
  type UserStats as UserStats
} from '../services/database.js';
import { batchQueue } from '../utils/batchQueue.js';
import { DebouncedCache } from '../utils/debounce.js';
import { getNowUTC } from '../utils/dateUtils.js';
import { validateBody, schemas } from '../middleware/validation.js';
import { toSnakeCase, mapFields } from '../utils/mappers.js';

const router = Router();

// Cache for user stats (30s TTL to reduce reads)
const statsCache = new DebouncedCache<{ id: string; fields: UserStats }>(30000);

// Handler function for task completion
const completeTaskHandler = async (req: Request, res: Response) => {
  try {
    const { taskId, taskName, coins, difficultyFeedback } = req.body;

    const now = getNowUTC();

    // OPTIMIZATION 1: Use batch queue for creates (using mappers)
    const activityData = toSnakeCase({
      type: 'task',
      action: 'complete',
      taskId,
      taskName,
      coinsChange: coins,
      difficultyFeedback: difficultyFeedback || undefined,
      timestamp: now,
      createdAt: now
    });

    const activityPromise = batchQueue.addCreate<ActivityLog>(TABLES.ACTIVITY_LOG, activityData);

    // Wait for activity log creation
    await activityPromise;

    // OPTIMIZATION 2: Use cached stats to avoid extra read
    let statsRecord = statsCache.get('user_stats');
    if (!statsRecord) {
      const statsRecords = await getAllRecords<UserStats>(TABLES.USER_STATS);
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
    console.error('Error completing task in database:', error);
    res.status(500).json({ error: 'Failed to complete task' });
  }
};

// POST /api/progress/complete - Mark task as complete (OPTIMIZED)
router.post('/complete', validateBody(schemas.completeTask), completeTaskHandler);

// POST /api/progress/uncomplete - Mark task as incomplete (OPTIMIZED)
router.post('/uncomplete', validateBody(schemas.uncompleteTask), async (req: Request, res: Response) => {
  try {
    const { taskId, taskName, coins } = req.body;

    const now = getNowUTC();

    // OPTIMIZATION: Use batch queue for create (using mappers)
    const activityData = toSnakeCase({
      type: 'task',
      action: 'uncomplete',
      taskId,
      taskName,
      coinsChange: -coins,
      timestamp: now,
      createdAt: now
    });

    await batchQueue.addCreate<ActivityLog>(TABLES.ACTIVITY_LOG, activityData);

    // OPTIMIZATION: Use cached stats
    let statsRecord = statsCache.get('user_stats');
    if (!statsRecord) {
      const statsRecords = await getAllRecords<UserStats>(TABLES.USER_STATS);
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
    console.error('Error uncompleting task in database:', error);
    res.status(500).json({ error: 'Failed to uncomplete task' });
  }
});

// GET /api/progress - Get all progress records from Activity_Log
router.get('/', async (req: Request, res: Response) => {
  try {
    const records = await getAllRecords<ActivityLog>(TABLES.ACTIVITY_LOG, {
      filterByFormula: "{type} = 'task'",
      sort: [{ field: 'timestamp', direction: 'desc' }]
    });

    const progress = records.map(r => {
      const activity = mapFields<any>(r);
      return {
        id: activity.id,
        taskId: activity.taskId,
        completed: activity.action === 'complete',
        completedAt: activity.timestamp,
        coinsEarned: activity.coinsChange || 0,
        difficultyFeedback: activity.difficultyFeedback
      };
    });

    res.json(progress);
  } catch (error) {
    console.error('Error fetching progress from database:', error);
    res.status(500).json({ error: 'Failed to fetch progress' });
  }
});

export default router;
