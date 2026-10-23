import { z } from 'zod';
import { pool } from './database.js';

const identifier = z.string().trim().min(1).max(100).regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/);
const referenceId = z.string().trim().min(1).max(50);
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const calendarLink = z.object({
  uid: z.string().trim().min(1).max(1024),
  title: z.string().trim().min(1).max(200),
  anchor: z.enum(['start', 'end']),
  offsetMinutes: z.number().int().min(-1440).max(1440),
  onMissing: z.enum(['fallback', 'skip']).optional(),
}).strict();

const block = z.object({
  id: identifier,
  kind: z.enum(['task', 'shop', 'incentive']),
  title: z.string().trim().min(1).max(200),
  taskId: referenceId.optional(),
  categoryIds: z.array(referenceId).max(100).optional(),
  daysOfWeek: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  startTime: time,
  endTime: time,
  calendarLink: calendarLink.optional(),
  /** Solo 'incentive': se abre antes de su hora si ya se completaron las tareas anteriores de la ruta. */
  earlyUnlock: z.boolean().optional(),
}).strict().superRefine((value, ctx) => {
  const invalid = (message: string, path: string[]) => ctx.addIssue({ code: 'custom', message, path });
  if (value.endTime <= value.startTime) invalid('La hora final debe ser posterior, dentro del mismo día.', ['endTime']);
  if (new Set(value.daysOfWeek).size !== value.daysOfWeek.length) invalid('No repitas los días.', ['daysOfWeek']);
  if (value.earlyUnlock !== undefined && value.kind !== 'incentive') invalid('La apertura anticipada solo aplica a los bloques de incentivos.', ['earlyUnlock']);
  if (value.kind === 'task') {
    if (!value.taskId) invalid('Selecciona una tarea.', ['taskId']);
    if (value.categoryIds !== undefined) invalid('Una tarea no tiene categorías de tienda.', ['categoryIds']);
  } else {
    // 'shop' ofrece premios y 'incentive' tareas de incentivo; ambos eligen categorías y usan horario fijo.
    const what = value.kind === 'shop' ? 'tienda' : 'incentivos';
    if (!value.categoryIds?.length) invalid(`Selecciona al menos una categoría de ${what}.`, ['categoryIds']);
    if (new Set(value.categoryIds).size !== value.categoryIds?.length) invalid('No repitas las categorías.', ['categoryIds']);
    if (value.taskId !== undefined) invalid(`Un bloque de ${what} no tiene tarea.`, ['taskId']);
    if (value.calendarLink !== undefined) invalid(`El bloque de ${what} usa un horario fijo.`, ['calendarLink']);
  }
});

export const routineScheduleSchema = z.object({
  enabled: z.boolean(),
  name: z.string().trim().min(1).max(120),
  timeZone: z.string().min(1).max(100).refine(value => {
    try { new Intl.DateTimeFormat('en-US', { timeZone: value }).format(); return true; }
    catch { return false; }
  }, 'La zona horaria no es válida.'),
  revision: z.number().int().min(0).max(2_147_483_646),
  blocks: z.array(block).max(100),
}).strict().superRefine((value, ctx) => {
  if (value.enabled && !value.blocks.length) {
    ctx.addIssue({ code: 'custom', path: ['blocks'], message: 'Agrega un bloque antes de activar la rutina.' });
  }
  const ids = new Set<string>();
  const taskDays = new Map<string, Set<number>>();
  value.blocks.forEach((entry, index) => {
    if (ids.has(entry.id)) ctx.addIssue({ code: 'custom', path: ['blocks', index, 'id'], message: 'El identificador del bloque está repetido.' });
    ids.add(entry.id);
    if (entry.taskId) {
      // La misma tarea puede repetirse con otro horario solo en días distintos.
      const used = taskDays.get(entry.taskId) ?? new Set<number>();
      if (entry.daysOfWeek.some(day => used.has(day))) ctx.addIssue({ code: 'custom', path: ['blocks', index, 'taskId'], message: 'Una tarea no puede repetirse el mismo día.' });
      entry.daysOfWeek.forEach(day => used.add(day));
      taskDays.set(entry.taskId, used);
    }
  });
});

