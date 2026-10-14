import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

// Stale child_stats.total_coins must never become the spendable balance.
const { sumField, getAllRecords } = vi.hoisted(() => ({
  sumField: vi.fn(),
  getAllRecords: vi.fn(),
}));

vi.mock('../src/services/database.js', () => ({
  TABLES: { CHILD_STATS: 'child_stats', ACTIVITY_LOG: 'activity_log' },
  sumField,
  getAllRecords,
}));

const statsRouter = (await import('../src/routes/stats.js')).default;
const app = express();
app.use((req, _res, next) => { req.childId = 2; next(); });
app.use('/api/stats', statsRouter);

describe('balance single source of truth', () => {
  it('ignores stale child_stats.total_coins and reads the child-scoped ledger', async () => {
    getAllRecords.mockResolvedValue([{
      id: 'stats-2', fields: { child_id: 2, total_coins: 1590, tasks_completed: 306, current_streak: 1 }
    }]);
    sumField.mockResolvedValue(7);

    const result = await request(app).get('/api/stats');
    expect(result.status).toBe(200);
    expect(result.body.availableCoins).toBe(7);
    expect(result.body.totalCoins).toBe(7);
    expect(result.body.tasksCompleted).toBe(306);
    expect(sumField).toHaveBeenCalledWith('activity_log', 'coins_change', { child_id: 2 });
  });

  it('zero is a valid authoritative balance despite stale legacy stats', async () => {
    getAllRecords.mockResolvedValue([{
      id: 'stats-2', fields: { total_coins: 1590, tasks_completed: 306, current_streak: 1 }
    }]);
    sumField.mockResolvedValue(0);
    const result = await request(app).get('/api/stats');
    expect(result.status).toBe(200);
    expect(result.body.availableCoins).toBe(0);
    expect(result.body.totalCoins).toBe(0);
  });
});
