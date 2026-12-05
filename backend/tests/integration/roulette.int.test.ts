/**
 * Integración REAL (MariaDB): ruleta diaria y su exclusión mutua con /progress/complete.
 *
 * Correr:  INTEGRATION_DB_URL='mysql://user:pass@127.0.0.1:3317/chichi_int_test' npm run test:integration
 * (desde backend/; base local terminada en `_test`). Sin la variable se saltan.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { addTask, balance, buildApp, closePool, count, CHILD, hasDb, pool, resetData } from './helpers.js';
import { getRoutineDayWindow } from '../../src/services/routine.js';

describe.skipIf(!hasDb)('ruleta contra MariaDB real', () => {
  let app: Express;
  let today: string;
  beforeAll(async () => { app = await buildApp(); });
  afterAll(async () => { await closePool(); });
  beforeEach(async () => {
    await resetData();
    await addTask('leer', 5, CHILD, 'incentivos');
    today = (await getRoutineDayWindow(CHILD)).date;
    await pool.execute(`INSERT INTO daily_roulette (child_id, task_id, date, spun_at, multiplier) VALUES (?, 'leer', ?, UTC_TIMESTAMP(), 3)`, [CHILD, today]);
  });

  const rouletteComplete = () => request(app).post('/api/roulette/complete').send({ taskId: 'leer', taskName: 'Leer' });
  const progressComplete = () => request(app).post('/api/progress/complete').send({ taskId: 'leer', taskName: 'Leer', coins: 999 }); // `coins` del cliente se ignora

  it('10 POST /roulette/complete simultáneos: UN solo crédito 3x', async () => {
    const res = await Promise.all(Array.from({ length: 10 }, rouletteComplete));
    expect(res.filter(r => r.status === 200)).toHaveLength(1);
    expect(res.filter(r => r.status === 409)).toHaveLength(9);
    expect(res.find(r => r.status === 200)!.body.coins).toBe(15);
    expect(await balance()).toBe(15);
    expect(await count(`SELECT 1 FROM activity_log WHERE task_id='leer' AND action='complete'`)).toBe(1);
  });

  it('tras la ruleta, /progress/complete el mismo día se rechaza (no 3x + 1x)', async () => {
    expect((await rouletteComplete()).status).toBe(200);
    const second = await progressComplete();
    expect(second.status).toBe(409);
    expect(await balance()).toBe(15);
  });

  it('tras /progress/complete (1x), el bonus de la ruleta se rechaza', async () => {
    expect((await progressComplete()).status).toBe(200);
    const bonus = await rouletteComplete();
    expect(bonus.status).toBe(409);
    expect(await balance()).toBe(5);
  });

  it('5 ruleta + 5 progress a la vez: el saldo es 15 o 5, jamás 20 ni múltiplos', async () => {
    const res = await Promise.all([...Array(5)].flatMap(() => [rouletteComplete(), progressComplete()]));
    expect(res.filter(r => r.status === 200)).toHaveLength(1);
    expect([5, 15]).toContain(await balance());
    expect(await count(`SELECT 1 FROM activity_log WHERE task_id='leer' AND action='complete'`)).toBe(1);
  });

  it('rollback: si el INSERT del crédito falla, el reclamo se revierte y el bonus sigue disponible', async () => {
    // Fuerza el fallo del INSERT con un nombre de tarea demasiado largo (task_name VARCHAR(150)); el modo estricto es el default de MariaDB/MySQL 8.
    const bad = await request(app).post('/api/roulette/complete').send({ taskId: 'leer', taskName: 'x'.repeat(400) });
    expect(bad.status).toBe(500);
    expect(await count(`SELECT 1 FROM daily_roulette WHERE completed_at IS NOT NULL`)).toBe(0);
    expect(await balance()).toBe(0);
    expect((await rouletteComplete()).status).toBe(200);
    expect(await balance()).toBe(15);
  });

  it('10 /roulette/spin simultáneos: una sola fila para el día', async () => {
    await pool.execute('DELETE FROM daily_roulette');
    const res = await Promise.all(Array.from({ length: 10 }, () => request(app).post('/api/roulette/spin').send({})));
    expect(res.every(r => r.status === 200)).toBe(true);
    expect(new Set(res.map(r => r.body.taskId)).size).toBe(1);
    expect(await count('SELECT 1 FROM daily_roulette')).toBe(1);
  });
});
