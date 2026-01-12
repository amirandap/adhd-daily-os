import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
  type AirtableTask,
  type AirtableUserProgress
} from '../services/airtable.js';
import type { Task } from '../types.js';
import { getTodayUTC, extractUTCDate } from '../utils/dateUtils.js';

const router = Router();

// Convert Airtable record to Task interface (optimized version without query)
const convertToTask = (
  record: { id: string; fields: AirtableTask },
  progressMap: Map<string, boolean>
): Task => {
  const fields = record.fields;
  const completedToday = progressMap.get(fields.task_id) || false;

  return {
    id: fields.task_id,
    name: fields.name,
    description: fields.description,
    // NEW: Normalized fields (primary)
    skillId: fields.skill_id || undefined,
    taskTypeId: fields.task_type_id || undefined,
    // LEGACY: Old fields for backward compatibility
    skill: fields.skill_id || undefined,
    categoryId: fields.task_type_id || undefined,
    
    coins: fields.coins,
    completed: completedToday,
    emoji: fields.emoji,
    startTime: fields.start_time || undefined,
    endTime: fields.end_time || undefined,
    bonusTime: fields.bonus_time || undefined,

    // Campos compatibles con el frontend
    icon: fields.emoji,
    category: fields.skill_id || undefined,
    points: fields.coins
  };
};

// Legacy version for single task lookup (still async for backwards compatibility)
const convertToTaskLegacy = async (record: { id: string; fields: AirtableTask }): Promise<Task> => {
  const today = getTodayUTC();
  const progressRecords = await findRecordsByField<AirtableUserProgress>(
    TABLES.USER_PROGRESS,
    'task_id',
    record.fields.task_id
  );
  
  const completedToday = progressRecords.some(p => 
    p.fields.completed_at && extractUTCDate(p.fields.completed_at) === today && p.fields.completed
  );

  const progressMap = new Map([[record.fields.task_id, completedToday]]);
  return convertToTask(record, progressMap);
};

// GET /api/tasks - Get all tasks (OPTIMIZED: single query for progress)
router.get('/', async (req: Request, res: Response) => {
  try {
    console.log('Fetching tasks from Airtable...');
    
    // 1. Fetch all tasks (1 request)
    const records = await getAllRecords<AirtableTask>(TABLES.TASKS);
    console.log('Raw records from Airtable:', records.length);

    // 2. Fetch ALL today's progress in a single query (1 request instead of N)
    const today = getTodayUTC();
    const allProgress = await getAllRecords<AirtableUserProgress>(
      TABLES.USER_PROGRESS,
      { 
        filterByFormula: `AND({completed_at} >= '${today}', {completed} = TRUE())`,
        useCache: true
      }
    );
    console.log('Today progress records:', allProgress.length);

    // 3. Create lookup map for O(1) access
    const progressMap = new Map<string, boolean>(
      allProgress.map(p => [p.fields.task_id, p.fields.completed])
    );

    // 4. Map tasks without additional queries
    const tasks: Task[] = records.map(record => convertToTask(record, progressMap));

    console.log('Mapped tasks:', tasks.length);
    console.log('✅ Optimization: 2 requestLegacys instead of', records.length + 1);
    res.json(tasks);
  } catch (error) {
    console.error('Error fetching tasks from Airtable:', error);
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

// GET /api/tasks/:id - Get task by ID
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    // Buscar por task_id field
    const records = await findRecordsByField<AirtableTask>(TABLES.TASKS, 'task_id', id);

    if (records.length === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const task: Task = await convertToTaskLegacy(records[0]);

    res.json(task);
  } catch (error) {
    console.error('Error fetching task from Airtable:', error);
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

    // Verificar si ya existe
    const existing = await findRecordsByField<AirtableTask>(TABLES.TASKS, 'task_id', id);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Task with this ID already exists' });
    }

    const now = new Date().toISOString();
    
    await createRecord<AirtableTask>(TABLES.TASKS, {
      task_id: id,
      name,
      description,
      skill_id: skill,
      task_type_id: categoryId || 'rutinas',
      coins,
      emoji,
      start_time: startTime || undefined,
      end_time: endTime || undefined,
      bonus_time: bonusTime || 0,
      created_at: now,
      updated_at: now
    });

    res.status(201).json({ message: 'Task created successfully' });
  } catch (error) {
    console.error('Error creating task in Airtable:', error);
    res.status(500).json({ error: 'Failed to create task' });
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

    // Buscar el registro existente
    const existing = await findRecordsByField<AirtableTask>(TABLES.TASKS, 'task_id', id);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const recordId = existing[0].id;
    const now = new Date().toISOString();

    await updateRecord<AirtableTask>(TABLES.TASKS, recordId, {
      name,
      description,
      skill_id: skill,
      task_type_id: categoryId || 'rutinas',
      coins,
      emoji,
      start_time: startTime || undefined,
      end_time: endTime || undefined,
      bonus_time: bonusTime || 0,
      updated_at: now
    });

    res.json({ message: 'Task updated successfully' });
  } catch (error) {
    console.error('Error updating task in Airtable:', error);
    res.status(500).json({ error: 'Failed to update task' });
  }
});

// DELETE /api/tasks/:id - Delete task
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    // Buscar el registro existente
    const existing = await findRecordsByField<AirtableTask>(TABLES.TASKS, 'task_id', id);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const recordId = existing[0].id;

    await deleteRecord(TABLES.TASKS, recordId);

    res.json({ message: 'Task deleted successfully' });
  } catch (error) {
    console.error('Error deleting task from Airtable:', error);
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

export default router;
