import { Router, Request, Response } from 'express';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { pool } from '../services/database.js';
import type { Task } from '../types.js';
import { getRoutineDayWindow } from '../services/routine.js';
import { getInapplicableTaskIds } from '../services/taskApplicability.js';
import { mapFields, rowToApi } from '../utils/mappers.js';
import { isDuplicateKeyError } from '../utils/dbErrors.js';
import { validateBody, validateParams, schemas } from '../middleware/validation.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getConsistencyOverview } from '../services/consistencyService.js';
import { toSqlUtc } from '../services/childBalance.js';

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

/** Fila de `tasks` (siempre se lee/escribe con `child_id = ?`). */
type TaskRow = RowDataPacket & Record<string, unknown> & { id: string };

type TaskParam = string | number | boolean | null;

/** Columnas de `tasks` que las rutas pueden escribir (los nombres nunca vienen del cliente). */
const WRITABLE_TASK_COLUMNS = new Set([
  'name', 'description', 'skill_id', 'task_type_id', 'coins', 'emoji', 'start_time', 'end_time',
  'bonus_time', 'days_of_week', 'time_slot_id', 'display_order', 'updated_at',
]);

export async function findTask(id: string, childId: number): Promise<TaskRow | undefined> {
  const [rows] = await pool.execute<TaskRow[]>(
    'SELECT * FROM tasks WHERE id = ? AND child_id = ?',
    [id, childId]
  );
  return rows[0];
}

/** UPDATE parametrizado, limitado al niño; lanza si la tarea no es de ese niño. */
async function updateTask(id: string, childId: number, fields: Record<string, TaskParam>): Promise<void> {
  const columns = Object.keys(fields);
  for (const c of columns) {
    if (!WRITABLE_TASK_COLUMNS.has(c)) throw new Error(`Columna no editable en tasks: ${c}`);
  }
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE tasks SET ${columns.map(c => `${c} = ?`).join(', ')} WHERE id = ? AND child_id = ?`,
    [...columns.map(c => fields[c]), id, childId]
  );
  if (result.affectedRows === 0) {
    throw new Error(`Task ${id} not found for child_id ${childId}`);
  }
}

// Convert database row to Task interface
const convertToTask = (
  row: TaskRow,
  progressMap: Map<string, boolean>
): Task => {
  const task = rowToApi<Task>(row);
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
  const [records] = await pool.execute<TaskRow[]>(
    'SELECT * FROM tasks WHERE child_id = ? ORDER BY display_order ASC',
    [childId]
  );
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
  const { id } = req.params as Record<string, string>;

  const record = await findTask(id, childId);

  if (!record) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }

  const progressMap = await getTodayProgressMap(childId, id);
  const inapplicable = await getInapplicableTaskIds(childId);
  const task = { ...convertToTask(record, progressMap), applicableToday: !inapplicable.has(id) };

  res.json(task);
}));

// GET /api/tasks/:id/price-history - History of price changes for a single task
router.get('/:id/price-history', validateParams(schemas.idParam), asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const { id } = req.params as Record<string, string>;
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
  if (await findTask(id, childId)) {
    res.status(409).json({ error: 'Task with this ID already exists' });
    return;
  }

  const now = toSqlUtc(new Date());

  try {
    await pool.execute(
      `INSERT INTO tasks
         (id, child_id, name, description, skill_id, task_type_id, coins, emoji,
          start_time, end_time, bonus_time, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id, childId, name, description, skill, categoryId || 'rutinas', coins, emoji,
        startTime || null, endTime || null, bonusTime || null, now, now,
      ]
    );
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
  const { id } = req.params as Record<string, string>;
  const { name, description, skill, coins, emoji, categoryId, startTime, endTime, bonusTime, timeSlotId } = req.body;

  // `skill` es opcional: hay tareas sin habilidad (skill_id NULL) y no deben quedar bloqueadas al editarlas
  if (!name || !description || typeof coins !== 'number' || !emoji) {
    res.status(400).json({ error: 'Missing required fields' });
    return;
  }

  // Buscar el registro existente
  if (!(await findTask(id, childId))) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }

  const now = toSqlUtc(new Date());

  await updateTask(id, childId, {
    name,
    description,
    // Sin habilidad en el formulario se conserva la que ya tenga la tarea
    ...(skill ? { skill_id: skill } : {}),
    task_type_id: categoryId || 'rutinas',
    coins,
    emoji,
    start_time: startTime || null,
    end_time: endTime || null,
    bonus_time: bonusTime || null,
    // Solo se toca si el cliente lo envía: un formulario viejo no borra la categoría de incentivo
    ...(timeSlotId !== undefined ? { time_slot_id: timeSlotId } : {}),
    updated_at: now
  });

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

    await updateTask(task.id, childId, {
      display_order: task.displayOrder,
      updated_at: toSqlUtc(new Date())
    });

    return task.id;
  });

  await Promise.all(updatePromises);

  logger.info('✅ Tasks reordered successfully');
  res.json({ message: 'Tasks reordered successfully' });
}));

// PATCH /api/tasks/:id - Partial task update
router.patch('/:id', validateParams(schemas.idParam), validateBody(schemas.taskPatch), asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const { id } = req.params as Record<string, string>;
  const { name, description, skill, coins, emoji, categoryId, startTime, endTime, bonusTime, daysOfWeek, timeSlotId } = req.body;

  if (!(await findTask(id, childId))) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }

  const patch: Record<string, TaskParam> = { updated_at: toSqlUtc(new Date()) };
  if (name !== undefined) patch.name = name;
  if (description !== undefined) patch.description = description;
  if (skill !== undefined) patch.skill_id = skill;
  if (categoryId !== undefined) patch.task_type_id = categoryId;
  if (coins !== undefined) patch.coins = coins;
  if (emoji !== undefined) patch.emoji = emoji;
  if (startTime !== undefined) patch.start_time = startTime || null;
  if (endTime !== undefined) patch.end_time = endTime || null;
  if (bonusTime !== undefined) patch.bonus_time = bonusTime || null;
  if (daysOfWeek !== undefined) patch.days_of_week = daysOfWeek;
  if (timeSlotId !== undefined) patch.time_slot_id = timeSlotId;

  await updateTask(id, childId, patch);

  res.json({ message: 'Task updated successfully' });
}));

// DELETE /api/tasks/:id - Delete task
router.delete('/:id', validateParams(schemas.idParam), asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const { id } = req.params as Record<string, string>;

  const [result] = await pool.execute<ResultSetHeader>(
    'DELETE FROM tasks WHERE id = ? AND child_id = ?',
    [id, childId]
  );
  if (result.affectedRows === 0) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }

  res.status(204).end();
}));

export default router;
