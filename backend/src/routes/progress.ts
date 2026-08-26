import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  sumField,
  pool,
  type ActivityLog as ActivityLog
} from '../services/database.js';
import { batchQueue } from '../utils/batchQueue.js';
import { getNowUTC } from '../utils/dateUtils.js';
import { validateBody, schemas } from '../middleware/validation.js';
import { toSnakeCase, mapFields } from '../utils/mappers.js';
import { bumpStreakOnTaskComplete } from '../utils/streak.js';

const router = Router();

// Handler function for task completion
const completeTaskHandler = async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { taskId, taskName, difficultyFeedback } = req.body;

    // SECURITY: never trust a client-supplied coin value for what gets written
    // to activity_log (the sole source of truth for balance) — always look up
    // the task's real coins from the DB, scoped to this child, so a forged
    // request body can't mint arbitrary coins.
    const [taskRows] = await pool.execute(
      `SELECT coins FROM tasks WHERE id = ? AND child_id = ?`,
      [taskId, childId]
    ) as any[];
    const task = (taskRows as any[])[0];
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }
    const coins = Number(task.coins);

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

    await batchQueue.addCreate<ActivityLog>(TABLES.ACTIVITY_LOG, activityData, childId);
    // NOTE: activity_log is the single source of truth for coins.
    // No write to user_stats — balance is always SUM(coins_change) from activity_log.

    try {
      await bumpStreakOnTaskComplete(childId);
    } catch (streakErr) {
      // Non-fatal — la tarea ya quedó registrada, el streak es un extra
      console.warn('[Streak] No se pudo actualizar el streak:', streakErr);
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
    const childId = req.childId!;
    const { taskId, taskName } = req.body;

    // SECURITY: same as /complete — derive the coin amount from the DB task,
    // never trust the client-supplied value.
    const [taskRows] = await pool.execute(
      `SELECT coins FROM tasks WHERE id = ? AND child_id = ?`,
      [taskId, childId]
    ) as any[];
    const task = (taskRows as any[])[0];
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }
    const coins = Number(task.coins);

    // Guard: only allow uncomplete if balance won't go negative
    const currentBalance = await sumField(TABLES.ACTIVITY_LOG, 'coins_change', { child_id: childId });
    if (currentBalance < coins) {
      return res.status(400).json({
        error: 'Balance insuficiente para descompletar esta tarea',
        balance: currentBalance,
        required: coins
      });
    }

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

    await batchQueue.addCreate<ActivityLog>(TABLES.ACTIVITY_LOG, activityData, childId);
    // NOTE: activity_log is the single source of truth for coins.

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
    const childId = req.childId!;
    const records = await getAllRecords<ActivityLog>(TABLES.ACTIVITY_LOG, {
      filterByFormula: "{type} = 'task'",
      sort: [{ field: 'timestamp', direction: 'desc' }],
      childId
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
