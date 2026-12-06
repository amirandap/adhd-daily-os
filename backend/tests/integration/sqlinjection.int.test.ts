/**
 * Integración REAL (MariaDB): inyección SQL contra `findRecordsByField` y las rutas
 * que reciben ids por URL. Lo que prueba que los mocks no pueden: que el motor real
 * trata el payload como un literal y que no se filtran filas de otro niño.
 *
 * Correr:  INTEGRATION_DB_URL='mysql://user:pass@127.0.0.1:3317/chichi_int_test' npm run test:integration
 * (desde backend/; base local terminada en `_test`). Sin la variable se saltan.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { addReward, addTask, buildApp, closePool, CHILD, hasDb, OTHER_CHILD, resetData } from './helpers.js';
import { findRecordsByField, TABLES } from '../../src/services/mysql.js';

const PAYLOADS = [
  "x' OR 1=1 -- ",
  "x' OR child_id=3 -- ",
  "x' OR '1'='1",
  "x' UNION SELECT id,child_id,name,description,skill_id,task_type_id,0,NULL,coins,emoji,NULL,NULL,NULL,0,NULL,NULL,NULL,NULL,NULL,NULL FROM tasks -- ",
  "x'; DROP TABLE tasks; -- ",
  "\\' OR 1=1 -- ",
  "0 OR 1=1",
  "secreto-otro-niño",
];

describe.skipIf(!hasDb)('inyección SQL contra MariaDB real', () => {
  let app: Express;
  beforeAll(async () => { app = await buildApp(); });
  afterAll(async () => { await closePool(); });
  beforeEach(async () => {
    await resetData();
    await addTask('mia', 5, CHILD);
    await addTask('secreto', 50, OTHER_CHILD);   // tarea de OTRO tenant
    await addReward('premio-secreto', 50, { childId: OTHER_CHILD });
  });

  it.each(PAYLOADS)('findRecordsByField(%j): ninguna fila, ni propia ni ajena', async payload => {
    expect(await findRecordsByField(TABLES.TASKS, 'id', payload, false, CHILD)).toEqual([]);
    expect(await findRecordsByField(TABLES.REWARDS, 'id', payload, false, CHILD)).toEqual([]);
  });

  it('un id legítimo de OTRO niño no se encuentra (aislamiento por child_id)', async () => {
    expect(await findRecordsByField(TABLES.TASKS, 'id', 'secreto', false, CHILD)).toEqual([]);
    expect(await findRecordsByField(TABLES.TASKS, 'id', 'secreto', false, OTHER_CHILD)).toHaveLength(1);
  });

  it('el payload es un LITERAL: una tarea cuyo id es exactamente el payload se encuentra por igualdad', async () => {
    const weird = "x' OR 1=1 -- ";
    await addTask(weird, 7, CHILD);
    const rows = await findRecordsByField<{ coins: number }>(TABLES.TASKS, 'id', weird, false, CHILD);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].fields.coins)).toBe(7);
  });

  it('nombre de campo malicioso: se rechaza antes de tocar la base', async () => {
    await expect(findRecordsByField(TABLES.TASKS, "id = 1 OR 1", 'x', false, CHILD)).rejects.toThrow(/Invalid field name/);
  });

  it('las tablas siguen ahí tras los payloads (nada de DROP)', async () => {
    for (const p of PAYLOADS) await findRecordsByField(TABLES.TASKS, 'id', p, false, CHILD);
    expect(await findRecordsByField(TABLES.TASKS, 'id', 'mia', false, CHILD)).toHaveLength(1);
  });

  it.each(PAYLOADS)('GET /api/tasks/:id con %j: sin filas ajenas ni filtración de errores SQL', async payload => {
    const res = await request(app).get(`/api/tasks/${encodeURIComponent(payload)}`);
    expect([400, 404]).toContain(res.status);
    const body = JSON.stringify(res.body).toLowerCase();
    for (const leak of ['secreto', 'sql', 'syntax', 'mariadb', 'mysql', 'er_', 'select ']) expect(body).not.toContain(leak);
  });

  it('GET /api/tasks/secreto (tarea de otro niño) → 404 sin datos', async () => {
    const res = await request(app).get('/api/tasks/secreto');
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toContain('50');
  });

  it.each(PAYLOADS)('POST /api/rewards/:id/redeem con id %j: rechazado, sin débitos', async payload => {
    const res = await request(app).post(`/api/rewards/${encodeURIComponent(payload)}/redeem`).send({});
    expect([400, 404]).toContain(res.status);
    expect(JSON.stringify(res.body).toLowerCase()).not.toMatch(/sql|syntax|mariadb|mysql/);
  });

  it('canjear el premio legítimo de OTRO niño → 404', async () => {
    const res = await request(app).post('/api/rewards/premio-secreto/redeem').send({});
    expect(res.status).toBe(404);
  });
});
