/**
 * Transición de la clave de la ruleta (fecha UTC -> día local): un giro hecho
 * entre 20:00 y 24:00 locales antes del deploy quedó con la fecha UTC del día
 * siguiente y debe seguir encontrándose "hoy".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const CHILD_ID = 2;
let rows: Array<{ id: number; child_id: number; task_id: string; date: string; spun_at: string | null; completed_at: null; multiplier: number }>;

const execute = async (sql: string, params: unknown[] = []): Promise<unknown> => {
  if (/FROM routine_schedules/i.test(sql)) return [[], []];
  if (/FROM daily_roulette/i.test(sql)) {
    if (/spun_at >= \?/i.test(sql)) {
      const [, date, start, end] = params as [number, string, string, string];
      return [rows.filter(r => r.date === date && r.spun_at! >= start && r.spun_at! < end), []];
    }
    return [rows.filter(r => r.date === params[1]), []];
  }
  throw new Error(`SQL no soportado: ${sql}`);
};

vi.mock('../src/services/database.js', () => ({
  TABLES: { ACTIVITY_LOG: 'activity_log' },
  pool: { execute },
}));
vi.mock('../src/middleware/rateLimiters.js', () => ({
  strictLimiter: (_q: unknown, _s: unknown, next: () => void) => next(),
}));
vi.mock('../src/utils/streak.js', () => ({ bumpStreakOnTaskComplete: vi.fn(async () => undefined) }));
vi.mock('../src/utils/cache.js', () => ({ invalidateTableCache: vi.fn() }));

const router = (await import('../src/routes/roulette.js')).default;
const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.childId = CHILD_ID; next(); });
app.use('/api/roulette', router);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-18T02:00:00Z')); // 17-oct 22:00 local, 18-oct UTC
});
afterEach(() => vi.useRealTimers());

const row = (date: string, spun_at: string) =>
  ({ id: 1, child_id: CHILD_ID, task_id: 'leer', date, spun_at, completed_at: null, multiplier: 3 as const });

describe('GET /api/roulette/today con fila de clave UTC', () => {
  it('encuentra el giro de hoy (20:00-24:00 local) guardado con la fecha UTC', async () => {
    rows = [row('2026-10-18', '2026-10-18 01:00:00')];
    const res = await request(app).get('/api/roulette/today');
    expect(res.status).toBe(200);
    expect(res.body.taskId).toBe('leer');
  });

  it('no confunde un giro UTC-18 hecho mañana-local (fuera de la ventana de hoy)', async () => {
    rows = [row('2026-10-18', '2026-10-18 05:00:00')];
    expect((await request(app).get('/api/roulette/today')).status).toBe(404);
  });

  it('sin filas devuelve 404', async () => {
    rows = [];
    expect((await request(app).get('/api/roulette/today')).status).toBe(404);
  });
});
