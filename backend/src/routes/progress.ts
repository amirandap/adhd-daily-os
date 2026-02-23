import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  updateRecord,
  type ActivityLog as ActivityLog,
  type UserStats as UserStats
} from '../services/database.js';
import { batchQueue } from '../utils/batchQueue.js';
import { getNowUTC } from '../utils/dateUtils.js';
import { validateBody, schemas } from '../middleware/validation.js';
import { toSnakeCase, mapFields } from '../utils/mappers.js';

const router = Router();

// Handler function for task completion
const completeTaskHandler = async (req: Request, res: Response) => {
  try {
    const { taskId, taskName, coins, difficultyFeedback } = req.body;

    const now = getNowUTC();

    // Create activity log entry (using mappers)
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

    await batchQueue.addCreate<ActivityLog>(TABLES.ACTIVITY_LOG, activityData);

    // Update stats directly (no cache, no debounce)
    const statsRecords = await getAllRecords<UserStats>(TABLES.USER_STATS);
    if (statsRecords.length > 0) {
      const statsRecord = statsRecords[0];
      const stats = statsRecord.fields;

      await updateRecord(TABLES.USER_STATS, statsRecord.id, {
        total_coins: stats.total_coins + coins,
        tasks_completed: stats.tasks_completed + 1,
        last_updated: now
      });
    }

    console.log('✅ Task completed');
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

// POST /api/progress/complete - Mark task as complete
router.post('/complete', validateBody(schemas.completeTask), completeTaskHandler);

// POST /api/progress/uncomplete - Mark task as incomplete
router.post('/uncomplete', validateBody(schemas.uncompleteTask), async (req: Request, res: Response) => {
  try {
    const { taskId, taskName, coins } = req.body;

    const now = getNowUTC();

    // Create activity log entry (using mappers)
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

    // Update stats directly (no cache, no debounce)
    const statsRecords = await getAllRecords<UserStats>(TABLES.USER_STATS);
    if (statsRecords.length > 0) {
      const statsRecord = statsRecords[0];
      const stats = statsRecord.fields;

      await updateRecord(TABLES.USER_STATS, statsRecord.id, {
        total_coins: Math.max(0, stats.total_coins - coins),
        tasks_completed: Math.max(0, stats.tasks_completed - 1),
        last_updated: now
      });
    }

    console.log('✅ Task uncompleted');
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
