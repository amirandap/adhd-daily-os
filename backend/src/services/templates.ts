/**
 * Exportar / importar la configuración (plantilla) de un niño.
 *
 * El JSON exportado NO lleva ids, ids de niño/organización, saldos ni historial:
 * solo tareas, premios, castigos y las categorías que usan (por nombre). Las
 * categorías son globales (sin organización) y se exportan únicamente las que
 * este niño usa. Importar nunca pisa lo existente: los duplicados por nombre se
 * omiten y se reportan.
 */
import crypto from 'crypto';
import { z } from 'zod';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { pool } from './database.js';
import { withChildTransaction } from './childBalance.js';

export const TEMPLATE_VERSION = 1;
export const MAX_TASKS = 200;
export const MAX_REWARDS = 200;
export const MAX_CATEGORIES = 100;
export const MAX_PUNISHMENTS = 100;

/** Quita caracteres de control y `<`/`>`; colapsa espacios. */
export const sanitizeText = (s: string): string =>
  s.replace(/[\p{Cc}<>]/gu, ' ').replace(/\s+/g, ' ').trim();

const text = (max: number) =>
  z.string().max(max * 2).transform(sanitizeText).pipe(z.string().min(1, 'Texto vacío').max(max));
const optText = (max: number) =>
  z.string().max(max * 2).transform(sanitizeText).pipe(z.string().max(max)).nullish().transform(v => v || null);
const emoji = z.string().transform(sanitizeText)
  .pipe(z.string().min(1).refine(s => [...s].length <= 8, 'Emoji inválido'));
const smallUint = z.number().int().min(1).max(65535);
const optLimit = smallUint.nullish().transform(v => v ?? null);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Hora inválida (HH:MM)')
  .transform(s => (s.length === 5 ? `${s}:00` : s));

export const categorySchema = z.object({
  name: text(100),
  emoji,
  type: z.enum(['skill', 'task_type', 'reward_type', 'time_slot']),
  applicableTo: z.enum(['tasks', 'rewards', 'both']).default('both'),
});

export const taskSchema = z.object({
  name: text(150),
  description: optText(1000),
  emoji,
  coins: smallUint.max(1000),
  skill: optText(100),
  taskType: optText(100),
  timeSlot: optText(100),
  daysOfWeek: z.string().regex(/^[1-7](,[1-7]){0,6}$/, 'Días inválidos').nullish().transform(v => v ?? null),
  startTime: time.nullish().transform(v => v ?? null),
  endTime: time.nullish().transform(v => v ?? null),
  bonusTime: optLimit,
  isShared: z.boolean().default(false),
}).refine(t => (t.startTime === null) === (t.endTime === null), 'Hora de inicio y fin van juntas')
  .refine(t => t.startTime === null || t.endTime! > t.startTime, 'La hora de fin debe ser posterior al inicio');

export const rewardSchema = z.object({
  name: text(150),
  emoji,
  cost: smallUint,
  rewardType: optText(100),
  timeSlot: optText(100),
  dailyRedeemLimit: optLimit,
  weeklyRedeemLimit: optLimit,
  globalRedeemLimit: optLimit,
  isShared: z.boolean().default(false),
});

export const punishmentSchema = z.object({
  name: text(255),
  emoji,
  cost: z.number().int().min(1).max(10000),
  description: optText(1000),
});

export const templateSchema = z.object({
  version: z.literal(TEMPLATE_VERSION),
  tasks: z.array(taskSchema).max(MAX_TASKS).default([]),
  rewards: z.array(rewardSchema).max(MAX_REWARDS).default([]),
  categories: z.array(categorySchema).max(MAX_CATEGORIES).default([]),
  punishments: z.array(punishmentSchema).max(MAX_PUNISHMENTS).default([]),
});

export type TemplateData = z.output<typeof templateSchema>;
export type TemplateInput = z.input<typeof templateSchema>;

/** Clave de comparación de nombres: sin acentos, minúsculas (como la collation de la BD). */
export const nameKey = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export interface ImportSection { created: number; skipped: string[] }
export interface ImportReport {
  dryRun: boolean;
  tasks: ImportSection;
  rewards: ImportSection;
  punishments: ImportSection;
  categories: ImportSection;
}

