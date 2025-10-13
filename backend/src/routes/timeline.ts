import { Router, Request, Response } from 'express';
import {
  getAllTaskLogs,
  getTaskLogsByDate,
  getTaskLogsByDateRange,
  getTaskLogsByTaskId,
  type TaskLogRow
} from '../database/database.js';
import type { TaskLog } from '../types.js';
import { getTodayUTC } from '../utils/dateUtils.js';

const router = Router();

// Convert database row to TaskLog interface
const convertToTaskLog = (row: TaskLogRow): TaskLog => ({
  id: row.id,
  taskId: row.task_id,
  action: row.action as 'complete' | 'uncomplete',
  timestamp: row.timestamp,
  coinsChange: row.coins_change,
  taskName: row.task_name,
  createdAt: row.created_at
});

// GET /api/timeline - Get all task logs (for full timeline)
router.get('/', async (req: Request, res: Response) => {
  try {
    const rows = await getAllTaskLogs();
    const timeline: TaskLog[] = rows.map(convertToTaskLog);
    res.json(timeline);
  } catch (error) {
    console.error('Error fetching timeline:', error);
    res.status(500).json({ error: 'Failed to fetch timeline' });
  }
});

// GET /api/timeline/date/:date - Get task logs for specific date (YYYY-MM-DD)
router.get('/date/:date', async (req: Request, res: Response) => {
  try {
    const { date } = req.params;
    
    // Validate date format
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD' });
    }
    
    const rows = await getTaskLogsByDate(date);
    const timeline: TaskLog[] = rows.map(convertToTaskLog);
    res.json(timeline);
  } catch (error) {
    console.error('Error fetching timeline for date:', error);
    res.status(500).json({ error: 'Failed to fetch timeline for date' });
  }
});

// GET /api/timeline/range - Get task logs for date range
router.get('/range', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = req.query;
    
    if (!startDate || !endDate) {
      return res.status(400).json({ error: 'Both startDate and endDate are required' });
    }
    
    // Validate date formats
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate as string) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate as string)) {
      return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD' });
    }
    
    const rows = await getTaskLogsByDateRange(startDate as string, endDate as string);
    const timeline: TaskLog[] = rows.map(convertToTaskLog);
    res.json(timeline);
  } catch (error) {
    console.error('Error fetching timeline for date range:', error);
    res.status(500).json({ error: 'Failed to fetch timeline for date range' });
  }
});

// GET /api/timeline/task/:taskId - Get task logs for specific task
router.get('/task/:taskId', async (req: Request, res: Response) => {
  try {
    const { taskId } = req.params;
    const rows = await getTaskLogsByTaskId(taskId);
    const timeline: TaskLog[] = rows.map(convertToTaskLog);
    res.json(timeline);
  } catch (error) {
    console.error('Error fetching timeline for task:', error);
    res.status(500).json({ error: 'Failed to fetch timeline for task' });
  }
});

// GET /api/timeline/today - Get today's task logs
router.get('/today', async (req: Request, res: Response) => {
  try {
    const today = getTodayUTC();
    const rows = await getTaskLogsByDate(today);
    const timeline: TaskLog[] = rows.map(convertToTaskLog);
    res.json(timeline);
  } catch (error) {
    console.error('Error fetching today\'s timeline:', error);
    res.status(500).json({ error: 'Failed to fetch today\'s timeline' });
  }
});

// GET /api/timeline/stats - Get timeline statistics
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const rows = await getAllTaskLogs();
    const timeline: TaskLog[] = rows.map(convertToTaskLog);
    
    // Calculate various statistics
    const totalActions = timeline.length;
    const completions = timeline.filter(log => log.action === 'complete').length;
    const uncompletions = timeline.filter(log => log.action === 'uncomplete').length;
    const totalCoinsEarned = timeline
      .filter(log => log.action === 'complete')
      .reduce((sum, log) => sum + log.coinsChange, 0);
    const totalCoinsLost = timeline
      .filter(log => log.action === 'uncomplete')
      .reduce((sum, log) => sum + Math.abs(log.coinsChange), 0);
    
    // Get unique dates and tasks
    const uniqueDates = [...new Set(timeline.map(log => log.timestamp.split('T')[0]))];
    const uniqueTasks = [...new Set(timeline.map(log => log.taskId))];
    
    // Most active day
    const dateActivity = timeline.reduce((acc, log) => {
      const date = log.timestamp.split('T')[0];
      acc[date] = (acc[date] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
    
    const mostActiveDate = Object.entries(dateActivity)
      .sort(([,a], [,b]) => b - a)[0];
    
    // Most completed task
    const taskCompletions = timeline
      .filter(log => log.action === 'complete')
      .reduce((acc, log) => {
        acc[log.taskName] = (acc[log.taskName] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);
    
    const mostCompletedTask = Object.entries(taskCompletions)
      .sort(([,a], [,b]) => b - a)[0];
    
    const stats = {
      totalActions,
      completions,
      uncompletions,
      totalCoinsEarned,
      totalCoinsLost,
      netCoins: totalCoinsEarned - totalCoinsLost,
      uniqueDates: uniqueDates.length,
      uniqueTasks: uniqueTasks.length,
      mostActiveDate: mostActiveDate ? { date: mostActiveDate[0], actions: mostActiveDate[1] } : null,
      mostCompletedTask: mostCompletedTask ? { task: mostCompletedTask[0], completions: mostCompletedTask[1] } : null,
      averageActionsPerDay: uniqueDates.length > 0 ? totalActions / uniqueDates.length : 0
    };
    
    res.json(stats);
  } catch (error) {
    console.error('Error fetching timeline stats:', error);
    res.status(500).json({ error: 'Failed to fetch timeline stats' });
  }
});

export default router;