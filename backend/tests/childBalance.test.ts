/**
 * Tests del lock por niño (`services/childBalance.ts`) y de su uso en castigos:
 * un castigo y un canje (o dos castigos) no pueden pasar ambos con el mismo saldo.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const CHILD_ID = 2;
let balance: number;
let punishmentWrites: number;
const events: string[] = [];
let openConnections = 0;
let maxOpenConnections = 0;

const connExecute = async (sql: string, params: unknown[] = []): Promise<unknown> => {
  events.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
  if (/FROM children WHERE id = \? FOR UPDATE/i.test(sql)) return [[{ id: CHILD_ID }], []];
  if (/SUM\(coins_change\)/i.test(sql)) return [[{ balance }], []];
  if (/INSERT INTO activity_log/i.test(sql)) {
    await new Promise(r => setTimeout(r, 5)); // ventana para que una carrera real se note
    balance += Number(params[3]);
    punishmentWrites++;
    return [{ affectedRows: 1 }, []];
  }
  return [[], []];
};

vi.mock('../src/services/database.js', () => ({
  TABLES: { PUNISHMENTS: 'punishments', ACTIVITY_LOG: 'activity_log' },
  getAllRecords: vi.fn(), createRecord: vi.fn(), updateRecord: vi.fn(), deleteRecord: vi.fn(),
  findRecordsByField: vi.fn(async () => [{ id: 'r', fields: { name: 'Sin tablet', cost: 10 } }]),
  pool: {
    execute: connExecute,
    getConnection: async () => {
      openConnections++;
      maxOpenConnections = Math.max(maxOpenConnections, openConnections);
      return {
        beginTransaction: async () => { events.push('BEGIN'); },
        commit: async () => { events.push('COMMIT'); },
        rollback: async () => { events.push('ROLLBACK'); },
        release: () => { openConnections--; events.push('RELEASE'); },
        execute: connExecute,
      };
    },
  },
}));
vi.mock('../src/middleware/rateLimiters.js', () => ({
  strictLimiter: (_q: unknown, _s: unknown, next: () => void) => next(),
}));
vi.mock('../src/utils/cache.js', () => ({ invalidateTableCache: vi.fn() }));

const { withChildLock, runExclusiveForChild } = await import('../src/services/childBalance.js');
const punishmentsRouter = (await import('../src/routes/punishments.js')).default;

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.childId = CHILD_ID; next(); });
app.use('/api/punishments', punishmentsRouter);

beforeEach(() => {
  balance = 10;
  punishmentWrites = 0;
  events.length = 0;
  openConnections = 0;
  maxOpenConnections = 0;
});

describe('withChildLock', () => {
  it('bloquea la fila del niño, hace commit y libera la conexión', async () => {
    const result = await withChildLock(CHILD_ID, async () => 'ok');

    expect(result).toBe('ok');
    expect(events).toEqual(['BEGIN', 'SELECT id FROM', 'COMMIT', 'RELEASE']);
  });

  it('ante un error hace rollback, libera la conexión y propaga el error', async () => {
    await expect(withChildLock(CHILD_ID, async () => { throw new Error('boom'); })).rejects.toThrow('boom');

    expect(events).toEqual(['BEGIN', 'SELECT id FROM', 'ROLLBACK', 'RELEASE']);
    expect(openConnections).toBe(0);
  });

  it('serializa operaciones del mismo niño y no retiene conexiones mientras espera', async () => {
    const order: string[] = [];
    await Promise.all([1, 2, 3].map(n => withChildLock(CHILD_ID, async () => {
      order.push(`start${n}`);
      await new Promise(r => setTimeout(r, 5));
      order.push(`end${n}`);
    })));

    expect(order).toEqual(['start1', 'end1', 'start2', 'end2', 'start3', 'end3']);
    expect(maxOpenConnections).toBe(1);
  });

  it('un fallo no atasca la cola del niño', async () => {
    await expect(runExclusiveForChild(CHILD_ID, async () => { throw new Error('x'); })).rejects.toThrow('x');

    await expect(runExclusiveForChild(CHILD_ID, async () => 'sigue')).resolves.toBe('sigue');
  });
});

describe('POST /api/punishments/:id/apply', () => {
  const apply = () => request(app).post('/api/punishments/r/apply').send({});

  it('dos castigos simultáneos con saldo para uno: uno se aplica y el otro recibe 400', async () => {
    const results = await Promise.all([apply(), apply()]);

    expect(results.map(r => r.status).sort()).toEqual([200, 400]);
    expect(punishmentWrites).toBe(1);
    expect(balance).toBe(0); // nunca negativo
  });

  it('aplica el castigo y devuelve el saldo restante', async () => {
    const res = await apply();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ coinsSpent: 10, coinsRemaining: 0 });
  });
});
