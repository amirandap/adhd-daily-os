import { Router, Request, Response } from 'express';
import {
  getAllUserProgress,
  getUserProgressByTaskId,
  insertUserProgress,
  incrementTotalCoins,
  incrementTasksCompleted,
  decrementTasksCompleted,
  deleteUserProgress,
  getUserStats,
  insertTaskLog,
  getTaskById,
  insertTaskActivity
} from '../database/database.js';
import type { UserProgress, ProgressRecord, ApiResponse, DifficultyFeedback } from '../types.js';
import { getTodayUTC, getNowUTC, extractUTCDate } from '../utils/dateUtils.js';

const router = Router();

// GET /api/progress - Get all user progress
router.get('/', async (req: Request, res: Response) => {
  try {
    let rows;
    const date = req.query.date as string | undefined;

    // If date is provided, filter progress by date
    if (date) {
      // Get all progress and filter by date client-side using UTC
      rows = await getAllUserProgress();
      rows = rows.filter(row => row.completed_at && extractUTCDate(row.completed_at) === date);
    } else {
      rows = await getAllUserProgress();
    }

    // Convert to ProgressRecord for frontend compatibility
    const progress: ProgressRecord[] = rows.map((row) => ({
      taskId: row.task_id,
      completed: Boolean(row.completed),
      completedAt: row.completed_at || '',
      coinsEarned: row.coins_earned,
      difficultyFeedback: row.difficulty_feedback as DifficultyFeedback | undefined
    }));

    // Also provide legacy format for backward compatibility
    const legacyProgress: UserProgress[] = rows.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      completed: Boolean(row.completed),
      completedAt: row.completed_at || '',
      coinsEarned: row.coins_earned,
      difficultyFeedback: row.difficulty_feedback as DifficultyFeedback | undefined
    }));

    // Format response based on the client's accept header
    // If the client is using the new system, it will get the progress records
    // If using the old system, it will get legacy format
    const isLegacyClient = req.headers['x-api-version'] === 'legacy';
    
    res.json(isLegacyClient ? legacyProgress : progress);
  } catch (error) {
    console.error('Error fetching user progress:', error);
    res.status(500).json({ error: 'Failed to fetch user progress' });
  }
});

// GET /api/progress/task/:taskId - Get progress for specific task
router.get('/task/:taskId', async (req: Request, res: Response) => {
  try {
    const { taskId } = req.params;
    const date = req.query.date as string | undefined;
    let rows = await getUserProgressByTaskId(taskId);
    
    // Filter by date if provided using UTC
    if (date) {
      rows = rows.filter(row => row.completed_at && extractUTCDate(row.completed_at) === date);
    }

    // Format as ProgressRecord for the new system
    const progress: ProgressRecord[] = rows.map((row) => ({
      taskId: row.task_id,
      completed: Boolean(row.completed),
      completedAt: row.completed_at || '',
      coinsEarned: row.coins_earned,
      difficultyFeedback: row.difficulty_feedback as DifficultyFeedback | undefined
    }));

    res.json(progress);
  } catch (error) {
    console.error('Error fetching task progress:', error);
    res.status(500).json({ error: 'Failed to fetch task progress' });
  }
});

// DELETE /api/progress/:taskId - Delete progress for a task (uncomplete)
router.delete('/:taskId', async (req: Request, res: Response) => {
  try {
    const { taskId } = req.params;
    const date = req.query.date as string | undefined;
    
    if (!taskId) {
      return res.status(400).json({ error: 'Missing required parameter: taskId' });
    }

    // Find the most recent progress record for this task
    const progressRecords = await getUserProgressByTaskId(taskId);
    
    // Filter by date if provided, otherwise use today (using UTC)
    const filterDate = date || getTodayUTC();
    
    const filteredProgress = progressRecords
      .filter((p) => p.completed_at && extractUTCDate(p.completed_at) === filterDate)
      .sort((a, b) => new Date(b.completed_at!).getTime() - new Date(a.completed_at!).getTime());
      
    const progressToDelete = filteredProgress[0];

    if (!progressToDelete) {
      return res.status(404).json({ 
        error: `No progress record found for task ${taskId} on ${filterDate}` 
      });
    }

    // Get task details for logging
    const task = await getTaskById(taskId);
    const taskName = task ? task.name : 'Unknown Task';

    // Delete the progress record
    await deleteUserProgress(progressToDelete.id);

    // Log the task uncompletion
    await insertTaskLog(taskId, 'uncomplete', -progressToDelete.coins_earned, taskName);
    
    // Also log with the unified task activity system
    await insertTaskActivity(taskId, 'uncomplete', taskName, -progressToDelete.coins_earned);

    // Deduct coins
    await incrementTotalCoins(-progressToDelete.coins_earned);

    // Decrement tasks completed count
    await decrementTasksCompleted();

    // Get updated stats
    const userStats = await getUserStats();

    // Format response using ApiResponse pattern
    const response: ApiResponse<{ taskId: string }> = {
      message: 'Task uncompleted successfully',
      data: { taskId },
      coinsRemaining: userStats?.total_coins || 0
    };

    res.json(response);
  } catch (error) {
    console.error('Error uncompleting task:', error);
    res.status(500).json({ error: 'Failed to uncomplete task' });
  }
});

