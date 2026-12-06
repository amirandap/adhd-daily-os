import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

// Stale child_stats.total_coins must never become the spendable balance.
const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));

vi.mock('../src/services/database.js', () => ({ pool: { execute } }));

const statsRouter = (await import('../src/routes/stats.js')).default;
const app = express();
app.use((req, _res, next) => { req.childId = 2; next(); });
app.use('/api/stats', statsRouter);

/** Responde según la tabla consultada: child_stats (fila legada) o activity_log (suma). */
function mockDb(statsRows: unknown[], ledgerTotal: number): void {
  execute.mockImplementation(async (sql: string) =>
    /FROM child_stats/.test(sql) ? [statsRows, []] : [[{ total: ledgerTotal }], []]);
}

describe('balance single source of truth', () => {
  beforeEach(() => execute.mockReset());

  it('ignores stale child_stats.total_coins and reads the child-scoped ledger', async () => {
    mockDb([{ total_coins: 1590, tasks_completed: 306, current_streak: 1 }], 7);

    const result = await request(app).get('/api/stats');
    expect(result.status).toBe(200);
    expect(result.body.availableCoins).toBe(7);
    expect(result.body.totalCoins).toBe(7);
    expect(result.body.tasksCompleted).toBe(306);

    const ledger = execute.mock.calls.find(([sql]) => /FROM activity_log/.test(sql));
    expect(ledger?.[0]).toContain('WHERE child_id = ?');
    expect(ledger?.[1]).toEqual([2]);
    const stats = execute.mock.calls.find(([sql]) => /FROM child_stats/.test(sql));
    expect(stats?.[1]).toEqual([2]);
  });

  it('zero is a valid authoritative balance despite stale legacy stats', async () => {
    mockDb([{ total_coins: 1590, tasks_completed: 306, current_streak: 1 }], 0);
    const result = await request(app).get('/api/stats');
    expect(result.status).toBe(200);
    expect(result.body.availableCoins).toBe(0);
    expect(result.body.totalCoins).toBe(0);
  });

  it('sin fila de child_stats: contadores en 0 y saldo del ledger', async () => {
    mockDb([], 12);
    const result = await request(app).get('/api/stats');
    expect(result.body).toEqual({ totalCoins: 12, tasksCompleted: 0, currentStreak: 0, availableCoins: 12 });
  });
});