export type RoutineSchedule = z.infer<typeof routineScheduleSchema>;
export type RoutineBlock = RoutineSchedule['blocks'][number];
export interface RoutineShopAccess {
  blockId: string;
  categoryIds: string[];
  startTime: string;
  endTime: string;
}
export interface RoutineState {
  childId: number;
  schedule: RoutineSchedule | null;
  completedTaskIds: string[];
  completedBlockIds: string[];
  date: string;
  shopAccess: RoutineShopAccess[];
}

export class RoutineError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
    this.name = 'RoutineError';
  }
}

export interface RoutineDatabase {
  execute(sql: string, values?: unknown[]): Promise<unknown>;
}

function databaseError(error: unknown): never {
  if ((error as { code?: string })?.code === 'ER_NO_SUCH_TABLE') {
    throw new RoutineError(503, 'ROUTINE_MIGRATION_REQUIRED', 'El horario necesita la migración 012 antes de poder utilizarse.');
  }
  throw error;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function localParts(now: Date, timeZone: string): { date: string; time: string } {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    formatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(now);
  const part = (type: string) => parts.find(item => item.type === type)!.value;
  return { date: `${part('year')}-${part('month')}-${part('day')}`, time: `${part('hour')}:${part('minute')}` };
}

const sqlTime = (now: Date) => now.toISOString().slice(0, 19).replace('T', ' ');

/** Local midnight boundaries are found as instants, so DST days can be 23/25 hours. */
export function routineLocalDay(now: Date, timeZone: string) {
  const local = localParts(now, timeZone);
  const next = new Date(`${local.date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const boundary = (date: string) => {
    let low = Math.floor((now.getTime() - 48 * 3_600_000) / 1000);
    let high = Math.floor((now.getTime() + 48 * 3_600_000) / 1000);
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (localParts(new Date(middle * 1000), timeZone).date >= date) high = middle;
      else low = middle + 1;
    }
    return sqlTime(new Date(low * 1000));
  };
  return {
    ...local,
    weekday: new Date(`${local.date}T12:00:00Z`).getUTCDay() || 7,
    startUtc: boundary(local.date), endUtc: boundary(next.toISOString().slice(0, 10)),
  };
}

/** Shared task/progress boundary; legacy families work before migration 012. */
export async function getRoutineDayWindow(
  childId: number, now: Date = new Date(), db: RoutineDatabase = pool,
) {
  let timeZone = 'America/Santo_Domingo';
  try {
    const [rows] = await db.execute(
      'SELECT time_zone FROM routine_schedules WHERE child_id=?', [childId],
    ) as [Array<{ time_zone: string }>, unknown];
    if (rows[0]) timeZone = rows[0].time_zone;
  } catch (error) {
    if ((error as { code?: string })?.code !== 'ER_NO_SUCH_TABLE') throw error;
  }
  return routineLocalDay(now, timeZone);
}

/**
 * Array order is the linear routine. Finished/expired blocks do not block the next.
 * iCal links position TASKS visually on the client; the server does not fetch
 * private calendars, so linked tasks cannot block shops using fallback times.
 * Required task completion belongs in reward prerequisites. Shop windows and
 * unlinked task/shop precedence always use the saved fixed times.
 * This same policy gates direct /tienda purchases on the server.
 */
export function getRoutineShopAccess(
  schedule: RoutineSchedule | null,
  completedTaskIds: string[],
  completedBlockIds: string[],
  now: Date = new Date(),
): RoutineShopAccess[] {
  if (!schedule?.enabled) return [];
  const local = localParts(now, schedule.timeZone);
  const weekday = new Date(`${local.date}T12:00:00Z`).getUTCDay() || 7;
  for (const entry of schedule.blocks) {
    // Los bloques de incentivos no forman parte de la rutina lineal ni de la puerta de la tienda.
    if (entry.kind === 'incentive') continue;
    if (!entry.daysOfWeek.includes(weekday) || entry.endTime <= local.time) continue;
    if (entry.kind === 'task' && entry.calendarLink) continue;
    if (entry.kind === 'task' && completedTaskIds.includes(entry.taskId!)) continue;
    if (entry.kind === 'shop' && completedBlockIds.includes(entry.id)) continue;
    if (entry.kind !== 'shop' || entry.startTime > local.time) return [];
    return [{ blockId: entry.id, categoryIds: entry.categoryIds!, startTime: entry.startTime, endTime: entry.endTime }];
  }
  return [];
}

async function readSchedule(childId: number, db: RoutineDatabase): Promise<RoutineSchedule | null> {
  try {
    const [rows] = await db.execute(
      'SELECT enabled, name, time_zone, revision, blocks FROM routine_schedules WHERE child_id=?', [childId],
    ) as [Array<{ enabled: number; name: string; time_zone: string; revision: number; blocks: unknown }>, unknown];
    const row = rows[0];
    if (!row) return null;
    const parsed = routineScheduleSchema.safeParse({
      enabled: Boolean(row.enabled), name: row.name, timeZone: row.time_zone,
      revision: Number(row.revision), blocks: typeof row.blocks === 'string' ? JSON.parse(row.blocks) : row.blocks,
    });
    if (!parsed.success) throw new RoutineError(503, 'ROUTINE_INVALID_STORED_SCHEDULE', 'El horario guardado necesita una revisión del adulto.');
    return parsed.data;
  } catch (error) { return databaseError(error); }
}

export async function getRoutineState(
  childId: number, now: Date = new Date(), db: RoutineDatabase = pool,
): Promise<RoutineState> {
  const schedule = await readSchedule(childId, db);
  const day = routineLocalDay(now, schedule?.timeZone ?? 'America/Santo_Domingo');
  if (!schedule) return { childId, schedule: null, date: day.date, completedTaskIds: [], completedBlockIds: [], shopAccess: [] };
  try {
    const [events] = await db.execute(
      `SELECT task_id, action FROM activity_log
        WHERE child_id=? AND type='task' AND action IN ('complete','uncomplete')
          AND timestamp >= ? AND timestamp < ? AND timestamp <= ?
        ORDER BY timestamp DESC, id DESC`,
      [childId, day.startUtc, day.endUtc, sqlTime(now)],
    ) as [Array<{ task_id: string | null; action: string }>, unknown];
    const latest = new Map<string, string>();
    for (const event of events) if (event.task_id && !latest.has(event.task_id)) latest.set(event.task_id, event.action);
    const completedTaskIds = [...latest].filter(([, action]) => action === 'complete').map(([taskId]) => taskId);
    const [advances] = await db.execute(
      `SELECT block_id FROM routine_block_progress
        WHERE child_id=? AND local_date=? AND schedule_revision=?`,
      [childId, day.date, schedule.revision],
    ) as [Array<{ block_id: string }>, unknown];
    const completedBlockIds = [
      ...schedule.blocks.filter(entry => entry.kind === 'task' && completedTaskIds.includes(entry.taskId!)).map(entry => entry.id),
      ...advances.map(entry => entry.block_id),
    ];
    return { childId, schedule, completedTaskIds, completedBlockIds, date: day.date,
      shopAccess: getRoutineShopAccess(schedule, completedTaskIds, completedBlockIds, now) };
  } catch (error) { return databaseError(error); }
}

/** Header que envía el cliente cuando el canje se hace desde /horario. */
export const ROUTINE_MODE_HEADER = 'x-routine-mode';
export const isRoutineModeRequest = (value: string | undefined): boolean => value === '1';

/** ¿Tiene el horario algún bloque programado hoy (en la zona del horario)? */
export function hasRoutineBlocksToday(schedule: RoutineSchedule, now: Date = new Date()): boolean {
  const { weekday } = routineLocalDay(now, schedule.timeZone);
  return schedule.blocks.some(entry => entry.kind !== 'incentive' && entry.daysOfWeek.includes(weekday));
}

/**
 * Called before purchase and again inside the existing per-child redeem mutex.
 *
 * El horario es una vista ALTERNATIVA (/horario): solo restringe los canjes hechos desde ahí
 * (`routineMode`). La vista clásica y los días sin bloques no se bloquean. Es una regla de
 * experiencia, no de seguridad: quien omita la cabecera canjea como en la vista clásica.
 */
export async function assertRoutineRewardAccess(
  childId: number, categoryId: string | undefined, routineMode = false, now: Date = new Date(),
): Promise<void> {
  if (!routineMode) return;
  const state = await getRoutineState(childId, now);
  if (!state.schedule?.enabled || !hasRoutineBlocksToday(state.schedule, now)) return;
  if (!categoryId || !state.shopAccess.some(entry => entry.categoryIds.includes(categoryId))) {
    throw new RoutineError(409, 'ROUTINE_SHOP_CLOSED', 'Esta categoría de la tienda se abre en su espacio de la rutina.');
  }
}

export async function saveRoutineSchedule(childId: number, organizationId: string, schedule: RoutineSchedule): Promise<void> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // Lock the parent child row as well: serializes first INSERTs and advances.
    // Never keep a JWT-derived child belonging to a different parent session org.
    const [children] = await connection.execute(
      'SELECT id FROM children WHERE id=? AND organization_id=? FOR UPDATE', [childId, organizationId],
    ) as any[];
    if (!children.length) throw new RoutineError(403, 'ROUTINE_CHILD_FORBIDDEN', 'Este perfil no pertenece a tu familia.');
    const existing = await readSchedule(childId, connection);
    if ((existing?.revision ?? 0) !== schedule.revision) {
      throw new RoutineError(409, 'ROUTINE_REVISION_CONFLICT', 'El horario cambió. Recárgalo antes de guardar.', { revision: existing?.revision ?? 0 });
    }
    const taskIds = [...new Set(schedule.blocks.flatMap(entry => entry.taskId ? [entry.taskId] : []))];
    if (taskIds.length) {
      const [tasks] = await connection.execute(
        `SELECT id FROM tasks WHERE child_id=? AND id IN (${taskIds.map(() => '?').join(',')})`, [childId, ...taskIds],
      ) as any[];
      if (tasks.length !== taskIds.length) throw new RoutineError(400, 'ROUTINE_INVALID_TASK', 'Una tarea del horario no pertenece a este perfil o ya no existe.');
    }
    // Cada tipo de bloque solo puede usar categorías pensadas para lo suyo:
    // tienda → premios (rewards/both), incentivos → tareas (tasks/both).
    // Las columnas aplicables son constantes del código (nunca entrada del usuario): van literales en el SQL.
    const categoryChecks = [
      { kind: 'shop', applicable: `'rewards','both'`, message: 'Selecciona categorías de tienda existentes.' },
      { kind: 'incentive', applicable: `'tasks','both'`, message: 'Selecciona categorías de incentivos existentes.' },
    ] as const;
    for (const check of categoryChecks) {
      const categoryIds = [...new Set(schedule.blocks.filter(entry => entry.kind === check.kind).flatMap(entry => entry.categoryIds ?? []))];
      if (!categoryIds.length) continue;
      const [categories] = await connection.execute(
        `SELECT id FROM categories WHERE type='time_slot' AND applicable_to IN (${check.applicable})
           AND id IN (${categoryIds.map(() => '?').join(',')})`, categoryIds,
      ) as any[];
      if (categories.length !== categoryIds.length) throw new RoutineError(400, 'ROUTINE_INVALID_CATEGORY', check.message);
    }
    await connection.execute(
      `INSERT INTO routine_schedules (child_id, enabled, name, time_zone, revision, blocks)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE enabled=VALUES(enabled), name=VALUES(name), time_zone=VALUES(time_zone),
         revision=VALUES(revision), blocks=VALUES(blocks)`,
      [childId, schedule.enabled ? 1 : 0, schedule.name, schedule.timeZone, schedule.revision + 1, JSON.stringify(schedule.blocks)],
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    databaseError(error);
  } finally { connection.release(); }
}

export async function advanceRoutineBlock(childId: number, blockId: string, action: 'visited' | 'skipped'): Promise<RoutineState> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute('SELECT id FROM children WHERE id=? FOR UPDATE', [childId]);
    const state = await getRoutineState(childId, new Date(), connection);
    if (!state.schedule?.enabled) throw new RoutineError(409, 'ROUTINE_NOT_ENABLED', 'No hay una rutina activa.');
    const entry = state.schedule.blocks.find(item => item.id === blockId && item.kind === 'shop');
    if (!entry) throw new RoutineError(404, 'ROUTINE_BLOCK_NOT_FOUND', 'Ese espacio de tienda no existe.');
    if (state.completedBlockIds.includes(blockId)) { await connection.commit(); return state; }
    if (!state.shopAccess.some(item => item.blockId === blockId)) {
      throw new RoutineError(409, 'ROUTINE_BLOCK_LOCKED', 'Este espacio todavía no está disponible.');
    }
    await connection.execute(
      `INSERT INTO routine_block_progress (child_id, local_date, schedule_revision, block_id, action)
         VALUES (?, ?, ?, ?, ?)`, [childId, state.date, state.schedule.revision, blockId, action],
    );
    await connection.commit();
    return getRoutineState(childId);
  } catch (error) {
    await connection.rollback();
    return databaseError(error);
  } finally { connection.release(); }
}