// POST /api/progress - Complete a task
router.post('/', async (req: Request, res: Response) => {
  try {
    const { taskId, coinsEarned, difficultyFeedback } = req.body;

    if (!taskId || typeof coinsEarned !== 'number') {
      return res.status(400).json({ error: 'Missing required fields: taskId and coinsEarned' });
    }

    // Validate difficultyFeedback if provided
    if (difficultyFeedback && !['angry', 'neutral', 'happy'].includes(difficultyFeedback)) {
      return res.status(400).json({ error: 'Invalid difficultyFeedback. Must be angry, neutral, or happy' });
    }

    // Check if task is already completed today (using UTC)
    const today = getTodayUTC();
    const existingProgress = await getUserProgressByTaskId(taskId);

    const todayProgress = existingProgress.find((p) =>
      p.completed_at && extractUTCDate(p.completed_at) === today
    );

    if (todayProgress) {
      return res.status(409).json({ error: 'Task already completed today' });
    }

    // Get task details for logging
    const task = await getTaskById(taskId);
    const taskName = task ? task.name : 'Unknown Task';

    // Insert new progress record with difficulty feedback (using UTC timestamp)
    await insertUserProgress(
      taskId,
      1, // completed = true
      getNowUTC(),
      coinsEarned,
      difficultyFeedback
    );

    // Log the task completion
    await insertTaskLog(taskId, 'complete', coinsEarned, taskName);
    
    // Also log with the unified task activity system
    await insertTaskActivity(taskId, 'complete', taskName, coinsEarned, difficultyFeedback);

    // Update user stats
    await incrementTotalCoins(coinsEarned);
    await incrementTasksCompleted();

    // Get updated stats to include in response
    const userStats = await getUserStats();
    
    // Create progress data for response using the new ProgressRecord type (with UTC timestamp)
    const progressData: ProgressRecord = {
      taskId,
      completed: true,
      completedAt: getNowUTC(),
      coinsEarned,
      difficultyFeedback: difficultyFeedback as DifficultyFeedback | undefined,
      stats: {
        totalCoins: userStats?.total_coins || 0,
        tasksCompleted: userStats?.tasks_completed || 0,
        availableCoins: userStats?.total_coins || 0
      }
    };

    // Format response using ApiResponse pattern
    const response: ApiResponse<ProgressRecord> = {
      message: 'Task completed successfully',
      data: progressData
    };

    res.status(201).json(response);
  } catch (error) {
    console.error('Error completing task:', error);
    res.status(500).json({ error: 'Failed to complete task' });
  }
});

/*
// ============================================================================
// DEPRECATED: POST /api/progress/extra (2025-01-13)
// ============================================================================
// Los extra_tasks ahora son tasks regulares con taskTypeId = 'incentivos'
// Usar: POST /api/progress/complete con el taskId de un incentivo
//
// Código original comentado para referencia:
//
// router.post('/extra', async (req: Request, res: Response) => {
//   try {
//     const { extraTaskId, coinsEarned } = req.body;
// 
//     if (!extraTaskId || typeof coinsEarned !== 'number') {
//       return res.status(400).json({ error: 'Missing required fields: extraTaskId and coinsEarned' });
//     }
// 
//     await incrementTotalCoins(coinsEarned);
//     const userStats = await getUserStats();
// 
//     res.status(201).json({ 
//       message: 'Extra coins added successfully',
//       coinsAdded: coinsEarned,
//       totalCoins: userStats?.total_coins || 0
//     });
//   } catch (error) {
//     console.error('Error adding extra coins:', error);
//     res.status(500).json({ error: 'Failed to add extra coins' });
//   }
// });
// ============================================================================
*/

// POST /api/progress/redeem - Redeem a reward
router.post('/redeem', async (req: Request, res: Response) => {
  try {
    const { rewardCost } = req.body;

    if (typeof rewardCost !== 'number') {
      return res.status(400).json({ error: 'Missing required field: rewardCost' });
    }

    // Check if user has enough coins
    const userStats = await getUserStats();

    if (!userStats || userStats.total_coins < rewardCost) {
      return res.status(400).json({ error: 'Insufficient coins' });
    }

    // Deduct coins
    await incrementTotalCoins(-rewardCost);

    res.json({ message: 'Reward redeemed successfully' });
  } catch (error) {
    console.error('Error redeeming reward:', error);
    res.status(500).json({ error: 'Failed to redeem reward' });
  }
});

// POST /api/progress/uncomplete - Uncomplete a task
router.post('/uncomplete', async (req: Request, res: Response) => {
  try {
    const { taskId } = req.body;

    if (!taskId) {
      return res.status(400).json({ error: 'Missing required field: taskId' });
    }

    // Find the most recent progress record for this task today (using UTC)
    const today = getTodayUTC();
    const progressRecords = await getUserProgressByTaskId(taskId);

    const todayProgress = progressRecords
      .filter((p) => p.completed_at && extractUTCDate(p.completed_at) === today)
      .sort((a, b) => new Date(b.completed_at!).getTime() - new Date(a.completed_at!).getTime())[0];

    if (!todayProgress) {
      return res.status(404).json({ error: 'No progress record found for this task today' });
    }

    // Get task details for logging
    const task = await getTaskById(taskId);
    const taskName = task ? task.name : 'Unknown Task';

    // Delete the progress record
    await deleteUserProgress(todayProgress.id);

    // Log the task uncompletion
    await insertTaskLog(taskId, 'uncomplete', -todayProgress.coins_earned, taskName);
    
    // Also log with the unified task activity system
    await insertTaskActivity(taskId, 'uncomplete', taskName, -todayProgress.coins_earned);

    // Deduct coins
    await incrementTotalCoins(-todayProgress.coins_earned);

    // Decrement tasks completed count
    await decrementTasksCompleted();

    // Get updated stats
    const userStats = await getUserStats();

    // Format response using ApiResponse pattern
    const response: ApiResponse<{ taskId: string }> = {
      message: 'Task uncompleted successfully',
      data: { taskId },
      coinsRemaining: userStats?.total_coins || 0
    };

    res.json(response);
  } catch (error) {
    console.error('Error uncompleting task:', error);
    res.status(500).json({ error: 'Failed to uncomplete task' });
  }
});

export default router;