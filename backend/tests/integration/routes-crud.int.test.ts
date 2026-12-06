/**
 * Integración REAL (MariaDB): las rutas CRUD que antes pasaban por la capa de
 * registros genérica (incidentes, categorías, tareas, premios, castigos, stats,
 * timeline) ahora usan `pool.execute` directo. Estos tests fijan el JSON que
 * consume el frontend y el aislamiento por `child_id` contra el motor real.
 *
 * Correr:  INTEGRATION_DB_URL='mysql://user:pass@127.0.0.1:3317/chichi_int_test' npm run test:integration
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import express, { type Express } from 'express';
import request from 'supertest';
import { addLedger, addReward, addTask, balance, closePool, CHILD, hasDb, OTHER_CHILD, pool, resetData } from './helpers.js';

// requireChild exige un JWT con sesión; aquí solo importa el `child_id` fijado por el header.
vi.mock('../../src/middleware/auth.js', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireChild: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

describe.skipIf(!hasDb)('rutas CRUD contra MariaDB real', () => {
  let app: Express;
  const as = (child: number) => ({ 'x-test-child': String(child) });

  beforeAll(async () => {
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.childId = Number(req.header('x-test-child') ?? CHILD); next(); });
    app.use('/api/incidentes', (await import('../../src/routes/incidentes.js')).default);
    app.use('/api/categories', (await import('../../src/routes/categories.js')).default);
    app.use('/api/tasks', (await import('../../src/routes/tasks.js')).default);
    app.use('/api/rewards', (await import('../../src/routes/rewards.js')).default);
    app.use('/api/punishments', (await import('../../src/routes/punishments.js')).default);
    app.use('/api/stats', (await import('../../src/routes/stats.js')).default);
    app.use('/api/timeline', (await import('../../src/routes/timeline.js')).default);
  });
  afterAll(async () => { await closePool(); });
  beforeEach(async () => {
    await resetData();
    await pool.query('SET FOREIGN_KEY_CHECKS=0');
    await pool.query('TRUNCATE TABLE registro_incidentes');
    await pool.query('TRUNCATE TABLE punishments');
    await pool.query('SET FOREIGN_KEY_CHECKS=1');
  });

  it('incidentes: POST guarda arrays JSON, GET los devuelve parseados y solo del niño', async () => {
    const body = {
      fecha: '2026-03-04', horaInicio: '15:30:00', duracion: 12, lugar: 'casa',
      personasPresentes: ['mamá', 'papá'], descripcionComportamiento: 'Se frustró con 🧩',
      emocionesObservadas: ['ira'], intensidad: 7, estrategiasUsadas: [], responsable: 'Ale',
    };
    const created = await request(app).post('/api/incidentes').set(as(CHILD)).send(body);
    expect(created.status).toBe(201);
    await request(app).post('/api/incidentes').set(as(OTHER_CHILD)).send({ ...body, descripcionComportamiento: 'ajeno' });

    const list = await request(app).get('/api/incidentes').set(as(CHILD));
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({
      id: created.body.id, horaInicio: '15:30:00', duracion: 12, personasPresentes: ['mamá', 'papá'],
      emocionesObservadas: ['ira'], estrategiasUsadas: [], factorFisico: [], intensidad: 7,
      descripcionComportamiento: 'Se frustró con 🧩', lugar: 'casa', disparador: null,
    });
    expect(list.body[0].fecha).toContain('2026-03-0');
    expect(typeof list.body[0].createdAt).toBe('string');
  });

  it('categorías: CRUD, filtros por tipo/applicable_to y metadata JSON', async () => {
    const mk = (id: string, type: string, applicableTo: string, orderIndex: number) =>
      request(app).post('/api/categories').send({ id, name: id, emoji: '⭐', type, applicableTo, orderIndex, metadata: { color: id } });
    expect((await mk('c-skill', 'skill', 'tasks', 2)).status).toBe(201);
    await mk('c-both', 'time_slot', 'both', 1);
    await mk('c-rew', 'time_slot', 'rewards', 0);

    const one = await request(app).get('/api/categories/c-skill');
    expect(one.body).toEqual({ id: 'c-skill', name: 'c-skill', emoji: '⭐', type: 'skill', applicableTo: 'tasks', orderIndex: 2, metadata: { color: 'c-skill' } });
    expect((await request(app).get('/api/categories?type=time_slot')).body.map((c: { id: string }) => c.id)).toEqual(['c-rew', 'c-both']);
    expect((await request(app).get('/api/categories?applicable_to=tasks')).body.map((c: { id: string }) => c.id)).toEqual(['incentivos', 'c-both', 'c-skill']);

    const patched = await request(app).patch('/api/categories/c-skill').send({ name: 'Nuevo', orderIndex: 5 });
    expect(patched.body).toMatchObject({ id: 'c-skill', name: 'Nuevo', orderIndex: 5, metadata: { color: 'c-skill' } });
    expect((await request(app).patch('/api/categories/nada').send({ name: 'x' })).status).toBe(404);
    expect((await request(app).delete('/api/categories/c-skill')).status).toBe(204);
    expect((await request(app).delete('/api/categories/c-skill')).status).toBe(404);
  });

  it('tareas: CRUD completo, reorder y aislamiento entre niños', async () => {
    const make = (id: string) => request(app).post('/api/tasks').set(as(CHILD))
      .send({ id, name: `T ${id}`, description: 'desc', skill: 'c1', coins: 5, emoji: '🪥', categoryId: 'incentivos', startTime: '07:00', endTime: '07:30' });
    await pool.query(`INSERT INTO categories (id,name,emoji,type,applicable_to) VALUES ('c1','Skill','⭐','skill','tasks')`);
    const first = await make('a');
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect((await make('a')).status).toBe(409);
    await make('b');

    const one = await request(app).get('/api/tasks/a').set(as(CHILD));
    expect(one.body).toMatchObject({ id: 'a', name: 'T a', skillId: 'c1', taskTypeId: 'incentivos', coins: 5, startTime: '07:00:00', completed: false });
    expect(typeof one.body.createdAt).toBe('string');
    expect((await request(app).get('/api/tasks/a').set(as(OTHER_CHILD))).status).toBe(404);

    expect((await request(app).patch('/api/tasks/a').set(as(OTHER_CHILD)).send({ coins: 99 })).status).toBe(404);
    expect((await request(app).patch('/api/tasks/a').set(as(CHILD)).send({ coins: 9, daysOfWeek: '1,2' })).status).toBe(200);
    expect((await request(app).put('/api/tasks/b').set(as(CHILD))
      .send({ name: 'B2', description: 'd2', coins: 3, emoji: '🧼', categoryId: 'incentivos', startTime: '' })).status).toBe(200);

    expect((await request(app).patch('/api/tasks/reorder').set(as(CHILD)).send({ tasks: [{ id: 'b', displayOrder: 1 }, { id: 'a', displayOrder: 2 }] })).status).toBe(200);
    const list = await request(app).get('/api/tasks').set(as(CHILD));
    expect(list.body.map((t: { id: string }) => t.id)).toEqual(['b', 'a']);
    expect(list.body[0]).toMatchObject({ name: 'B2', coins: 3, startTime: null, skillId: 'c1', taskTypeId: 'incentivos' });
    expect(list.body[1]).toMatchObject({ coins: 9, daysOfWeek: '1,2' });

    // Un niño no puede reordenar ni borrar tareas de otro.
    expect((await request(app).patch('/api/tasks/reorder').set(as(OTHER_CHILD)).send({ tasks: [{ id: 'a', displayOrder: 9 }] })).status).toBe(500);
    expect((await request(app).delete('/api/tasks/a').set(as(OTHER_CHILD))).status).toBe(404);
    expect((await request(app).delete('/api/tasks/a').set(as(CHILD))).status).toBe(204);
    expect((await request(app).get('/api/tasks/a').set(as(CHILD))).status).toBe(404);
  });

  it('premios: CRUD, orden por costo desc, límites y unlockWindows, aislamiento', async () => {
    await addReward('barato', 5);
    await addReward('caro', 50, { daily: 2 });
    await addReward('ajeno', 70, { childId: OTHER_CHILD });

    const list = await request(app).get('/api/rewards').set(as(CHILD));
    expect(list.body.map((r: { id: string }) => r.id)).toEqual(['caro', 'barato']);
    expect(list.body[0]).toMatchObject({ id: 'caro', cost: 50, dailyRedeemLimit: 2, prerequisiteStatus: null, unlockWindows: null });

    const created = await request(app).post('/api/rewards').set(as(CHILD)).send({
      id: 'nuevo', name: 'Nuevo', type: 'incentivos', cost: 12, emoji: '🍦', categoryId: 'incentivos',
      weeklyRedeemLimit: 3, unlockWindows: [{ days: [1, 2], from: '14:00', until: '16:00' }],
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ id: 'nuevo', cost: 12, rewardTypeId: 'incentivos', timeSlotId: 'incentivos', weeklyRedeemLimit: 3 });
    expect(created.body.unlockWindows).toEqual([{ days: [1, 2], from: '14:00', until: '16:00' }]);
    expect((await request(app).post('/api/rewards').set(as(CHILD)).send({ id: 'nuevo', name: 'X', type: 't', cost: 1, emoji: 'x' })).status).toBe(409);
    // id ya usado por OTRO niño: la clave primaria es global → 409, no 500
    expect((await request(app).post('/api/rewards').set(as(CHILD)).send({ id: 'ajeno', name: 'X', type: 't', cost: 1, emoji: 'x' })).status).toBe(409);

    const put = await request(app).put('/api/rewards/nuevo').set(as(CHILD)).send({ name: 'Renombrado', type: 'incentivos', categoryId: 'incentivos', cost: 20, emoji: '🍨', dailyRedeemLimit: 1 });
    expect(put.body).toMatchObject({ name: 'Renombrado', cost: 20, dailyRedeemLimit: 1, weeklyRedeemLimit: 3 });
    expect((await request(app).put('/api/rewards/ajeno').set(as(CHILD)).send({ name: 'X', type: 't', cost: 1, emoji: 'x' })).status).toBe(404);
    expect((await request(app).delete('/api/rewards/ajeno').set(as(CHILD))).status).toBe(404);
    expect((await request(app).get('/api/rewards/ajeno').set(as(CHILD))).status).toBe(404);
    expect((await request(app).delete('/api/rewards/nuevo').set(as(CHILD))).status).toBe(204);
  });

  it('castigos: CRUD, aplicar descuenta saldo y no cruza de niño', async () => {
    const created = await request(app).post('/api/punishments').set(as(CHILD)).send({ id: 'p1', name: 'Sin tablet', cost: 10 });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ id: 'p1', name: 'Sin tablet', emoji: '⚠️', cost: 10, active: true, displayOrder: 0, childId: CHILD });
    expect(typeof created.body.createdAt).toBe('string');
    expect((await request(app).post('/api/punishments').set(as(CHILD)).send({ id: 'p1', name: 'X', cost: 1 })).status).toBe(409);
    expect((await request(app).post('/api/punishments').set(as(OTHER_CHILD)).send({ id: 'p1', name: 'X', cost: 1 })).status).toBe(409);
    expect((await request(app).get('/api/punishments/p1').set(as(OTHER_CHILD))).status).toBe(404);

    const put = await request(app).put('/api/punishments/p1').set(as(CHILD)).send({ name: 'Menos tablet', cost: 8, active: false, displayOrder: 2 });
    expect(put.body).toMatchObject({ name: 'Menos tablet', cost: 8, active: false, displayOrder: 2 });

    expect((await request(app).post('/api/punishments/p1/apply').set(as(CHILD))).status).toBe(400); // sin saldo
    await addLedger(20);
    const applied = await request(app).post('/api/punishments/p1/apply').set(as(CHILD));
    expect(applied.body).toEqual({ coinsSpent: 8, coinsRemaining: 12 });
    expect(await balance()).toBe(12);
    expect((await request(app).post('/api/punishments/p1/apply').set(as(OTHER_CHILD))).status).toBe(404);

    expect((await request(app).get('/api/punishments').set(as(CHILD))).body).toHaveLength(1);
    expect((await request(app).delete('/api/punishments/p1').set(as(OTHER_CHILD))).status).toBe(404);
    expect((await request(app).delete('/api/punishments/p1').set(as(CHILD))).status).toBe(204);
  });

  it('stats y timeline: saldo del ledger por niño, filtros y paginación', async () => {
    await addTask('t1', 5);
    await addReward('r1', 5);
    await addLedger(10, { taskId: 't1', ts: '2026-02-01 12:00:00' });
    await addLedger(-4, { rewardId: 'r1', ts: '2026-02-02 12:00:00' });
    await addLedger(99, { childId: OTHER_CHILD });
    await pool.query('UPDATE child_stats SET tasks_completed = 7, current_streak = 3 WHERE child_id = ?', [CHILD]);

    expect((await request(app).get('/api/stats').set(as(CHILD))).body).toEqual({ totalCoins: 6, tasksCompleted: 7, currentStreak: 3, availableCoins: 6 });
    expect((await request(app).get('/api/stats').set(as(OTHER_CHILD))).body).toMatchObject({ totalCoins: 99, currentStreak: 0, availableCoins: 99 });

    const tl = await request(app).get('/api/timeline').set(as(CHILD));
    expect(tl.body.map((e: { type: string }) => e.type)).toEqual(['reward_redemption', 'task_complete']);
    expect(tl.body[0]).toMatchObject({ emoji: '🎁', coinsChange: -4, subtitle: 'Premio canjeado' });
    expect((await request(app).get('/api/timeline?type=task').set(as(CHILD))).body).toHaveLength(1);
    expect((await request(app).get('/api/timeline?date=2026-02-01').set(as(CHILD))).body).toHaveLength(1);
    expect((await request(app).get('/api/timeline?type=bogus').set(as(CHILD))).body).toEqual([]);
    expect((await request(app).get('/api/timeline?limit=1&offset=1').set(as(CHILD))).body).toHaveLength(1);

    const act = await request(app).get('/api/timeline/activity?type=reward&from=2026-02-01&to=2026-02-02').set(as(CHILD));
    expect(act.body).toMatchObject({ total: 1, balance: -4, limit: 50, offset: 0 });
    expect(act.body.items[0]).toMatchObject({ type: 'reward', action: 'redeem', coinsChange: -4 });
  });
});
