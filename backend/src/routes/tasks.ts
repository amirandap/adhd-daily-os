import { Router, Request, Response } from 'express';
import {
  getAllTasks,
  getTaskById,
  insertTask,
  updateTask,
  deleteTask,
  getUserProgressByTaskId,
  type TaskRow,
  type UserProgressRow
} from '../database/database.js';
import type { Task } from '../types.js';
import { getTodayUTC, extractUTCDate } from '../utils/dateUtils.js';

const router = Router();

// Convert database row to Task interface
const convertToTask = async (row: TaskRow): Promise<Task> => {
  // Check if task was completed today (using UTC)
  const today = getTodayUTC();
  const progressRecords = await getUserProgressByTaskId(row.id);
  const completedToday = progressRecords.some((p: UserProgressRow) =>
    p.completed_at && extractUTCDate(p.completed_at) === today && p.completed === 1
  );

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    // NEW: Normalized fields (primary)
    skillId: row.skill_id || undefined,
    taskTypeId: row.task_type_id || undefined,
    // LEGACY: Old fields for backward compatibility
    skill: row.skill_id || undefined,
    categoryId: row.task_type_id || undefined,
    
    coins: row.coins,
    completed: completedToday,
    emoji: row.emoji,
    startTime: row.start_time || undefined,
    endTime: row.end_time || undefined,
    bonusTime: row.bonus_time || undefined,

    // Campos compatibles con el frontend
    icon: row.emoji,
    category: row.skill_id || undefined,
    points: row.coins
  };
};

// GET /api/tasks - Get all tasks
router.get('/', async (req: Request, res: Response) => {
  try {
    console.log('Fetching tasks...');
    const rows = await getAllTasks();
    console.log('Raw rows from database:', rows.length);

    const tasks: Task[] = await Promise.all(rows.map(convertToTask));

    console.log('Mapped tasks:', tasks.length);
    res.json(tasks);
  } catch (error) {
    console.error('Error fetching tasks:', error);
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

// GET /api/tasks/:id - Get task by ID
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const row = await getTaskById(id);

    if (!row) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const task: Task = await convertToTask(row);

    res.json(task);
  } catch (error) {
    console.error('Error fetching task:', error);
    res.status(500).json({ error: 'Failed to fetch task' });
  }
});

// POST /api/tasks - Create new task
router.post('/', async (req: Request, res: Response) => {
  try {
    const { id, name, description, skill, coins, emoji, categoryId, startTime, endTime, bonusTime } = req.body;

    if (!id || !name || !description || !skill || typeof coins !== 'number' || !emoji) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    await insertTask(
      id,
      name,
      description,
      skill,
      coins,
      emoji,
      categoryId || null,
      startTime || null,
      endTime || null,
      bonusTime || 0
    );

    res.status(201).json({ message: 'Task created successfully' });
  } catch (error) {
    console.error('Error creating task:', error);
    if ((error as { code?: string }).code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
      res.status(409).json({ error: 'Task with this ID already exists' });
    } else {
      res.status(500).json({ error: 'Failed to create task' });
    }
  }
});

// PUT /api/tasks/:id - Update task
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, description, skill, coins, emoji, categoryId, startTime, endTime, bonusTime } = req.body;

    if (!name || !description || !skill || typeof coins !== 'number' || !emoji) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Check if task exists first
    const existingTask = await getTaskById(id);
    if (!existingTask) {
      return res.status(404).json({ error: 'Task not found' });
    }

    await updateTask(
      name,
      description,
      skill,
      coins,
      emoji,
      categoryId || null,
      startTime || null,
      endTime || null,
      bonusTime || 0,
      id
    );

    res.json({ message: 'Task updated successfully' });
  } catch (error) {
    console.error('Error updating task:', error);
    res.status(500).json({ error: 'Failed to update task' });
  }
});

// DELETE /api/tasks/:id - Delete task
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    // Check if task exists first
    const existingTask = await getTaskById(id);
    if (!existingTask) {
      return res.status(404).json({ error: 'Task not found' });
    }

    await deleteTask(id);

    res.json({ message: 'Task deleted successfully' });
  } catch (error) {
    console.error('Error deleting task:', error);
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

export default router;