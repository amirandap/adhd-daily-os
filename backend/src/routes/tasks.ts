import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
  pool,
  DEFAULT_CHILD_ID,
  type ActivityLog
} from '../services/database.js';
import type { Task } from '../types.js';
import { getTodayUTC } from '../utils/dateUtils.js';
import { mapFields, toSnakeCase } from '../utils/mappers.js';
import { validateBody, validateParams, schemas } from '../middleware/validation.js';
import {
  runDailyAdjustmentForAllChildren,
  reloadDynamicPricingScheduler,
} from '../jobs/dailyPriceAdjustment.js';
import cron from 'node-cron';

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

// ============================================
// 🪙 DYNAMIC PRICING ENDPOINTS
// (Defined BEFORE /:id routes so the static paths win the routing match)
// ============================================

// GET /api/tasks/pricing-config - Get the dynamic pricing config for the current child
router.get('/pricing-config', async (req: Request, res: Response) => {
  try {
    const childId = (req as any).childId ?? DEFAULT_CHILD_ID;
    const [rows] = await pool.execute(
      `SELECT * FROM dynamic_pricing_config WHERE child_id = ?`,
      [childId]
    );
    const list = rows as any[];
    if (list.length === 0) {
      return res.status(404).json({ error: 'No pricing config for this child. Run migration add_dynamic_pricing.sql.' });
    }
    res.json(mapFields<any>({ id: String(list[0].id), fields: list[0] }));
  } catch (err) {
    console.error('Error fetching pricing config:', err);
    res.status(500).json({ error: 'Failed to fetch pricing config' });
  }
});

