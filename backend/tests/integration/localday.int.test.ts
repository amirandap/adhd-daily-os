/**
 * Integración REAL (MariaDB): el "día" es el día LOCAL (America/Santo_Domingo, UTC-4),
 * no el día UTC ni `CURDATE()` de la BD. 19:55 y 20:05 locales (23:55Z / 00:05Z) son
 * el mismo día para límites de canje, ruleta y completar tareas.
 *
 * Solo se falsea `Date` (el reloj de la app); la BD sigue siendo real.
 *
 * Correr:  INTEGRATION_DB_URL='mysql://user:pass@127.0.0.1:3317/chichi_int_test' npm run test:integration
 * (desde backend/; base local terminada en `_test`). Sin la variable se saltan.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { addLedger, addReward, addTask, balance, buildApp, closePool, CHILD, hasDb, pool, resetData } from './helpers.js';
import { getRoutineDayWindow } from '../../src/services/routine.js';

const at = (iso: string) => vi.setSystemTime(new Date(iso));

describe.skipIf(!hasDb)('día local contra MariaDB real', () => {
  let app: Express;
  beforeAll(async () => { app = await buildApp(); });
  afterAll(async () => { await closePool(); });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-05T23:55:00Z');
    await resetData();
  });
  afterEach(() => { vi.useRealTimers(); });

  const redeem = (id: string) => request(app).post(`/api/rewards/${id}/redeem`).send({});

  it('ventana del día local: 23:55Z y 00:05Z caen en el mismo día (2026-12-05), empieza 04:00Z', async () => {
    const a = await getRoutineDayWindow(CHILD, new Date('2026-12-05T23:55:00Z'));
    const b = await getRoutineDayWindow(CHILD, new Date('2026-12-06T00:05:00Z'));
    expect(a.date).toBe('2026-12-05');
    expect(b.date).toBe('2026-12-05');
    expect(a.startUtc).toBe('2026-12-05 04:00:00');
    expect(a.endUtc).toBe('2026-12-06 04:00:00');
    expect((await getRoutineDayWindow(CHILD, new Date('2026-12-06T04:05:00Z'))).date).toBe('2026-12-06');
  });

  it('límite diario 1: canje a las 19:55 locales cuenta para las 20:05 locales (cruce de medianoche UTC)', async () => {
    await addReward('cine', 5, { daily: 1 });
    await addLedger(100);
    expect((await redeem('cine')).status).toBe(200);             // 19:55 local
    at('2026-12-06T00:05:00Z');                                  // 20:05 local, otro día UTC
    const second = await redeem('cine');
    expect(second.status).toBe(429);
    expect(second.body.code).toBe('DAILY_LIMIT_REACHED');
    expect(await balance()).toBe(95);
  });

  it('...y al cruzar la medianoche LOCAL (00:05 local = 04:05Z) el límite se renueva', async () => {
    await addReward('cine', 5, { daily: 1 });
    await addLedger(100);
    expect((await redeem('cine')).status).toBe(200);
    at('2026-12-06T04:05:00Z');
    expect((await redeem('cine')).status).toBe(200);
    expect(await balance()).toBe(90);
  });

  it('un canje previo a las 23:55Z (insertado a mano) cuenta a las 00:05Z; uno de las 03:55Z del día UTC siguiente no es del día anterior', async () => {
    await addReward('cine', 5, { daily: 1 });
    await addLedger(100, { ts: '2026-12-05 10:00:00' });
    await addLedger(-5, { rewardId: 'cine', ts: '2026-12-05 23:55:00' });
    at('2026-12-06T00:05:00Z');
    expect((await redeem('cine')).status).toBe(429);
    // Un canje a las 03:55Z (23:55 local del 05) sigue siendo "hoy" local hasta las 04:00Z.
    await pool.execute(`DELETE FROM activity_log WHERE reward_id='cine'`);
    await addLedger(-5, { rewardId: 'cine', ts: '2026-12-06 03:55:00' });
    at('2026-12-06T04:05:00Z');
    expect((await redeem('cine')).status).toBe(200);
  });

  it('ruleta: la clave "hoy" a las 00:05Z sigue siendo la del 05 local; GET /today la encuentra y /complete cobra 3x', async () => {
    await addTask('leer', 5, CHILD, 'incentivos');
    await pool.execute(`INSERT INTO daily_roulette (child_id, task_id, date, spun_at, multiplier) VALUES (?, 'leer', '2026-12-05', '2026-12-05 23:55:00', 3)`, [CHILD]);
    at('2026-12-06T00:05:00Z');
    const today = await request(app).get('/api/roulette/today');
    expect(today.status).toBe(200);
    expect(today.body.date).toBe('2026-12-05');
    const done = await request(app).post('/api/roulette/complete').send({ taskId: 'leer', taskName: 'Leer' });
    expect(done.status).toBe(200);
    expect(done.body.coins).toBe(15);
    // Ya cobrado: no se puede otra vez dentro del mismo día local.
    expect((await request(app).post('/api/roulette/complete').send({ taskId: 'leer', taskName: 'Leer' })).status).toBe(409);
    // Pasada la medianoche local, la ruleta de ayer ya no es "hoy".
    at('2026-12-06T04:05:00Z');
    expect((await request(app).get('/api/roulette/today')).status).toBe(404);
  });

  it('completar tarea: hecha a las 23:55Z no se puede repetir a las 00:05Z (mismo día local) pero sí después de las 04:00Z', async () => {
    await addTask('leer', 5);
    const body = { taskId: 'leer', taskName: 'Leer', coins: 5 };
    expect((await request(app).post('/api/progress/complete').send(body)).status).toBe(200);
    at('2026-12-06T00:05:00Z');
    expect((await request(app).post('/api/progress/complete').send(body)).status).toBe(409);
    at('2026-12-06T04:05:00Z');
    expect((await request(app).post('/api/progress/complete').send(body)).status).toBe(200);
    expect(await balance()).toBe(10);
  });
});
