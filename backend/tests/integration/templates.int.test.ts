/**
 * Integración REAL (MariaDB): exportar/importar configuración + resumen semanal.
 * Correr: INTEGRATION_DB_URL=... npm run test:integration (ver redeem.int.test.ts).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import express, { type Express } from 'express';
import request from 'supertest';
import { addLedger, addReward, addTask, closePool, count, CHILD, hasDb, OTHER_CHILD, pool, resetData } from './helpers.js';

const ORG_A = 'org-a-test';
const ORG_B = 'org-b-test';

describe.skipIf(!hasDb)('plantillas y resumen semanal contra MariaDB real', () => {
  let app: Express;
  beforeAll(async () => {
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.childId = Number(req.header('x-test-child') ?? CHILD);
      req.organizationId = req.header('x-test-org') ?? ORG_A;
      next();
    });
    app.use('/api/templates', (await import('../../src/routes/templates.js')).default);
    app.use('/api/stats/weekly-summary', (await import('../../src/routes/weeklySummary.js')).default);
  });
  afterAll(async () => {
    await pool.query('DELETE FROM punishments');
    await closePool();
  });
  beforeEach(async () => {
    await resetData();
    await pool.query('DELETE FROM punishments');
    await pool.execute('UPDATE children SET organization_id = ? WHERE id = ?', [ORG_A, CHILD]);
    await pool.execute('UPDATE children SET organization_id = ? WHERE id = ?', [ORG_B, OTHER_CHILD]);
  });

  const template = {
    version: 1,
    categories: [{ name: 'Mañana', emoji: '🌅', type: 'time_slot', applicableTo: 'both' }],
    tasks: [
      { name: 'Cepillarse', emoji: '🪥', coins: 5, timeSlot: 'Mañana', daysOfWeek: '1,2,3,4,5' },
      { name: 'Cama', emoji: '🛏️', coins: 3 },
    ],
    rewards: [{ name: 'Helado', emoji: '🍦', cost: 20, dailyRedeemLimit: 1 }],
    punishments: [{ name: 'Sin tablet', emoji: '📵', cost: 5 }],
  };

  it('dryRun devuelve conteos y no escribe nada', async () => {
    const res = await request(app).post('/api/templates/import?dryRun=1').send(template);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ dryRun: true, tasks: { created: 2 }, rewards: { created: 1 }, punishments: { created: 1 }, categories: { created: 1 } });
    expect(await count('SELECT 1 FROM tasks WHERE child_id = ?', [CHILD])).toBe(0);
    expect(await count(`SELECT 1 FROM categories WHERE name = 'Mañana'`)).toBe(0);
  });

  it('importa en una transacción, omite duplicados por nombre y nunca pisa lo existente', async () => {
    await addTask('existente', 9, CHILD);
    await pool.execute(`UPDATE tasks SET name = 'cepillarse' WHERE id = 'existente'`);
    const res = await request(app).post('/api/templates/import').send(template);
    expect(res.status).toBe(200);
    expect(res.body.tasks).toEqual({ created: 1, skipped: ['Cepillarse'] });
    const [rows] = await pool.execute('SELECT coins FROM tasks WHERE id = ?', ['existente']) as any[];
    expect(rows[0].coins).toBe(9); // intacta
    // segunda importación: todo omitido
    const again = await request(app).post('/api/templates/import').send(template);
    expect(again.body).toMatchObject({ tasks: { created: 0 }, rewards: { created: 0 }, punishments: { created: 0 }, categories: { created: 0 } });
  });

  it('rechaza JSON inválido con 400 y no escribe', async () => {
    const res = await request(app).post('/api/templates/import').send({ version: 1, tasks: [{ name: 'x', emoji: '1', coins: -3 }] });
    expect(res.status).toBe(400);
    expect(await count('SELECT 1 FROM tasks')).toBe(0);
  });

  it('exporta sin ids/ids de niño/saldo ni datos de otro niño, y las categorías solo las usadas', async () => {
    await request(app).post('/api/templates/import').send(template);
    await addTask('ajena', 7, OTHER_CHILD);
    await addReward('premio-ajeno', 5, { childId: OTHER_CHILD });
    await addLedger(100);
    const res = await request(app).get('/api/templates/export');
    expect(res.status).toBe(200);
    const json = JSON.stringify(res.body);
    expect(res.body.tasks.map((t: { name: string }) => t.name).sort()).toEqual(['Cama', 'Cepillarse']);
    expect(res.body.categories).toEqual([{ name: 'Mañana', emoji: '🌅', type: 'time_slot', applicableTo: 'both' }]);
    expect(res.body.tasks[0].timeSlot ?? res.body.tasks[1].timeSlot).toBe('Mañana');
    expect(json).not.toMatch(/child_id|childId|"id"|balance|Tarea ajena|premio-ajeno|incentivos/i);
    // re-importable tal cual en otra familia
    const other = await request(app).post('/api/templates/import').set('x-test-child', String(OTHER_CHILD)).set('x-test-org', ORG_B).send(res.body);
    expect(other.status).toBe(200);
    expect(other.body.tasks.created).toBe(2);
    expect(await count('SELECT 1 FROM tasks WHERE child_id = ? AND name = ?', [OTHER_CHILD, 'Cama'])).toBe(1);
    expect(await count('SELECT 1 FROM tasks WHERE child_id = ?', [CHILD])).toBe(2);
  });

  it('aislamiento por organización: un niño que no es de tu organización da 403', async () => {
    const exp = await request(app).get('/api/templates/export').set('x-test-org', ORG_B); // CHILD es de ORG_A
    expect(exp.status).toBe(403);
    const imp = await request(app).post('/api/templates/import').set('x-test-org', ORG_B).send(template);
    expect(imp.status).toBe(403);
    expect(await count('SELECT 1 FROM tasks')).toBe(0);
  });

  it('resumen semanal: filtra por child_id y rechaza fechas inválidas', async () => {
    await addTask('t1', 5);
    await addTask('t2', 5, OTHER_CHILD);
    await addLedger(5, { taskId: 't1' });
    await addLedger(5, { taskId: 't2', childId: OTHER_CHILD });
    const res = await request(app).get('/api/stats/weekly-summary');
    expect(res.status).toBe(200);
    expect(res.body.days).toHaveLength(7);
    expect(res.body.totals.coinsEarned).toBe(5);
    expect(res.body.totals.completed).toBe(1);
    expect((await request(app).get('/api/stats/weekly-summary?week=nope')).status).toBe(400);
  });
});
