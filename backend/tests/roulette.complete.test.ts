/**
 * Tests de `POST /api/roulette/complete` — el bonus de la ruleta se cobra UNA vez.
 *
 * Base en memoria con transacción simulada por snapshot (ver tests/setup.ts:
 * nada toca MySQL). Cubre el reclamo atómico, la exclusión mutua con
 * /progress/complete y el día local como clave de "hoy".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const CHILD_ID = 2;

interface Entry { id: number; child_id: number; task_id: string; date: string; completed_at: string | null; multiplier: number }
interface LogRow { child_id: number; task_id: string; action: string; coins_change: number; tsMs: number }

let entry: Entry;
let log: LogRow[];
let failInsert: boolean;
const requestedDates: string[] = [];

const connExecute = async (sql: string, params: unknown[] = []): Promise<unknown> => {
  if (/FROM children WHERE id = \? FOR UPDATE/i.test(sql)) return [[{ id: CHILD_ID }], []];
  if (/FROM routine_schedules/i.test(sql)) return [[], []];
  if (/FROM daily_roulette/i.test(sql)) {
    requestedDates.push(String(params[1]));
    return [params[1] === entry.date ? [{ ...entry, spun_at: null }] : [], []];
  }
  if (/SELECT coins FROM tasks/i.test(sql)) return [[{ coins: 5 }], []];
  if (/SELECT action FROM activity_log/i.test(sql)) {
    const rows = log.filter(r => r.task_id === params[1] && ['complete', 'uncomplete'].includes(r.action));
    return [rows.length ? [{ action: rows[rows.length - 1].action }] : [], []];
  }
  if (/UPDATE daily_roulette SET completed_at/i.test(sql)) {
    if (entry.completed_at) return [{ affectedRows: 0 }, []];
    entry.completed_at = '2026-10-17T22:00:00Z';
    return [{ affectedRows: 1 }, []];
  }
  if (/^\s*INSERT INTO activity_log/i.test(sql)) {
    if (failInsert) throw new Error('DB caída');
    log.push({ child_id: CHILD_ID, task_id: String(params[1]), action: 'complete', coins_change: Number(params[3]), tsMs: Date.now() });
    return [{ affectedRows: 1, insertId: log.length }, []];
  }
  if (/SUM\(coins_change\)/i.test(sql)) return [[{ balance: log.reduce((s, r) => s + r.coins_change, 0) }], []];
  throw new Error(`SQL no soportado: ${sql}`);
};

vi.mock('../src/services/database.js', () => ({
  TABLES: { ACTIVITY_LOG: 'activity_log' },
  pool: {
    execute: (sql: string, params?: unknown[]) => connExecute(sql, params),
    getConnection: async () => {
      let snap: { entry: Entry; log: LogRow[] } | null = null;
      return {
        beginTransaction: async () => { snap = { entry: { ...entry }, log: log.map(r => ({ ...r })) }; },
        commit: async () => { snap = null; },
        rollback: async () => { if (snap) { entry = snap.entry; log = snap.log; } snap = null; },
        release: () => undefined,
        execute: (sql: string, params?: unknown[]) => connExecute(sql, params),
      };
    },
  },
}));
vi.mock('../src/middleware/rateLimiters.js', () => ({
  strictLimiter: (_q: unknown, _s: unknown, next: () => void) => next(),
}));
vi.mock('../src/utils/streak.js', () => ({ bumpStreakOnTaskComplete: vi.fn(async () => undefined) }));
vi.mock('../src/utils/cache.js', () => ({ invalidateTableCache: vi.fn() }));

const rouletteRouter = (await import('../src/routes/roulette.js')).default;
const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.childId = CHILD_ID; next(); });
app.use('/api/roulette', rouletteRouter);

const complete = () => request(app).post('/api/roulette/complete')
  .send({ taskId: 'leer', taskName: 'Leer' });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-18T02:00:00Z')); // 17-oct 22:00 en Santo Domingo, ya 18 en UTC
  entry = { id: 1, child_id: CHILD_ID, task_id: 'leer', date: '2026-10-17', completed_at: null, multiplier: 3 };
  log = [];
  failInsert = false;
  requestedDates.length = 0;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.useRealTimers());

describe('POST /api/roulette/complete', () => {
  it('paga coins × multiplicador una vez y usa el día LOCAL como clave (no el día UTC)', async () => {
    const res = await complete();

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ coins: 15, multiplier: 3, coinsRemaining: 15 });
    expect(requestedDates[0]).toBe('2026-10-17'); // UTC ya es 18
    expect(log).toHaveLength(1);
  });

  it('doble toque simultáneo: solo uno cobra (200 + 409) y el ledger tiene un solo crédito', async () => {
    const results = await Promise.all([complete(), complete(), complete()]);

    expect(results.filter(r => r.status === 200)).toHaveLength(1);
    expect(results.filter(r => r.status === 409)).toHaveLength(2);
    expect(results.find(r => r.status === 409)!.body.code).toBe('ROULETTE_ALREADY_COMPLETED');
    expect(log.reduce((s, r) => s + r.coins_change, 0)).toBe(15);
  });

  it('si la tarea ya se completó hoy por /progress/complete, no se cobra el bonus además', async () => {
    log.push({ child_id: CHILD_ID, task_id: 'leer', action: 'complete', coins_change: 5, tsMs: Date.now() });

    const res = await complete();

    expect(res.status).toBe(409);
    expect(log).toHaveLength(1);
    expect(entry.completed_at).toBeNull(); // no se reclamó
  });

  it('si la tarea se completó y descompletó hoy, el bonus sigue disponible', async () => {
    log.push(
      { child_id: CHILD_ID, task_id: 'leer', action: 'complete', coins_change: 5, tsMs: 1 },
      { child_id: CHILD_ID, task_id: 'leer', action: 'uncomplete', coins_change: -5, tsMs: 2 },
    );

    expect((await complete()).status).toBe(200);
  });

  it('si el INSERT del crédito falla, el reclamo se revierte y el bonus sigue disponible', async () => {
    failInsert = true;
    expect((await complete()).status).toBe(500);
    expect(entry.completed_at).toBeNull();

    failInsert = false;
    expect((await complete()).status).toBe(200);
    expect(log).toHaveLength(1);
  });

  it('rechaza una tarea distinta a la que eligió la ruleta', async () => {
    const res = await request(app).post('/api/roulette/complete').send({ taskId: 'otra', taskName: 'Otra' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('ROULETTE_TASK_MISMATCH');
  });
});
