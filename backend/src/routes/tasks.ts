import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
  pool
} from '../services/database.js';
import type { Task } from '../types.js';
import { getRoutineDayWindow } from '../services/routine.js';
import { getInapplicableTaskIds } from '../services/taskApplicability.js';
import { mapFields, toSnakeCase } from '../utils/mappers.js';
import { isDuplicateKeyError } from '../utils/dbErrors.js';
import { validateBody, validateParams, schemas } from '../middleware/validation.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getConsistencyOverview } from '../services/consistencyService.js';

import { logger } from '../utils/logger.js';
const router = Router();

async function getTodayProgressMap(childId: number, taskId?: string): Promise<Map<string, boolean>> {
  const now = new Date();
  const { startUtc, endUtc } = await getRoutineDayWindow(childId, now);
  const [rows] = await pool.execute(
    `SELECT task_id, action FROM activity_log
      WHERE child_id=? AND type='task' AND action IN ('complete','uncomplete')
        AND timestamp >= ? AND timestamp < ? AND timestamp <= ?
        ${taskId === undefined ? '' : 'AND task_id=?'}
      ORDER BY timestamp DESC, id DESC`,
    [childId, startUtc, endUtc, now.toISOString().slice(0, 19).replace('T', ' '),
      ...(taskId === undefined ? [] : [taskId])]
  );
  // The latest action wins: undoing a task must clear its completed state.
  const progress = new Map<string, boolean>();
  for (const row of rows as Array<{ task_id: string | null; action: string }>) {
    if (row.task_id && !progress.has(row.task_id)) {
      progress.set(row.task_id, row.action === 'complete');
    }
  }
  return progress;
}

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
  logger.info('Fetching tasks from database...');

  // 1. Fetch all tasks ordered by display_order (1 request)
  const records = await getAllRecords<Task>(TABLES.TASKS, {
    sort: [{ field: 'display_order', direction: 'asc' }],
    childId
  });
  logger.info('Raw records from database:', records.length);

  // 2. Resolve the last action in the child's local day in one query.
  const progressMap = await getTodayProgressMap(childId);

  // 4. Map tasks without additional queries
  const inapplicable = await getInapplicableTaskIds(childId);
  const tasks: Task[] = records.map(record => ({ ...convertToTask(record, progressMap), applicableToday: !inapplicable.has(record.id) }));

  logger.info('Mapped tasks:', tasks.length);
  logger.info('✅ Optimization: 2 requests instead of', records.length + 1);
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

  const progressMap = await getTodayProgressMap(childId, id);
  const inapplicable = await getInapplicableTaskIds(childId);
  const task = { ...convertToTask(records[0], progressMap), applicableToday: !inapplicable.has(id) };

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
  const { name, description, skill, coins, emoji, categoryId, startTime, endTime, bonusTime, timeSlotId } = req.body;

  // `skill` es opcional: hay tareas sin habilidad (skill_id NULL) y no deben quedar bloqueadas al editarlas
  if (!name || !description || typeof coins !== 'number' || !emoji) {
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
    // Sin habilidad en el formulario se conserva la que ya tenga la tarea
    ...(skill ? { skillId: skill } : {}),
    taskTypeId: categoryId || 'rutinas',
    coins,
    emoji,
    startTime: startTime || null,
    endTime: endTime || null,
    bonusTime: bonusTime || null,
    // Solo se toca si el cliente lo envía: un formulario viejo no borra la categoría de incentivo
    ...(timeSlotId !== undefined ? { timeSlotId } : {}),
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

  logger.info(`Updating display_order for ${tasks.length} tasks...`);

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

  logger.info('✅ Tasks reordered successfully');
  res.json({ message: 'Tasks reordered successfully' });
}));

// PATCH /api/tasks/:id - Partial task update
router.patch('/:id', validateParams(schemas.idParam), validateBody(schemas.taskPatch), asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const { id } = req.params;
  const { name, description, skill, coins, emoji, categoryId, startTime, endTime, bonusTime, daysOfWeek, timeSlotId } = req.body;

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
  if (daysOfWeek !== undefined) patch.daysOfWeek = daysOfWeek;
  if (timeSlotId !== undefined) patch.timeSlotId = timeSlotId;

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
