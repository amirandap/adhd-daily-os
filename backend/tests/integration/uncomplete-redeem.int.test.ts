/**
 * Integración REAL (MariaDB): descompletar tarea vs canjear premio con el saldo
 * justo. Ambos mutan el mismo saldo; el lock por niño impide que los dos pasen.
 *
 * Correr:  INTEGRATION_DB_URL='mysql://user:pass@127.0.0.1:3317/chichi_int_test' npm run test:integration
 * (desde backend/; base local terminada en `_test`). Sin la variable se saltan.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { addReward, addTask, balance, buildApp, closePool, count, hasDb, resetData } from './helpers.js';

describe.skipIf(!hasDb)('uncomplete + redeem concurrentes contra MariaDB real', () => {
  let app: Express;
  beforeAll(async () => { app = await buildApp(); });
  afterAll(async () => { await closePool(); });
  beforeEach(async () => {
    await resetData();
    await addTask('leer', 10);
    await addReward('helado', 10);
  });

  const complete = () => request(app).post('/api/progress/complete').send({ taskId: 'leer', taskName: 'Leer', coins: 10 });
  const uncomplete = () => request(app).post('/api/progress/uncomplete').send({ taskId: 'leer', taskName: 'Leer', coins: 10 });
  const redeem = () => request(app).post('/api/rewards/helado/redeem').send({});

  it('saldo exacto (10): uncomplete y redeem a la vez → exactamente uno gana, saldo nunca negativo (20 rondas)', async () => {
    for (let round = 0; round < 20; round++) {
      await resetData();
      await addTask('leer', 10);
      await addReward('helado', 10);
      expect((await complete()).status).toBe(200);
      expect(await balance()).toBe(10);

      // Orden de lanzamiento alterno para cubrir ambos interleavings.
      const [a, b] = round % 2 === 0 ? await Promise.all([uncomplete(), redeem()]) : (await Promise.all([redeem(), uncomplete()])).reverse();
      const wins = [a.status === 200, b.status === 200].filter(Boolean).length;
      expect(wins, `ronda ${round}: uncomplete=${a.status} redeem=${b.status}`).toBe(1);
      expect(await balance()).toBe(0);
    }
  });

  it('5 uncomplete + 5 redeem simultáneos: un solo débito neto, saldo >= 0', async () => {
    expect((await complete()).status).toBe(200);
    const res = await Promise.all([...Array(5)].flatMap(() => [uncomplete(), redeem()]));
    expect(res.filter(r => r.status === 200)).toHaveLength(1);
    expect(await balance()).toBe(0);
    expect(await count(`SELECT 1 FROM activity_log WHERE task_id='leer' AND action='uncomplete'`)
      + await count(`SELECT 1 FROM activity_log WHERE reward_id='helado' AND action='redeem'`)).toBe(1);
  });

  it('10 complete simultáneos: un solo crédito (idempotente por día)', async () => {
    const res = await Promise.all(Array.from({ length: 10 }, complete));
    expect(res.filter(r => r.status === 200)).toHaveLength(1);
    expect(await balance()).toBe(10);
  });

  it('el `coins` que manda el cliente se ignora: se acredita el valor real de la tarea', async () => {
    const res = await request(app).post('/api/progress/complete').send({ taskId: 'leer', taskName: 'Leer', coins: 99999 });
    expect(res.status).toBe(200);
    expect(await balance()).toBe(10);
  });
});