const hhmm = (v: unknown): string | null => (v ? String(v).slice(0, 8) : null);
const orNull = <T>(v: T | null | undefined): T | null => (v === undefined ? null : v);

// ─── Exportar ───────────────────────────────────────────────────────────────

export async function exportTemplate(childId: number): Promise<TemplateInput> {
  const [taskRows] = await pool.execute<RowDataPacket[]>(
    `SELECT name, description, emoji, coins, skill_id, task_type_id, time_slot_id, days_of_week,
            start_time, end_time, bonus_time, is_shared
       FROM tasks WHERE child_id = ? ORDER BY display_order, name`, [childId]);
  const [rewardRows] = await pool.execute<RowDataPacket[]>(
    `SELECT name, emoji, cost, reward_type_id, time_slot_id, daily_redeem_limit, weekly_redeem_limit,
            global_redeem_limit, is_shared
       FROM rewards WHERE child_id = ? ORDER BY cost, name`, [childId]);
  const [punishmentRows] = await pool.execute<RowDataPacket[]>(
    `SELECT name, emoji, cost, description FROM punishments WHERE child_id = ? ORDER BY display_order, name`, [childId]);

  const used = new Set<string>();
  for (const r of [...taskRows, ...rewardRows]) {
    for (const k of ['skill_id', 'task_type_id', 'reward_type_id', 'time_slot_id']) if (r[k]) used.add(String(r[k]));
  }
  // Solo las categorías que usa este niño (categories es global: no filtrar = filtrar datos de otras familias).
  let catRows: RowDataPacket[] = [];
  if (used.size > 0) {
    const ids = [...used];
    [catRows] = await pool.execute<RowDataPacket[]>(
      `SELECT id, name, emoji, type, applicable_to FROM categories WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
  }
  const catName = new Map(catRows.map(c => [String(c.id), String(c.name)]));
  const ref = (id: unknown) => (id ? catName.get(String(id)) ?? null : null);

  return {
    version: TEMPLATE_VERSION,
    tasks: taskRows.map(t => ({
      name: t.name, description: t.description ?? null, emoji: t.emoji, coins: Number(t.coins),
      skill: ref(t.skill_id), taskType: ref(t.task_type_id), timeSlot: ref(t.time_slot_id),
      daysOfWeek: t.days_of_week || null, startTime: hhmm(t.start_time), endTime: hhmm(t.end_time),
      bonusTime: t.bonus_time ?? null, isShared: Boolean(t.is_shared),
    })),
    rewards: rewardRows.map(r => ({
      name: r.name, emoji: r.emoji, cost: Number(r.cost),
      rewardType: ref(r.reward_type_id), timeSlot: ref(r.time_slot_id),
      dailyRedeemLimit: r.daily_redeem_limit ?? null, weeklyRedeemLimit: r.weekly_redeem_limit ?? null,
      globalRedeemLimit: r.global_redeem_limit ?? null, isShared: Boolean(r.is_shared),
    })),
    categories: catRows.map(c => ({
      name: c.name, emoji: c.emoji, type: c.type, applicableTo: c.applicable_to,
    })),
    punishments: punishmentRows.map(p => ({
      name: p.name, emoji: p.emoji, cost: Number(p.cost), description: p.description ?? null,
    })),
  };
}

// ─── Importar ───────────────────────────────────────────────────────────────

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;

async function existingNames(conn: PoolConnection, table: 'tasks' | 'rewards' | 'punishments', childId: number) {
  const [rows] = await conn.execute<RowDataPacket[]>(`SELECT name FROM ${table} WHERE child_id = ?`, [childId]);
  return new Set(rows.map(r => nameKey(String(r.name))));
}

async function maxOrder(conn: PoolConnection, table: 'tasks' | 'punishments', childId: number): Promise<number> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT COALESCE(MAX(display_order), 0) AS m FROM ${table} WHERE child_id = ?`, [childId]);
  return Number(rows[0]?.m ?? 0);
}

/** Inserta (o simula) la plantilla dentro de la transacción recibida. */
export async function applyTemplate(conn: PoolConnection, childId: number, data: TemplateData): Promise<Omit<ImportReport, 'dryRun'>> {
  const report = {
    tasks: { created: 0, skipped: [] as string[] }, rewards: { created: 0, skipped: [] as string[] },
    punishments: { created: 0, skipped: [] as string[] }, categories: { created: 0, skipped: [] as string[] },
  };

  // Categorías globales: se reutiliza la que ya existe (mismo tipo y nombre); solo se crean las que faltan.
  const [catRows] = await conn.execute<RowDataPacket[]>('SELECT id, name, type FROM categories');
  const catId = new Map(catRows.map(c => [`${c.type}:${nameKey(String(c.name))}`, String(c.id)]));
  for (const c of data.categories) {
    const key = `${c.type}:${nameKey(c.name)}`;
    if (catId.has(key)) { report.categories.skipped.push(c.name); continue; }
    const id = newId('imp');
    await conn.execute(
      'INSERT INTO categories (id, name, emoji, type, applicable_to) VALUES (?, ?, ?, ?, ?)',
      [id, c.name, c.emoji, c.type, c.applicableTo]);
    catId.set(key, id);
    report.categories.created += 1;
  }
  const resolve = (type: string, name: string | null): string | null =>
    name ? catId.get(`${type}:${nameKey(name)}`) ?? null : null;

  const seenTasks = await existingNames(conn, 'tasks', childId);
  let order = await maxOrder(conn, 'tasks', childId);
  for (const t of data.tasks) {
    const key = nameKey(t.name);
    if (seenTasks.has(key)) { report.tasks.skipped.push(t.name); continue; }
    seenTasks.add(key);
    order += 1;
    await conn.execute(
      `INSERT INTO tasks (id, child_id, name, description, skill_id, task_type_id, display_order, days_of_week,
                          time_slot_id, coins, base_coins, emoji, start_time, end_time, bonus_time, is_shared)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [newId('task'), childId, t.name, t.description, resolve('skill', t.skill), resolve('task_type', t.taskType),
        order, t.daysOfWeek, resolve('time_slot', t.timeSlot), t.coins, t.coins, t.emoji,
        t.startTime, t.endTime, t.bonusTime, t.isShared ? 1 : 0]);
    report.tasks.created += 1;
  }

  const seenRewards = await existingNames(conn, 'rewards', childId);
  for (const r of data.rewards) {
    const key = nameKey(r.name);
    if (seenRewards.has(key)) { report.rewards.skipped.push(r.name); continue; }
    seenRewards.add(key);
    await conn.execute(
      `INSERT INTO rewards (id, child_id, name, reward_type_id, time_slot_id, cost, base_cost, emoji,
                            daily_redeem_limit, weekly_redeem_limit, global_redeem_limit, is_shared)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [newId('reward'), childId, r.name, resolve('reward_type', r.rewardType), resolve('time_slot', r.timeSlot),
        r.cost, r.cost, r.emoji, r.dailyRedeemLimit, r.weeklyRedeemLimit, r.globalRedeemLimit, r.isShared ? 1 : 0]);
    report.rewards.created += 1;
  }

  const seenPun = await existingNames(conn, 'punishments', childId);
  let punOrder = await maxOrder(conn, 'punishments', childId);
  for (const p of data.punishments) {
    const key = nameKey(p.name);
    if (seenPun.has(key)) { report.punishments.skipped.push(p.name); continue; }
    seenPun.add(key);
    punOrder += 1;
    await conn.execute(
      `INSERT INTO punishments (id, child_id, name, emoji, cost, description, active, display_order)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      [newId('punishment'), childId, p.name, p.emoji, p.cost, orNull(p.description), punOrder]);
    report.punishments.created += 1;
  }
  return report;
}

/** Una sola transacción. `dryRun` hace todo el trabajo y revierte: los conteos son idénticos a los reales. */
export async function importTemplate(childId: number, data: TemplateData, dryRun: boolean): Promise<ImportReport> {
  class DryRunRollback extends Error { constructor(public report: Omit<ImportReport, 'dryRun'>) { super('dry-run'); } }
  try {
    const report = await withChildTransaction(childId, async conn => {
      const result = await applyTemplate(conn, childId, data);
      if (dryRun) throw new DryRunRollback(result);
      return result;
    });
    return { dryRun: false, ...report };
  } catch (err) {
    if (err instanceof DryRunRollback) return { dryRun: true, ...err.report };
    throw err;
  }
}
