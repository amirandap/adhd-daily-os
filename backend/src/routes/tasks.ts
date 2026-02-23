import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
  type Task as DatabaseTask,
  type ActivityLog
} from '../services/database.js';
import type { Task } from '../types.js';
import { getTodayUTC, extractUTCDate } from '../utils/dateUtils.js';
import { mapFields, toSnakeCase } from '../utils/mappers.js';
import { validateBody, validateParams, schemas } from '../middleware/validation.js';

// Helper to escape single quotes in SQL strings (used when building filterByFormula)
import { escapeSqlString } from '../services/mysql.js';

const router = Router();

// Convert database record to Task interface (using mappers)
const convertToTask = (
  record: { id: string; fields: any },
  progressMap: Map<string, boolean>
): Task => {
  const task = mapFields<Task>(record);
  const completedToday = progressMap.get(task.id) || false;
  
  return { ...task, completed: completedToday };
};

// GET /api/tasks - Get all tasks (OPTIMIZED: single query for progress)
router.get('/', async (req: Request, res: Response) => {
  try {
    console.log('Fetching tasks from database...');
    
    // 1. Fetch all tasks ordered by display_order (1 request)
    const records = await getAllRecords<Task>(TABLES.TASKS, {
      sort: [{ field: 'display_order', direction: 'asc' }]
    });
    console.log('Raw records from database:', records.length);

    // 2. Fetch ALL today's progress in a single query (1 request instead of N)
    const today = getTodayUTC();
    const allProgress = await getAllRecords<ActivityLog>(
      TABLES.ACTIVITY_LOG,
      { 
        filterByFormula: `AND({timestamp} >= '${today}', {type} = 'task', {action} = 'complete')`,
        useCache: true
      }
    );
    console.log('Today progress records:', allProgress.length);

    // 3. Create lookup map for O(1) access (using mappers)
    const progressMap = new Map<string, boolean>(
      allProgress.map(p => {
        const log = mapFields<any>(p);
        return [log.taskId || '', true];
      })
    );

    // 4. Map tasks without additional queries
    const tasks: Task[] = records.map(record => convertToTask(record, progressMap));

    console.log('Mapped tasks:', tasks.length);
    console.log('✅ Optimization: 2 requests instead of', records.length + 1);
    res.json(tasks);
  } catch (error) {
    console.error('Error fetching tasks from database:', error);
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

// GET /api/tasks/:id - Get task by ID (OPTIMIZED)
router.get('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    // Buscar por task_id field
    const records = await findRecordsByField<Task>(TABLES.TASKS, 'task_id', id);

    if (records.length === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // Obtener progreso de hoy en una sola query
    const today = getTodayUTC();
    // escape values to eliminate quotes
    const safeId = escapeSqlString(id);
    const safeToday = escapeSqlString(today);
    const progressRecords = await getAllRecords<ActivityLog>(
      TABLES.ACTIVITY_LOG,
      { 
        filterByFormula: `AND({task_id} = '${safeId}', {timestamp} >= ${safeToday}, {type} = 'task', {action} = 'complete')`,
        useCache: true
      }
    );
    
    const progressMap = new Map([[id, progressRecords.length > 0]]);
    const task = convertToTask(records[0], progressMap);

    res.json(task);
  } catch (error) {
    console.error('Error fetching task from database:', error);
    res.status(500).json({ error: 'Failed to fetch task' });
  }
});

// POST /api/tasks - Create new task
router.post('/', validateBody(schemas.taskData), async (req: Request, res: Response) => {
  try {
    const { id, name, description, skill, coins, emoji, categoryId, startTime, endTime, bonusTime } = req.body;

    if (!id || !name || !description || !skill || typeof coins !== 'number' || !emoji) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Verificar si ya existe
    const existing = await findRecordsByField<Task>(TABLES.TASKS, 'task_id', id);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Task with this ID already exists' });
    }

    const now = new Date().toISOString();
    
    const dbRecord = toSnakeCase({
      taskId: id,
      name,
      description,
      skillId: skill,
      taskTypeId: categoryId || 'rutinas',
      coins,
      emoji,
      startTime: startTime || undefined,
      endTime: endTime || undefined,
      bonusTime: bonusTime || 0,
      createdAt: now,
      updatedAt: now
    });
    
    await createRecord(TABLES.TASKS, dbRecord);

    res.status(201).json({ message: 'Task created successfully' });
  } catch (error) {
    console.error('Error creating task in database:', error);
    res.status(500).json({ error: 'Failed to create task' });
  }
});

// PUT /api/tasks/:id - Update task
router.put('/:id', validateParams(schemas.idParam), validateBody(schemas.taskData), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, description, skill, coins, emoji, categoryId, startTime, endTime, bonusTime } = req.body;

    if (!name || !description || !skill || typeof coins !== 'number' || !emoji) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Buscar el registro existente
    const existing = await findRecordsByField<Task>(TABLES.TASKS, 'task_id', id);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const recordId = existing[0].id;
    const now = new Date().toISOString();

    const dbUpdate = toSnakeCase({
      name,
      description,
      skillId: skill,
      taskTypeId: categoryId || 'rutinas',
      coins,
      emoji,
      startTime: startTime || undefined,
      endTime: endTime || undefined,
      bonusTime: bonusTime || 0,
      updatedAt: now
    });

    await updateRecord(TABLES.TASKS, recordId, dbUpdate);

    res.json({ message: 'Task updated successfully' });
  } catch (error) {
    console.error('Error updating task in database:', error);
    res.status(500).json({ error: 'Failed to update task' });
  }
});

// DELETE /api/tasks/:id - Delete task
router.delete('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    // Buscar el registro existente
    const existing = await findRecordsByField<Task>(TABLES.TASKS, 'task_id', id);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const recordId = existing[0].id;

    await deleteRecord(TABLES.TASKS, recordId);

    res.json({ message: 'Task deleted successfully' });
  } catch (error) {
    console.error('Error deleting task from database:', error);
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

// PATCH /api/tasks/reorder - Reorder tasks (update display_order)
router.patch('/reorder', async (req: Request, res: Response) => {
  try {
    const { tasks } = req.body;

    if (!Array.isArray(tasks) || tasks.length === 0) {
      return res.status(400).json({ error: 'Tasks array is required' });
    }

    console.log(`Updating display_order for ${tasks.length} tasks...`);

    // Actualizar cada tarea con su nuevo display_order
    const updatePromises = tasks.map(async (task: { id: string; displayOrder: number }) => {
      if (!task.id || typeof task.displayOrder !== 'number') {
        throw new Error('Invalid task data: id and displayOrder are required');
      }

      const now = new Date().toISOString();

      const dbUpdate = toSnakeCase({
        displayOrder: task.displayOrder,
        updatedAt: now
      });

      await updateRecord(TABLES.TASKS, task.id, dbUpdate);

      return task.id;
    });

    await Promise.all(updatePromises);

    console.log('✅ Tasks reordered successfully');
    res.json({ message: 'Tasks reordered successfully' });
  } catch (error) {
    console.error('Error reordering tasks:', error);
    res.status(500).json({ error: 'Failed to reorder tasks' });
  }
});

export default router;
