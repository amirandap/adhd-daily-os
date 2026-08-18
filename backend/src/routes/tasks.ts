import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
  pool,
  type ActivityLog
} from '../services/database.js';
import type { Task } from '../types.js';
import { getTodayUTC } from '../utils/dateUtils.js';
import { mapFields, toSnakeCase } from '../utils/mappers.js';
import { isDuplicateKeyError } from '../utils/dbErrors.js';
import { validateBody, validateParams, schemas } from '../middleware/validation.js';
import {
  runDailyAdjustmentForAllChildren,
  reloadDynamicPricingScheduler,
} from '../jobs/dailyPriceAdjustment.js';
import cron from 'node-cron';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buildUpdateSet } from '../utils/sqlUpdateBuilder.js';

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
router.get('/pricing-config', asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const [rows] = await pool.execute(
    `SELECT * FROM dynamic_pricing_config WHERE child_id = ?`,
    [childId]
  );
  const list = rows as any[];
  if (list.length === 0) {
    res.status(404).json({ error: 'No pricing config for this child. Run migration add_dynamic_pricing.sql.' });
    return;
  }
  res.json(mapFields<any>({ id: String(list[0].id), fields: list[0] }));
}));

// PATCH /api/tasks/pricing-config - Update tunable parameters
// (was PUT — only whatever tunable fields are present in the body get
// updated, which is PATCH semantics, not full-resource-replacement PUT)
router.patch('/pricing-config', asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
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

  if (req.body.cronExpression !== undefined && !cron.validate(String(req.body.cronExpression))) {
    res.status(400).json({ error: `Invalid cron expression: "${req.body.cronExpression}"` });
    return;
  }

  const { sets, vals } = buildUpdateSet(req.body, allowed);

  if (sets.length === 0) {
    res.status(400).json({ error: 'No valid fields to update' });
    return;
  }

  vals.push(childId);
  await pool.execute(
    `UPDATE dynamic_pricing_config SET ${sets.join(', ')} WHERE child_id = ?`,
    vals
  );

  // Re-register cron jobs in case schedule/timezone/enabled changed
  reloadDynamicPricingScheduler().catch(err =>
    console.error('[DynamicPricing] reload failed:', err)
  );

  res.json({ message: 'Pricing config updated' });
}));

// POST /api/tasks/pricing/run-now - Manual trigger (parental dashboard)
router.post('/pricing/run-now', asyncHandler(async (_req: Request, res: Response) => {
  await runDailyAdjustmentForAllChildren();
  res.json({ message: 'Dynamic pricing run completed' });
}));

// ============================================
// ⏰ TASK DEADLINE ENFORCEMENT (toggle en DB, ver migration
// add_task_deadline_enforcement.sql). Apagado por defecto: endTime
// deja de bloquear completar una tarea vencida.
// ============================================

// GET /api/tasks/deadline-enforcement - Whether endTime blocks completing a task
router.get('/deadline-enforcement', asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const [rows] = await pool.execute(
    `SELECT enforce_task_deadline FROM task_settings WHERE child_id = ?`,
    [childId]
  );
  const row = (rows as any[])[0];
  res.json({ enforceTaskDeadline: !!row?.enforce_task_deadline });
}));

// PUT /api/tasks/deadline-enforcement - Toggle whether endTime blocks completing a task
router.put('/deadline-enforcement', asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const { enforceTaskDeadline } = req.body as { enforceTaskDeadline?: boolean };
  if (typeof enforceTaskDeadline !== 'boolean') {
    res.status(400).json({ error: 'enforceTaskDeadline debe ser boolean' });
    return;
  }
  await pool.execute(
    `INSERT INTO task_settings (child_id, enforce_task_deadline) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE enforce_task_deadline = VALUES(enforce_task_deadline)`,
    [childId, enforceTaskDeadline]
  );
  res.json({ enforceTaskDeadline });
}));

// GET /api/tasks/price-history - Latest changes across all tasks (parental view)
router.get('/price-history', asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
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
}));

// GET /api/tasks - Get all tasks (OPTIMIZED: single query for progress)
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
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
}));

// GET /api/tasks/:id - Get task by ID (OPTIMIZED)
router.get('/:id', validateParams(schemas.idParam), asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const { id } = req.params;

  // Buscar por id field
  const records = await findRecordsByField<Task>(TABLES.TASKS, 'id', id, true, childId);

  if (records.length === 0) {
    res.status(404).json({ error: 'Task not found' });
    return;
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
}));

// GET /api/tasks/:id/price-history - History of price changes for a single task
router.get('/:id/price-history', validateParams(schemas.idParam), asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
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
}));

// POST /api/tasks - Create new task
router.post('/', validateBody(schemas.taskData), asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const { id, name, description, skill, coins, emoji, categoryId, startTime, endTime, bonusTime } = req.body;

  if (!id || !name || !description || !skill || typeof coins !== 'number' || !emoji) {
    res.status(400).json({ error: 'Missing required fields' });
    return;
  }

  // Verificar si ya existe
  const existing = await findRecordsByField<Task>(TABLES.TASKS, 'id', id, true, childId);
  if (existing.length > 0) {
    res.status(409).json({ error: 'Task with this ID already exists' });
    return;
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

  try {
    await createRecord(TABLES.TASKS, dbRecord, childId);
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      // id is unique table-wide, not just per-child — this id is already
      // taken by a different child/family.
      res.status(409).json({ error: 'Task with this ID already exists' });
      return;
    }
    throw err;
  }

  res.status(201).json({ message: 'Task created successfully' });
}));

// PUT /api/tasks/:id - Update task
// (kept as PUT: validateBody(schemas.taskData) + the manual required-field
// check below require the full resource shape, i.e. true replacement
// semantics — not a partial update, so PUT is the correct verb here)
router.put('/:id', validateParams(schemas.idParam), validateBody(schemas.taskData), asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const { id } = req.params;
  const { name, description, skill, coins, emoji, categoryId, startTime, endTime, bonusTime } = req.body;

  if (!name || !description || !skill || typeof coins !== 'number' || !emoji) {
    res.status(400).json({ error: 'Missing required fields' });
    return;
  }

  // Buscar el registro existente
  const existing = await findRecordsByField<Task>(TABLES.TASKS, 'id', id, true, childId);
  if (existing.length === 0) {
    res.status(404).json({ error: 'Task not found' });
    return;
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
}));

// DELETE /api/tasks/:id - Delete task
router.delete('/:id', validateParams(schemas.idParam), asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const { id } = req.params;

  // Buscar el registro existente
  const existing = await findRecordsByField<Task>(TABLES.TASKS, 'id', id, true, childId);
  if (existing.length === 0) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }

  const recordId = existing[0].id;

  await deleteRecord(TABLES.TASKS, recordId, childId);

  res.json({ message: 'Task deleted successfully' });
}));

// PATCH /api/tasks/reorder - Reorder tasks (update display_order)
// Route-shadowing note: this is a literal/static path registered with
// router.patch(), and there is no router.patch('/:id', ...) registered
// anywhere in this file (only .get/.put/.delete use '/:id'), so there's no
// method+path combination under which an earlier ':id' route could ever
// swallow a PATCH /reorder request — safe regardless of declaration order
// today. If a PATCH '/:id' route is ever added, it MUST be registered after
// this one (or exclude 'reorder' explicitly) to keep that safety.
router.patch('/reorder', asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const { tasks } = req.body;

  if (!Array.isArray(tasks) || tasks.length === 0) {
    res.status(400).json({ error: 'Tasks array is required' });
    return;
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
}));

export default router;
