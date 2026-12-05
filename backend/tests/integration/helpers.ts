/**
 * Utilidades compartidas de los tests de integración (MariaDB/MySQL real).
 * Ver vitest.integration.config.ts para cómo correrlos.
 */
import express, { type Express } from 'express';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';

export const hasDb = Boolean(process.env.INTEGRATION_DB_URL);

export const CHILD = 2;        // Chichi (tenant bajo prueba)
export const OTHER_CHILD = 3;  // otro tenant: nunca debe filtrarse

const { pool } = await import('../../src/services/mysql.js');
const { invalidateTableCache } = await import('../../src/utils/cache.js');
const { redeemCooldownMap } = await import('../../src/routes/rewards-shared.js');

export { pool };

const TABLES_TO_WIPE = [
  'activity_log', 'daily_roulette', 'reward_prerequisites', 'reward_price_history', 'task_price_history',
  'routine_block_progress', 'routine_schedules', 'child_stats', 'dynamic_pricing_config',
  'rewards', 'tasks', 'categories', 'children', 'users',
];

/** Vacía todo y siembra: 1 padre, 2 niños (CHILD y OTHER_CHILD) y la categoría 'incentivos'. */
export async function resetData(): Promise<void> {
  const conn = await pool.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS=0');
    for (const t of TABLES_TO_WIPE) await conn.query(`TRUNCATE TABLE \`${t}\``);
    await conn.query('SET FOREIGN_KEY_CHECKS=1');
    await conn.query(`INSERT INTO users (id, email, name) VALUES (1, 'padre@test.local', 'Padre')`);
    await conn.query(`INSERT INTO children (id, user_id, name) VALUES (?, 1, 'Chichi'), (?, 1, 'Otro')`, [CHILD, OTHER_CHILD]);
    await conn.query(
      `INSERT INTO categories (id, name, emoji, type, applicable_to) VALUES ('incentivos', 'Incentivos', '⭐', 'task_type', 'tasks')`
    );
  } finally {
    conn.release();
  }
  for (const t of ['tasks', 'rewards', 'activity_log', 'children', 'child_stats', 'categories']) invalidateTableCache(t);
  redeemCooldownMap.clear();
}

export async function addTask(id: string, coins: number, childId = CHILD, taskType: string | null = null): Promise<void> {
  await pool.execute(
    `INSERT INTO tasks (id, child_id, name, coins, emoji, task_type_id) VALUES (?, ?, ?, ?, '✅', ?)`,
    [id, childId, `Tarea ${id}`, coins, taskType]
  );
  invalidateTableCache('tasks');
}

export async function addReward(
  id: string, cost: number, opts: { childId?: number; daily?: number | null; weekly?: number | null; global?: number | null } = {}
): Promise<void> {
  await pool.execute(
    `INSERT INTO rewards (id, child_id, name, cost, emoji, daily_redeem_limit, weekly_redeem_limit, global_redeem_limit)
     VALUES (?, ?, ?, ?, '🎁', ?, ?, ?)`,
    [id, opts.childId ?? CHILD, `Premio ${id}`, cost, opts.daily ?? null, opts.weekly ?? null, opts.global ?? null]
  );
  invalidateTableCache('rewards');
}

/** Crédito directo al ledger (saldo inicial). `ts` en UTC 'YYYY-MM-DD HH:MM:SS'. */
export async function addLedger(
  coins: number, opts: { childId?: number; ts?: string; taskId?: string; rewardId?: string; type?: 'task' | 'reward'; action?: string } = {}
): Promise<number> {
  const ts = opts.ts ?? new Date().toISOString().slice(0, 19).replace('T', ' ');
  const [r] = await pool.execute<ResultSetHeader>(
    `INSERT INTO activity_log (child_id, type, action, task_id, reward_id, coins_change, timestamp, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [opts.childId ?? CHILD, opts.type ?? (opts.rewardId ? 'reward' : 'task'), opts.action ?? (opts.rewardId ? 'redeem' : 'complete'),
      opts.taskId ?? null, opts.rewardId ?? null, coins, ts, ts]
  );
  invalidateTableCache('activity_log');
  return r.insertId;
}

export async function balance(childId = CHILD): Promise<number> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    'SELECT COALESCE(SUM(coins_change),0) AS b FROM activity_log WHERE child_id=?', [childId]
  );
  return Number(rows[0].b);
}

export async function count(sql: string, params: Array<string | number> = []): Promise<number> {
  const [rows] = await pool.execute<RowDataPacket[]>(`SELECT COUNT(*) AS c FROM (${sql}) q`, params);
  return Number(rows[0].c);
}

/** App con los routers REALES; el niño se fija con el header `x-test-child` (default CHILD). */
export async function buildApp(): Promise<Express> {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.childId = Number(req.header('x-test-child') ?? CHILD);
    next();
  });
  app.use('/api/rewards', (await import('../../src/routes/rewards.js')).default);
  app.use('/api/progress', (await import('../../src/routes/progress.js')).default);
  app.use('/api/roulette', (await import('../../src/routes/roulette.js')).default);
  app.use('/api/tasks', (await import('../../src/routes/tasks.js')).default);
  return app;
}

export async function closePool(): Promise<void> {
  await pool.end();
}
