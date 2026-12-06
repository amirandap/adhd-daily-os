import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

// Pool falso: cada consulta de las rutas pasa por `execute` (SQL + parámetros enlazados).
const execute = vi.fn();
vi.mock('mysql2/promise', () => ({
  default: {
    createPool: () => ({ execute, getConnection: async () => ({ execute, release: vi.fn() }) }),
  },
}));

import { schemas } from '../src/middleware/validation.js';

const tasksRouter = (await import('../src/routes/tasks.js')).default;
const rewardsRouter = (await import('../src/routes/rewards.js')).default;
const punishmentsRouter = (await import('../src/routes/punishments.js')).default;
const timelineRouter = (await import('../src/routes/timeline.js')).default;

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.childId = 2; next(); });
app.use('/api/tasks', tasksRouter);
app.use('/api/rewards', rewardsRouter);
app.use('/api/punishments', punishmentsRouter);
app.use('/api/timeline', timelineRouter);

const EVIL = ["x' OR 1=1 -- ", "x' OR child_id=1 -- ", "x\\' OR child_id = 1 -- "];

describe('SQL injection hardening', () => {
  beforeEach(() => {
    execute.mockReset();
    execute.mockResolvedValue([[], []]);
  });

  it.each(EVIL)('ids con forma de payload (%j) se rechazan antes de llegar a SQL', async evil => {
    const id = encodeURIComponent(evil);
    for (const url of [`/api/tasks/${id}`, `/api/rewards/${id}`, `/api/punishments/${id}`]) {
      const res = await request(app).get(url);
      expect(res.status).toBe(400);
    }
    expect(execute).not.toHaveBeenCalled();
  });

  it.each([
    ['tasks', '/api/tasks/abc', 'FROM tasks WHERE id = ? AND child_id = ?'],
    ['rewards', '/api/rewards/abc', 'FROM rewards WHERE id = ? AND child_id = ?'],
    ['punishments', '/api/punishments/abc', 'FROM punishments WHERE id = ? AND child_id = ?'],
  ])('GET %s/:id enlaza id y child_id como parámetros', async (_name, url, fragment) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(404);
    const [sql, params] = execute.mock.calls[0];
    expect(sql).toContain(fragment);
    expect(params).toEqual(['abc', 2]);
  });

  it('el valor del cliente nunca se interpola: un castigo con nombre malicioso va como parámetro', async () => {
    const evil = EVIL[0];
    let inserted = false;
    execute.mockImplementation(async (sql: string, params: unknown[]) => {
      if (/INSERT INTO punishments/.test(sql)) { inserted = true; return [{ affectedRows: 1 }, []]; }
      if (inserted && /FROM punishments WHERE id = \? AND child_id = \?/.test(sql)) {
        return [[{ id: params[0], child_id: params[1], name: evil, cost: 5 }], []];
      }
      return [[], []];
    });
    await request(app).post('/api/punishments').send({ id: 'p1', name: evil, cost: 5 });
    const inserts = execute.mock.calls.filter(([sql]) => /INSERT INTO punishments/.test(sql));
    expect(inserts).toHaveLength(1);
    const [sql, params] = inserts[0];
    expect(sql).not.toContain(evil);
    expect(params).toContain(evil);
    expect(params[1]).toBe(2); // child_id siempre es el del token
  });

  it('timeline: la fecha va enlazada y child_id va primero', async () => {
    execute.mockResolvedValue([[{ total: 0, balance: 0 }], []]);
    await request(app).get('/api/timeline?date=2026-01-01&type=task');
    const [sql, params] = execute.mock.calls[0];
    expect(sql).toContain('WHERE child_id = ? AND DATE(timestamp) = ? AND type = ?');
    expect(params.slice(0, 3)).toEqual([2, '2026-01-01', 'task']);
  });

  it('timeline: una fecha con forma de payload se rechaza (400) sin consultar', async () => {
    const res = await request(app).get(`/api/timeline?date=${encodeURIComponent("2026-01-01' OR 1=1 --")}`);
    expect(res.status).toBe(400);
    expect(execute).not.toHaveBeenCalled();
  });

  it('idParam rejects injection-shaped ids and accepts uuid/numeric/slug ids', () => {
    for (const evil of EVIL) expect(schemas.idParam.safeParse({ id: evil }).success).toBe(false);
    for (const ok of ['12', 'skill_abc-1', '3f2504e0-4f89-11d3-9a0c-0305e82c3301'])
      expect(schemas.idParam.safeParse({ id: ok }).success).toBe(true);
  });
});
