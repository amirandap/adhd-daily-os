/**
 * Tests de `src/routes/progress.ts` — defensa anti-acuñación de monedas.
 *
 * `activity_log` es la ÚNICA fuente de verdad del saldo (el balance es
 * SUM(coins_change)). Si el handler escribiera el `coins` que viene en el
 * body, cualquiera con la API key podría acuñar monedas infinitas con un
 * curl. El handler debe leer SIEMPRE el valor real de `tasks`, scopeado por
 * `child_id`.
 *
 * El pool y la cola de escritura están mockeados: no se toca ninguna DB.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

// ── Mocks ─────────────────────────────────────────────────────────────────

const execute = vi.fn();
const sumField = vi.fn();
const addCreate = vi.fn().mockResolvedValue({ id: 'act-1' });

vi.mock('../src/services/database.js', () => ({
  TABLES: { ACTIVITY_LOG: 'activity_log', CHILD_STATS: 'child_stats' },
  getAllRecords: vi.fn().mockResolvedValue([]),
  sumField: (...args: unknown[]) => sumField(...args),
  pool: { execute: (...args: unknown[]) => execute(...args) },
}));

vi.mock('../src/utils/batchQueue.js', () => ({
  batchQueue: { addCreate: (...args: unknown[]) => addCreate(...args) },
}));

vi.mock('../src/utils/streak.js', () => ({
  bumpStreakOnTaskComplete: vi.fn().mockResolvedValue(undefined),
}));

const progressRouter = (await import('../src/routes/progress.js')).default;

// ── App de prueba ─────────────────────────────────────────────────────────

const CHILD_ID = 2; // Chichi

function makeApp(childId: number = CHILD_ID) {
  const app = express();
  app.use(express.json());
  // Simula lo que hace `requireChild` río arriba en server.ts.
  app.use((req, _res, next) => {
    req.childId = childId;
    next();
  });
  app.use('/api/progress', progressRouter);
  return app;
}

/** Fila escrita en activity_log por el handler. */
function activityWritten(): Record<string, unknown> | undefined {
  const call = addCreate.mock.calls[0];
  return call ? (call[1] as Record<string, unknown>) : undefined;
}

