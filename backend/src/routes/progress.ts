import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  atomicIncrementFields,
  type ActivityLog as ActivityLog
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

    // Atomic increment — avoids read-modify-write race condition
    await atomicIncrementFields(TABLES.USER_STATS, null, {
      total_coins: coins,
      tasks_completed: 1
    });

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

    // Atomic decrement — avoids read-modify-write race condition
    await atomicIncrementFields(TABLES.USER_STATS, null, {
      total_coins: -coins,
      tasks_completed: -1
    });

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
