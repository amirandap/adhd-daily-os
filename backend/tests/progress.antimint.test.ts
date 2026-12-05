/** Ledger writes are mocked: these tests never connect to MySQL. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const execute = vi.fn();
const beginTransaction = vi.fn();
const commit = vi.fn();
const rollback = vi.fn();
const release = vi.fn();
const getAllRecords = vi.fn();
const findRecordsByField = vi.fn();
const awardConsistencyBonus = vi.fn();
const bumpStreakOnTaskComplete = vi.fn();

vi.mock('../src/services/database.js', () => ({
  TABLES: { ACTIVITY_LOG: 'activity_log', TASKS: 'tasks' },
  getAllRecords: (...args: unknown[]) => getAllRecords(...args),
  findRecordsByField: (...args: unknown[]) => findRecordsByField(...args),
  createRecord: vi.fn(), updateRecord: vi.fn(), deleteRecord: vi.fn(),
  pool: {
    execute: (...args: unknown[]) => execute(...args),
    getConnection: async () => ({
      execute: (...args: unknown[]) => execute(...args),
      beginTransaction, commit, rollback, release,
    }),
  },
}));
vi.mock('../src/services/consistencyService.js', () => ({
  awardConsistencyBonus: (...args: unknown[]) => awardConsistencyBonus(...args),
  getConsistencyOverview: vi.fn().mockResolvedValue([]),
}));
vi.mock('../src/utils/streak.js', () => ({
  bumpStreakOnTaskComplete: (...args: unknown[]) => bumpStreakOnTaskComplete(...args),
}));
vi.mock('../src/utils/cache.js', () => ({ invalidateTableCache: vi.fn() }));

const progressRouter = (await import('../src/routes/progress.js')).default;
const tasksRouter = (await import('../src/routes/tasks.js')).default;
const CHILD_ID = 2;
const NOW = '2026-10-18T02:00:00.000Z'; // Oct 17, 10 pm in Santo Domingo.

interface LedgerEvent {
  id: number;
  child_id: number;
  task_id: string;
  action: 'complete' | 'uncomplete';
  coins_change: number;
  timestamp: string;
}
let events: LedgerEvent[];
let task: { id: string; coins: number; days_of_week: string } | undefined;
let balance: number;
let bonus: number;
let scheduleTimeZone: string | undefined;
let missingScheduleTable: boolean;
let writes: Array<{ action: string; params: unknown[] }>;
let snapshot: { events: LedgerEvent[]; balance: number; bonus: number; writes: typeof writes };

function makeApp(childId = CHILD_ID) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.childId = childId; next(); });
  app.use('/api/progress', progressRouter);
  app.use('/api/tasks', tasksRouter);
  return app;
}
function event(action: 'complete' | 'uncomplete', coins: number, timestamp = NOW): LedgerEvent {
  return {
    id: events.length + 1, child_id: CHILD_ID, task_id: 'cepillarse',
    action, coins_change: coins, timestamp,
  };
}
function complete(app = makeApp(), body: Record<string, unknown> = {}) {
  return request(app).post('/api/progress/complete')
    .send({ taskId: 'cepillarse', taskName: 'Cepillarse', coins: 99999, ...body });
}
function undo(app = makeApp()) {
  return request(app).post('/api/progress/uncomplete')
    .send({ taskId: 'cepillarse', taskName: 'Cepillarse', coins: 99999 });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  events = [];
  writes = [];
  task = { id: 'cepillarse', coins: 5, days_of_week: '1,2,3,4,5,6,7' };
  balance = 100;
  bonus = 0;
  scheduleTimeZone = undefined;
  missingScheduleTable = false;
  beginTransaction.mockReset().mockImplementation(async () => {
    snapshot = { events: [...events], balance, bonus, writes: [...writes] };
  });
  commit.mockReset().mockResolvedValue(undefined);
  rollback.mockReset().mockImplementation(async () => {
    ({ events, balance, bonus, writes } = snapshot);
  });
  release.mockReset();
  awardConsistencyBonus.mockReset().mockResolvedValue({ bonusCoins: 0, ratio: 0, label: null });
  bumpStreakOnTaskComplete.mockReset().mockResolvedValue(undefined);
  getAllRecords.mockReset().mockResolvedValue([
    { id: 'cepillarse', fields: { id: 'cepillarse', name: 'Cepillarse', coins: 5 } },
  ]);
  findRecordsByField.mockReset().mockResolvedValue([
    { id: 'cepillarse', fields: { id: 'cepillarse', name: 'Cepillarse', coins: 5 } },
  ]);
  execute.mockReset().mockImplementation(async (sql: string, params: unknown[]) => {
    if (/FROM children/i.test(sql)) return [[{ id: params[0] }], []];
    if (/FROM routine_schedules/i.test(sql)) {
      if (missingScheduleTable) throw Object.assign(new Error('Migration absent'), { code: 'ER_NO_SUCH_TABLE' });
      return [scheduleTimeZone ? [{ enabled: 0, name: 'Routine', time_zone: scheduleTimeZone,
        revision: 1, blocks: [] }] : [], []];
    }
    if (/FROM tasks/i.test(sql)) return [task ? [task] : [], []];
    if (/SELECT action, coins_change/i.test(sql)) {
      const [childId, taskId, start, end, now] = params;
      return [events.filter(e => e.child_id === childId && e.task_id === taskId &&
        new Date(e.timestamp).getTime() >= new Date(`${start}Z`.replace(' ', 'T')).getTime() &&
        new Date(e.timestamp).getTime() < new Date(`${end}Z`.replace(' ', 'T')).getTime() &&
        new Date(e.timestamp).getTime() <= new Date(`${now}Z`.replace(' ', 'T')).getTime())
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime() || b.id - a.id).slice(0, 1), []];
    }
    if (/SELECT task_id, action/i.test(sql)) {
      const [childId, start, end, now, taskId] = params;
      return [events.filter(e => e.child_id === childId && (!taskId || e.task_id === taskId) &&
        new Date(e.timestamp).getTime() >= new Date(`${start}Z`.replace(' ', 'T')).getTime() &&
        new Date(e.timestamp).getTime() < new Date(`${end}Z`.replace(' ', 'T')).getTime() &&
        new Date(e.timestamp).getTime() <= new Date(`${now}Z`.replace(' ', 'T')).getTime())
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime() || b.id - a.id), []];
    }
    if (/AS total FROM activity_log/i.test(sql)) return [[{ total: bonus }], []];
    if (/AS balance FROM activity_log/i.test(sql)) return [[{ balance }], []];
    if (/DELETE FROM activity_log/i.test(sql)) { balance -= bonus; bonus = 0; return [{ affectedRows: 1 }, []]; }
    if (/INSERT INTO activity_log/i.test(sql)) {
      const action = sql.includes("'uncomplete'") ? 'uncomplete' : 'complete';
      const timestampIndex = action === 'complete' ? 5 : 4;
      writes.push({ action, params });
      events.push({
        id: events.length + 1, child_id: Number(params[0]), task_id: String(params[1]),
        action, coins_change: Number(params[3]),
        timestamp: `${params[timestampIndex]}Z`.replace(' ', 'T'),
      });
      balance += Number(params[3]);
      return [{ insertId: events.length }, []];
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); });

describe('POST /api/progress/complete — anti-acuñación', () => {
  it('credits the DB price and session child, ignoring body coins and childId', async () => {
    const res = await complete(makeApp(), { coins: 99999, childId: 999 });
    expect(res.status).toBe(200);
    expect(res.body.coins).toBe(5);
    expect(writes).toHaveLength(1);
    expect(writes[0].params.slice(0, 4)).toEqual([CHILD_ID, 'cepillarse', 'Cepillarse', 5]);
    const lookup = execute.mock.calls.find(([sql]) => /FROM tasks/i.test(String(sql)));
    expect(lookup?.[1]).toEqual(['cepillarse', CHILD_ID]);
    // El calendario (pool) se resuelve ANTES de abrir la transacción; el lock del
    // niño es la primera query dentro de ella.
    const lockIndex = execute.mock.calls.findIndex(([sql]) => /FROM children WHERE id = \? FOR UPDATE/.test(String(sql)));
    expect(execute.mock.calls[lockIndex]).toEqual([
      'SELECT id FROM children WHERE id = ? FOR UPDATE', [CHILD_ID],
    ]);
    expect(execute.mock.calls.slice(0, lockIndex).some(([sql]) => /routine_schedules/.test(String(sql)))).toBe(true);
    expect(commit).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
  });

  it('404 and zero writes if the task does not exist for that child', async () => {
    task = undefined;
    expect((await complete()).status).toBe(404);
    expect(writes).toHaveLength(0);
    expect(rollback).toHaveBeenCalledOnce();
  });

  it('rejects invalid bodies before accessing the database', async () => {
    const res = await request(makeApp()).post('/api/progress/complete').send({ taskName: 'Sin taskId' });
    expect(res.status).toBe(400);
    expect(execute).not.toHaveBeenCalled();
  });

  it('rejects an already completed activity without crediting or awarding a bonus again', async () => {
    events.push(event('complete', 5));
    expect((await complete()).status).toBe(409);
    expect(writes).toHaveLength(0);
    expect(awardConsistencyBonus).not.toHaveBeenCalled();
  });

  it('serializes simultaneous duplicate requests so exactly one credit is committed', async () => {
    const app = makeApp();
    const results = await Promise.all([complete(app), complete(app), complete(app)]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409, 409]);
    expect(writes).toHaveLength(1);
    expect(balance).toBe(105);
    expect(awardConsistencyBonus).toHaveBeenCalledOnce();
  });

  it('allows completing again after an undo', async () => {
    events.push(event('complete', 5));
    events.push(event('uncomplete', -5));
    expect((await complete()).status).toBe(200);
    expect(writes).toHaveLength(1);
  });

  it('keeps a completion from the same Dominican day after midnight UTC', async () => {
    events.push(event('complete', 5, '2026-10-17T23:00:00.000Z'));
    expect((await complete()).status).toBe(409);
    const lookup = execute.mock.calls.find(([sql]) => /SELECT action, coins_change/i.test(String(sql)));
    expect(lookup?.[1]).toEqual([
      CHILD_ID, 'cepillarse', '2026-10-17 04:00:00', '2026-10-18 04:00:00', '2026-10-18 02:00:00',
    ]);
  });

  it('does not let yesterday or another child block today', async () => {
    events.push(event('complete', 5, '2026-10-17T03:59:59.000Z'));
    events.push({ ...event('complete', 5), child_id: 999 });
    expect((await complete()).status).toBe(200);
  });

  it('a streak failure cannot lose the committed task', async () => {
    bumpStreakOnTaskComplete.mockRejectedValueOnce(new Error('DB down'));
    expect((await complete()).status).toBe(200);
    expect(writes).toHaveLength(1);
    expect(commit).toHaveBeenCalledOnce();
  });

  it('keeps complete and undo serialized until the bonus has been awarded', async () => {
    let finishBonus!: () => void;
    let startedBonus!: () => void;
    const started = new Promise<void>(resolve => { startedBonus = resolve; });
    const finish = new Promise<void>(resolve => { finishBonus = resolve; });
    awardConsistencyBonus.mockImplementationOnce(async () => {
      startedBonus();
      await finish;
      bonus = 4;
      balance += 4;
      return { bonusCoins: 4, ratio: 1, label: 'Constancia' };
    });
    const app = makeApp();
    const completion = complete(app).then(res => res);
    await started;
    const reversal = undo(app).then(res => res);
    finishBonus();
    const [completed, undone] = await Promise.all([completion, reversal]);
    expect(completed.status).toBe(200);
    expect(undone.status).toBe(200);
    expect(undone.body.consistencyBonusReverted).toBe(4);
    expect(balance).toBe(100);
  });
});

describe('POST /api/progress/uncomplete', () => {
  it('reverses the historical credit even after the task price changes', async () => {
    events.push(event('complete', 25));
    const res = await undo();
    expect(res.status).toBe(200);
    expect(res.body.coins).toBe(-25);
    expect(writes[0].params[3]).toBe(-25);
    expect(commit).toHaveBeenCalledOnce();
  });

  it('rejects duplicate simultaneous undos without subtracting twice', async () => {
    events.push(event('complete', 25));
    const app = makeApp();
    const results = await Promise.all([undo(app), undo(app)]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    expect(writes).toHaveLength(1);
    expect(balance).toBe(75);
  });

  it('serializes complete and undo, preserving one current state and balance', async () => {
    const app = makeApp();
    expect((await complete(app)).status).toBe(200);
    const results = await Promise.all([undo(app), complete(app)]);
    expect(results.every(r => r.status === 200 || r.status === 409)).toBe(true);
    const latest = events.at(-1)!;
    expect(balance).toBe(latest.action === 'complete' ? 105 : 100);
  });

  it('rejects undoing an activity completed only yesterday', async () => {
    events.push(event('complete', 25, '2026-10-17T03:59:59.000Z'));
    expect((await undo()).status).toBe(409);
    expect(writes).toHaveLength(0);
  });

  it('includes the bonus in the insufficient balance guard', async () => {
    events.push(event('complete', 5));
    balance = 8;
    bonus = 4;
    const res = await undo();
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual({ balance: 8, required: 9 });
    expect(writes).toHaveLength(0);
    expect(bonus).toBe(4);
  });

  it('removes the derived bonus and reverses the credit in one transaction', async () => {
    events.push(event('complete', 5));
    bonus = 4;
    const res = await undo();
    expect(res.status).toBe(200);
    expect(res.body.consistencyBonusReverted).toBe(4);
    expect(balance).toBe(91);
    expect(bonus).toBe(0);
  });

  it('restores a deleted bonus if the ledger insert fails', async () => {
    events.push(event('complete', 5));
    bonus = 4;
    const original = execute.getMockImplementation()!;
    execute.mockImplementation(async (...args: unknown[]) => {
      if (/INSERT INTO activity_log/i.test(String(args[0]))) throw new Error('write failed');
      return original(...args);
    });
    expect((await undo()).status).toBe(500);
    expect(balance).toBe(100);
    expect(bonus).toBe(4);
    expect(writes).toHaveLength(0);
    expect(rollback).toHaveBeenCalledOnce();
  });
});

describe('GET /api/tasks — last action in the Dominican local day', () => {
  it('list and detail both show undone activities as incomplete', async () => {
    events.push(event('complete', 5));
    events.push(event('uncomplete', -5));
    const app = makeApp();
    expect((await request(app).get('/api/tasks')).body[0].completed).toBe(false);
    expect((await request(app).get('/api/tasks/cepillarse')).body.completed).toBe(false);
  });

  it('keeps an evening completion after UTC midnight', async () => {
    events.push(event('complete', 5, '2026-10-17T23:00:00.000Z'));
    const res = await request(makeApp()).get('/api/tasks');
    expect(res.status).toBe(200);
    expect(res.body[0].completed).toBe(true);
  });

  it('excludes yesterday and future activity', async () => {
    events.push(event('complete', 5, '2026-10-17T03:59:59.000Z'));
    events.push(event('complete', 5, '2026-10-18T03:00:00.000Z'));
    expect((await request(makeApp()).get('/api/tasks')).body[0].completed).toBe(false);
  });

  it('does not expose another child\'s progress', async () => {
    events.push({ ...event('complete', 5), child_id: 999 });
    expect((await request(makeApp()).get('/api/tasks')).body[0].completed).toBe(false);
    const lookup = execute.mock.calls.find(([sql]) => /SELECT task_id, action/i.test(String(sql)));
    expect(lookup?.[1][0]).toBe(CHILD_ID);
  });

  it('uses the saved schedule timezone consistently for list, complete and undo', async () => {
    scheduleTimeZone = 'Asia/Tokyo';
    // Yesterday in Tokyo, but still today with the old Dominican-only window.
    events.push(event('complete', 5, '2026-10-17T14:59:59.000Z'));
    const app = makeApp();
    expect((await request(app).get('/api/tasks')).body[0].completed).toBe(false);
    expect((await complete(app)).status).toBe(200);
    expect((await request(app).get('/api/tasks/cepillarse')).body.completed).toBe(true);
    expect((await undo(app)).status).toBe(200);
    expect((await request(app).get('/api/tasks')).body[0].completed).toBe(false);
    const lookup = execute.mock.calls.find(([sql]) => /SELECT action, coins_change/i.test(String(sql)));
    expect(lookup?.[1].slice(2, 4)).toEqual(['2026-10-17 15:00:00', '2026-10-18 15:00:00']);
  });

  it('uses a 25 hour local day at the end of daylight saving time', async () => {
    vi.setSystemTime(new Date('2026-11-01T07:00:00.000Z'));
    scheduleTimeZone = 'America/New_York';
    events.push(event('complete', 5, '2026-11-01T05:30:00.000Z'));
    const app = makeApp();
    expect((await request(app).get('/api/tasks')).body[0].completed).toBe(true);
    expect((await complete(app)).status).toBe(409);
    const lookup = execute.mock.calls.find(([sql]) => /SELECT action, coins_change/i.test(String(sql)));
    expect(lookup?.[1].slice(2, 4)).toEqual(['2026-11-01 04:00:00', '2026-11-02 05:00:00']);
  });

  it('keeps existing tasks operational before the routine migration is installed', async () => {
    missingScheduleTable = true;
    const app = makeApp();
    expect((await request(app).get('/api/tasks')).status).toBe(200);
    expect((await complete(app)).status).toBe(200);
  });

  it('does not silently choose a different day when reading the saved timezone fails', async () => {
    const original = execute.getMockImplementation()!;
    execute.mockImplementation(async (...args: unknown[]) => {
      if (/FROM routine_schedules/i.test(String(args[0]))) {
        throw Object.assign(new Error('DB unavailable'), { code: 'ER_ACCESS_DENIED_ERROR' });
      }
      return original(...args);
    });
    expect((await complete()).status).toBe(500);
    expect(writes).toHaveLength(0);
    expect(rollback).toHaveBeenCalledOnce();
  });
});

describe('GET /api/progress', () => {
  it('returns base task actions only, with a stable order for events in the same second', async () => {
    execute.mockResolvedValueOnce([[
      { id: 3, task_id: 'cepillarse', action: 'uncomplete', coins_change: -5, timestamp: NOW },
      { id: 1, task_id: 'cepillarse', action: 'complete', coins_change: 5, timestamp: NOW },
    ], []]);
    const res = await request(makeApp()).get('/api/progress');
    expect(res.status).toBe(200);
    expect(res.body.map((entry: { completed: boolean }) => entry.completed)).toEqual([false, true]);
    const [sql, params] = execute.mock.calls[0];
    expect(sql).toContain("action IN ('complete','uncomplete')");
    expect(sql).toMatch(/ORDER BY timestamp DESC, id DESC/i);
    expect(params).toEqual([CHILD_ID, 200]);
  });
});
