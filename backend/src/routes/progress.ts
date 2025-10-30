import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecords,
  type AirtableUserProgress,
  type AirtableTaskActivity,
  type AirtableUserStats
} from '../services/airtable.js';
import { getNowUTC } from '../utils/dateUtils.js';

const router = Router();

// POST /api/progress/complete - Mark task as complete
router.post('/complete', async (req: Request, res: Response) => {
  try {
    const { taskId, taskName, coins, difficultyFeedback } = req.body;

    if (!taskId || !taskName || typeof coins !== 'number') {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const now = getNowUTC();

    // 1. Crear registro en user_progress
    await createRecord<AirtableUserProgress>(TABLES.USER_PROGRESS, {
      task_id: taskId,
      completed: true,
      completed_at: now,
      coins_earned: coins,
      difficulty_feedback: difficultyFeedback || undefined,
      created_at: now
    });

    // 2. Crear registro en task_activities (timeline)
    await createRecord<AirtableTaskActivity>(TABLES.TASK_ACTIVITIES, {
      task_id: taskId,
      action: 'complete',
      timestamp: now,
      task_name: taskName,
      coins_change: coins,
      difficulty_feedback: difficultyFeedback || undefined,
      created_at: now
    });

    // 3. Actualizar user_stats
    const statsRecords = await getAllRecords<AirtableUserStats>(TABLES.USER_STATS);
    if (statsRecords.length > 0) {
      const stats = statsRecords[0].fields;
      await updateRecords<AirtableUserStats>(TABLES.USER_STATS, [{
        id: statsRecords[0].id,
        fields: {
          total_coins: stats.total_coins + coins,
          tasks_completed: stats.tasks_completed + 1,
          last_updated: now
        }
      }]);
    }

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

// POST /api/progress/uncomplete - Mark task as incomplete
router.post('/uncomplete', async (req: Request, res: Response) => {
  try {
    const { taskId, taskName, coins } = req.body;

    if (!taskId || !taskName || typeof coins !== 'number') {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const now = getNowUTC();

    // 1. Crear registro en task_activities (timeline)
    await createRecord<AirtableTaskActivity>(TABLES.TASK_ACTIVITIES, {
      task_id: taskId,
      action: 'uncomplete',
      timestamp: now,
      task_name: taskName,
      coins_change: -coins,
      created_at: now
    });

    // 2. Actualizar user_stats (restar monedas y tareas)
    const statsRecords = await getAllRecords<AirtableUserStats>(TABLES.USER_STATS);
    if (statsRecords.length > 0) {
      const stats = statsRecords[0].fields;
      await updateRecords<AirtableUserStats>(TABLES.USER_STATS, [{
        id: statsRecords[0].id,
        fields: {
          total_coins: Math.max(0, stats.total_coins - coins),
          tasks_completed: Math.max(0, stats.tasks_completed - 1),
          last_updated: now
        }
      }]);
    }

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
