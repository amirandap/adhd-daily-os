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
import { asyncHandler } from '../utils/asyncHandler.js';
import { getConsistencyOverview } from '../services/consistencyService.js';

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

/**
 * GET /api/tasks/consistency
 *
 * Constancia de cada tarea en la ventana móvil: qué días estaba programada,
 * cuáles se completaron, el ratio y el bonus que paga hoy ese ritmo.
 *
 * Alimenta dos cosas a la vez:
 *   · La tira de días en la vista de la niña (el progreso se ve de un vistazo,
 *     sin tener que recordarlo).
 *   · La lista de "tareas en caída" del panel de papá — lo que antes el cron
 *     detectaba para moverle el precio solo, ahora se muestra y decide él.
 *
 * Ruta estática declarada ANTES que cualquier '/:id' para ganar el match.
 */
router.get('/consistency', asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  res.json(await getConsistencyOverview(childId));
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

// PATCH /api/tasks/reorder - Reorder tasks (update display_order)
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

// PATCH /api/tasks/:id - Partial task update
router.patch('/:id', validateParams(schemas.idParam), validateBody(schemas.taskPatch), asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const { id } = req.params;
  const { name, description, skill, coins, emoji, categoryId, startTime, endTime, bonusTime } = req.body;

  const existing = await findRecordsByField<Task>(TABLES.TASKS, 'id', id, true, childId);
  if (existing.length === 0) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }

  const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  if (name !== undefined) patch.name = name;
  if (description !== undefined) patch.description = description;
  if (skill !== undefined) patch.skillId = skill;
  if (categoryId !== undefined) patch.taskTypeId = categoryId;
  if (coins !== undefined) patch.coins = coins;
  if (emoji !== undefined) patch.emoji = emoji;
  if (startTime !== undefined) patch.startTime = startTime || null;
  if (endTime !== undefined) patch.endTime = endTime || null;
  if (bonusTime !== undefined) patch.bonusTime = bonusTime || null;

  await updateRecord(TABLES.TASKS, existing[0].id, toSnakeCase(patch), false, childId);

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

  res.status(204).end();
}));

export default router;