beforeEach(() => {
  execute.mockReset();
  sumField.mockReset();
  addCreate.mockReset();
  addCreate.mockResolvedValue({ id: 'act-1' });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

// ── Tests ─────────────────────────────────────────────────────────────────

describe('POST /api/progress/complete — anti-acuñación', () => {
  it('IGNORA el coins del body y acredita el de la DB', async () => {
    // El ataque: un curl con coins: 99999. La tarea real vale 5.
    execute.mockResolvedValue([[{ coins: 5 }], []]);

    const res = await request(makeApp())
      .post('/api/progress/complete')
      .send({ taskId: 'cepillarse', taskName: 'Cepillarse los dientes', coins: 99999 });

    expect(res.status).toBe(200);
    expect(res.body.coins).toBe(5);
    expect(activityWritten()?.coins_change).toBe(5);
    expect(activityWritten()?.coins_change).not.toBe(99999);
  });

  it('tampoco acepta un coins negativo del body (robar monedas a otro)', async () => {
    execute.mockResolvedValue([[{ coins: 5 }], []]);

    const res = await request(makeApp())
      .post('/api/progress/complete')
      .send({ taskId: 'cepillarse', taskName: 'Cepillarse', coins: 0 });

    expect(res.status).toBe(200);
    expect(activityWritten()?.coins_change).toBe(5);
  });

  it('busca la tarea SCOPEADA por child_id (no se puede completar la tarea de otro niño)', async () => {
    execute.mockResolvedValue([[{ coins: 5 }], []]);

    await request(makeApp(CHILD_ID))
      .post('/api/progress/complete')
      .send({ taskId: 'cepillarse', taskName: 'Cepillarse', coins: 1 });

    const [sql, params] = execute.mock.calls[0];
    expect(String(sql)).toMatch(/FROM tasks WHERE id = \? AND child_id = \?/i);
    expect(params).toEqual(['cepillarse', CHILD_ID]);
  });

  it('escribe la actividad con el child_id de la sesión, no uno del body', async () => {
    execute.mockResolvedValue([[{ coins: 5 }], []]);

    await request(makeApp(CHILD_ID))
      .post('/api/progress/complete')
      .send({ taskId: 'cepillarse', taskName: 'Cepillarse', coins: 1, childId: 999 });

    expect(addCreate.mock.calls[0][2]).toBe(CHILD_ID);
  });

  it('404 y CERO escrituras si la tarea no existe para ese niño', async () => {
    // Tarea inventada o de otro niño → nada se acredita.
    execute.mockResolvedValue([[], []]);

    const res = await request(makeApp())
      .post('/api/progress/complete')
      .send({ taskId: 'tarea-fantasma', taskName: 'Inventada', coins: 500 });

    expect(res.status).toBe(404);
    expect(addCreate).not.toHaveBeenCalled();
  });

  it('rechaza el body inválido antes de tocar la DB (validación Zod)', async () => {
    const res = await request(makeApp())
      .post('/api/progress/complete')
      .send({ taskName: 'sin taskId', coins: 5 });

    expect(res.status).toBe(400);
    expect(execute).not.toHaveBeenCalled();
    expect(addCreate).not.toHaveBeenCalled();
  });

  it('un fallo del streak NO pierde la tarea ya registrada', async () => {
    // El streak es un extra; la moneda ya se ganó.
    execute.mockResolvedValue([[{ coins: 5 }], []]);
    const streak = await import('../src/utils/streak.js');
    vi.mocked(streak.bumpStreakOnTaskComplete).mockRejectedValueOnce(new Error('DB caída'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const res = await request(makeApp())
      .post('/api/progress/complete')
      .send({ taskId: 'cepillarse', taskName: 'Cepillarse', coins: 5 });

    expect(res.status).toBe(200);
    expect(activityWritten()?.coins_change).toBe(5);
  });
});

describe('POST /api/progress/uncomplete — no puede dejar el saldo en negativo', () => {
  it('descuenta el valor de la DB, no el del body', async () => {
    execute.mockImplementation(async (sql: string) => /FROM tasks/i.test(sql)
      ? [[{ id: 'cepillarse' }], []] : [[{ action: 'complete', coins_change: 5 }], []]);
    sumField.mockResolvedValue(100);

    const res = await request(makeApp())
      .post('/api/progress/uncomplete')
      .send({ taskId: 'cepillarse', taskName: 'Cepillarse', coins: 0 });

    expect(res.status).toBe(200);
    expect(res.body.coins).toBe(-5);
    expect(activityWritten()?.coins_change).toBe(-5);
  });

  it('400 y cero escrituras si descontar dejaría el saldo negativo', async () => {
    execute.mockImplementation(async (sql: string) => /FROM tasks/i.test(sql)
      ? [[{ id: 'cepillarse' }], []] : [[{ action: 'complete', coins_change: 50 }], []]);
    sumField.mockResolvedValue(10);

    const res = await request(makeApp())
      .post('/api/progress/uncomplete')
      .send({ taskId: 'cepillarse', taskName: 'Cepillarse', coins: 50 });

    expect(res.status).toBe(400);
    expect(addCreate).not.toHaveBeenCalled();
  });

  it('reverses the historical 25 coins even after task price is changed to 5', async () => {
    execute.mockImplementation(async (sql: string) => /FROM tasks/i.test(sql)
      ? [[{ id: 'comer-almuerzo', coins: 5 }], []]
      : [[{ action: 'complete', coins_change: 25 }], []]);
    sumField.mockResolvedValue(50);

    const res = await request(makeApp())
      .post('/api/progress/uncomplete')
      .send({ taskId: 'comer-almuerzo', taskName: 'Comer el almuerzo', coins: 5 });

    expect(res.status).toBe(200);
    expect(res.body.coins).toBe(-25);
    expect(activityWritten()?.coins_change).toBe(-25);
  });

  it('rejects duplicate undo when last task action is uncomplete', async () => {
    execute.mockImplementation(async (sql: string) => /FROM tasks/i.test(sql)
      ? [[{ id: 'comer-almuerzo' }], []]
      : [[{ action: 'uncomplete', coins_change: -25 }], []]);
    const res = await request(makeApp())
      .post('/api/progress/uncomplete')
      .send({ taskId: 'comer-almuerzo', taskName: 'Comer el almuerzo', coins: 5 });
    expect(res.status).toBe(409);
    expect(addCreate).not.toHaveBeenCalled();
  });

  it('calcula el saldo desde activity_log filtrado por child_id', async () => {
    execute.mockImplementation(async (sql: string) => /FROM tasks/i.test(sql)
      ? [[{ id: 'cepillarse' }], []] : [[{ action: 'complete', coins_change: 5 }], []]);
    sumField.mockResolvedValue(100);

    await request(makeApp(CHILD_ID))
      .post('/api/progress/uncomplete')
      .send({ taskId: 'cepillarse', taskName: 'Cepillarse', coins: 5 });

    expect(sumField).toHaveBeenCalledWith('activity_log', 'coins_change', { child_id: CHILD_ID });
  });
});