// PUT /api/tasks/pricing-config - Update tunable parameters
router.put('/pricing-config', async (req: Request, res: Response) => {
  try {
    const childId = (req as any).childId ?? DEFAULT_CHILD_ID;
    const allowed: Record<string, string> = {
      enabled: 'enabled',
      rewardsEnabled: 'rewards_enabled',
      lookbackDays: 'lookback_days',
      weightCompletion: 'weight_completion',
      weightDifficulty: 'weight_difficulty',
      weightRedemption: 'weight_redemption',
      completionThresholdLow: 'completion_threshold_low',
      completionThresholdHigh: 'completion_threshold_high',
      rewardThresholdLow: 'reward_threshold_low',
      rewardThresholdHigh: 'reward_threshold_high',
      minMultiplier: 'min_multiplier',
      maxMultiplier: 'max_multiplier',
      maxDailyChange: 'max_daily_change',
      cooldownDays: 'cooldown_days',
      cooldownStrength: 'cooldown_strength',
      idleBoostAfterDays: 'idle_boost_after_days',
      idleBoostStrength: 'idle_boost_strength',
      cronExpression: 'cron_expression',
      cronTimezone: 'cron_timezone',
    };

    const updates: string[] = [];
    const values: any[] = [];

    for (const [camel, col] of Object.entries(allowed)) {
      if (req.body[camel] !== undefined) {
        if (camel === 'cronExpression' && !cron.validate(String(req.body[camel]))) {
          return res.status(400).json({ error: `Invalid cron expression: "${req.body[camel]}"` });
        }
        updates.push(`${col} = ?`);
        values.push(req.body[camel]);
      }
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    values.push(childId);
    await pool.execute(
      `UPDATE dynamic_pricing_config SET ${updates.join(', ')} WHERE child_id = ?`,
      values
    );

    // Re-register cron jobs in case schedule/timezone/enabled changed
    reloadDynamicPricingScheduler().catch(err =>
      console.error('[DynamicPricing] reload failed:', err)
    );

    res.json({ message: 'Pricing config updated' });
  } catch (err) {
    console.error('Error updating pricing config:', err);
    res.status(500).json({ error: 'Failed to update pricing config' });
  }
});

// POST /api/tasks/pricing/run-now - Manual trigger (parental dashboard)
router.post('/pricing/run-now', async (_req: Request, res: Response) => {
  try {
    await runDailyAdjustmentForAllChildren();
    res.json({ message: 'Dynamic pricing run completed' });
  } catch (err) {
    console.error('Error running dynamic pricing:', err);
    res.status(500).json({ error: 'Failed to run dynamic pricing' });
  }
});

// GET /api/tasks/price-history - Latest changes across all tasks (parental view)
router.get('/price-history', async (req: Request, res: Response) => {
  try {
    const childId = (req as any).childId ?? DEFAULT_CHILD_ID;
    const limit = Math.min(parseInt(String(req.query.limit ?? '50'), 10) || 50, 500);
    const [rows] = await pool.execute(
      `SELECT h.*, t.name AS task_name, t.emoji AS task_emoji
       FROM task_price_history h
       LEFT JOIN tasks t ON t.id = h.task_id
       WHERE h.child_id = ?
       ORDER BY h.applied_at DESC
       LIMIT ?`,
      [childId, limit]
    );
    res.json((rows as any[]).map(r => mapFields<any>({ id: String(r.id), fields: r })));
  } catch (err) {
    console.error('Error fetching price history:', err);
    res.status(500).json({ error: 'Failed to fetch price history' });
  }
});

// GET /api/tasks - Get all tasks (OPTIMIZED: single query for progress)
router.get('/', async (req: Request, res: Response) => {
  try {
    const childId = (req as any).childId ?? DEFAULT_CHILD_ID;
    console.log('Fetching tasks from database...');

    // 1. Fetch all tasks ordered by display_order (1 request)
    const records = await getAllRecords<Task>(TABLES.TASKS, {
      sort: [{ field: 'display_order', direction: 'asc' }],
      childId
    });
    console.log('Raw records from database:', records.length);

    // 2. Fetch ALL today's progress in a single query (1 request instead of N)
    const today = getTodayUTC();
    const allProgress = await getAllRecords<ActivityLog>(
      TABLES.ACTIVITY_LOG,
      {
        filterByFormula: `AND({timestamp} >= '${today}', {type} = 'task', {action} = 'complete')`,
        useCache: true,
        childId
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
    const childId = (req as any).childId ?? DEFAULT_CHILD_ID;
    const { id } = req.params;

    // Buscar por id field
    const records = await findRecordsByField<Task>(TABLES.TASKS, 'id', id, true, childId);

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
        useCache: true,
        childId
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

// GET /api/tasks/:id/price-history - History of price changes for a single task
router.get('/:id/price-history', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = (req as any).childId ?? DEFAULT_CHILD_ID;
    const { id } = req.params;
    const limit = Math.min(parseInt(String(req.query.limit ?? '30'), 10) || 30, 200);
    const [rows] = await pool.execute(
      `SELECT * FROM task_price_history
       WHERE task_id = ? AND child_id = ?
       ORDER BY applied_at DESC
       LIMIT ?`,
      [id, childId, limit]
    );
    res.json((rows as any[]).map(r => mapFields<any>({ id: String(r.id), fields: r })));
  } catch (err) {
    console.error('Error fetching task price history:', err);
    res.status(500).json({ error: 'Failed to fetch task price history' });
  }
});

// POST /api/tasks - Create new task
router.post('/', validateBody(schemas.taskData), async (req: Request, res: Response) => {
  try {
    const childId = (req as any).childId ?? DEFAULT_CHILD_ID;
    const { id, name, description, skill, coins, emoji, categoryId, startTime, endTime, bonusTime } = req.body;

    if (!id || !name || !description || !skill || typeof coins !== 'number' || !emoji) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Verificar si ya existe
    const existing = await findRecordsByField<Task>(TABLES.TASKS, 'id', id, true, childId);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Task with this ID already exists' });
    }

    const now = new Date().toISOString();
    
    const dbRecord = {
      id,
      ...toSnakeCase({
        name,
        description,
        skillId: skill,
        taskTypeId: categoryId || 'rutinas',
        coins,
        emoji,
        startTime: startTime || null,
        endTime: endTime || null,
        bonusTime: bonusTime || null,
        createdAt: now,
        updatedAt: now
      })
    };
    
    await createRecord(TABLES.TASKS, dbRecord, childId);

    res.status(201).json({ message: 'Task created successfully' });
  } catch (error) {
    console.error('Error creating task in database:', error);
    res.status(500).json({ error: 'Failed to create task' });
  }
});

// PUT /api/tasks/:id - Update task
router.put('/:id', validateParams(schemas.idParam), validateBody(schemas.taskData), async (req: Request, res: Response) => {
  try {
    const childId = (req as any).childId ?? DEFAULT_CHILD_ID;
    const { id } = req.params;
    const { name, description, skill, coins, emoji, categoryId, startTime, endTime, bonusTime } = req.body;

    if (!name || !description || !skill || typeof coins !== 'number' || !emoji) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Buscar el registro existente
    const existing = await findRecordsByField<Task>(TABLES.TASKS, 'id', id, true, childId);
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
      startTime: startTime || null,
      endTime: endTime || null,
      bonusTime: bonusTime || null,
      updatedAt: now
    });

    await updateRecord(TABLES.TASKS, recordId, dbUpdate, false, childId);

    res.json({ message: 'Task updated successfully' });
  } catch (error) {
    console.error('Error updating task in database:', error);
    res.status(500).json({ error: 'Failed to update task' });
  }
});

// DELETE /api/tasks/:id - Delete task
router.delete('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = (req as any).childId ?? DEFAULT_CHILD_ID;
    const { id } = req.params;

    // Buscar el registro existente
    const existing = await findRecordsByField<Task>(TABLES.TASKS, 'id', id, true, childId);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const recordId = existing[0].id;

    await deleteRecord(TABLES.TASKS, recordId, childId);

    res.json({ message: 'Task deleted successfully' });
  } catch (error) {
    console.error('Error deleting task from database:', error);
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

// PATCH /api/tasks/reorder - Reorder tasks (update display_order)
router.patch('/reorder', async (req: Request, res: Response) => {
  try {
    const childId = (req as any).childId ?? DEFAULT_CHILD_ID;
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

      await updateRecord(TABLES.TASKS, task.id, dbUpdate, false, childId);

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
