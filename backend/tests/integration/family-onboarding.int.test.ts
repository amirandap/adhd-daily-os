/**
 * Integración REAL (MariaDB): onboarding de familias. Prueba lo que los mocks no
 * pueden: transacción + seed idempotente en el motor real y, sobre todo, el
 * aislamiento por organización (el padre de la org A no puede tocar al niño de B).
 *
 * Correr:  INTEGRATION_DB_URL='mysql://root@127.0.0.1:3317/chichi_int_test' npm run test:integration
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import express, { type Express } from 'express';
import request from 'supertest';
import type { RowDataPacket } from 'mysql2';
import bcrypt from 'bcryptjs';
import { closePool, hasDb, pool, resetData } from './helpers.js';

const ORG_A = 'org-a';
const ORG_B = 'org-b';

async function buildOnboardingApp(): Promise<Express> {
  const app = express();
  app.use(express.json());
  // Sustituye a requireParentOrg (que ya tiene sus propios tests): fija la org de la "sesión".
  app.use((req, _res, next) => { req.organizationId = req.header('x-test-org') ?? ORG_A; next(); });
  app.use('/api/family', (await import('../../src/routes/family-onboarding.js')).default);
  return app;
}

const rows = async (sql: string, params: Array<string | number> = []) =>
  (await pool.execute<RowDataPacket[]>(sql, params))[0];

describe.skipIf(!hasDb)('onboarding de familia (MariaDB real)', () => {
  let app: Express;
  beforeAll(async () => {
    app = await buildOnboardingApp();
    // Tablas fuera del alcance del globalSetup de monedas (SQLite ya crea el esquema completo).
    if (process.env.DB_CLIENT === 'sqlite') return;
    await pool.query(`CREATE TABLE IF NOT EXISTS supermercado_stages (
      id int(11) NOT NULL AUTO_INCREMENT, organization_id varchar(36) DEFAULT NULL, name varchar(50) NOT NULL,
      display_name varchar(100) DEFAULT NULL, active tinyint(1) NOT NULL DEFAULT 1,
      PRIMARY KEY (id), UNIQUE KEY uq_org_name (organization_id, name))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS task_settings (
      child_id bigint(20) unsigned NOT NULL, enforce_task_deadline tinyint(1) NOT NULL DEFAULT 0,
      timeline_rescroll_seconds int(10) unsigned NOT NULL DEFAULT 60, PRIMARY KEY (child_id))`);
  });
  afterAll(async () => { await closePool(); });
  beforeEach(async () => {
    await resetData();
    await pool.query('DELETE FROM `categories`');
    await pool.query('DELETE FROM `child_sessions`');
    await pool.query('DELETE FROM `supermercado_stages`');
    await pool.query('DELETE FROM `organization`');
    await pool.query('DELETE FROM `task_settings`');
    await pool.query(`INSERT INTO organization (id, name, slug) VALUES (?, 'A', 'a'), (?, 'B', 'b')`, [ORG_A, ORG_B]);
  });

  it('crea el niño con plantilla, categorías y etapas; es idempotente en el seed', async () => {
    const res = await request(app).post('/api/family/children').send({ name: 'Luna', avatarEmoji: '🦁', template: 'rutina-manana' });
    expect(res.status).toBe(201);
    const childId = res.body.id as number;
    const [child] = await rows('SELECT organization_id, name, active FROM children WHERE id = ?', [childId]);
    expect(child).toMatchObject({ organization_id: ORG_A, name: 'Luna' });
    expect((await rows('SELECT id FROM tasks WHERE child_id = ?', [childId])).length).toBe(res.body.seeded.tasks);
    expect((await rows('SELECT id FROM rewards WHERE child_id = ?', [childId])).length).toBe(res.body.seeded.rewards);
    expect((await rows('SELECT id FROM supermercado_stages WHERE organization_id = ?', [ORG_A])).length).toBe(4);
    const cats = (await rows('SELECT id FROM categories')).length;

    // Segundo niño: no duplica categorías ni etapas.
    const res2 = await request(app).post('/api/family/children').send({ name: 'Sol', template: 'vacia' });
    expect(res2.status).toBe(201);
    expect((await rows('SELECT id FROM categories')).length).toBe(cats);
    expect((await rows('SELECT id FROM supermercado_stages WHERE organization_id = ?', [ORG_A])).length).toBe(4);
    expect((await rows('SELECT id FROM tasks WHERE child_id = ?', [res2.body.id])).length).toBe(0);
  });

  it('aplica el tope de niños por familia sin afectar a otra familia', async () => {
    const { MAX_CHILDREN_PER_ORG } = await import('../../src/services/familyOnboarding.js');
    for (let i = 0; i < MAX_CHILDREN_PER_ORG; i++) {
      expect((await request(app).post('/api/family/children').send({ name: `N${i}` })).status).toBe(201);
    }
    const over = await request(app).post('/api/family/children').send({ name: 'Extra' });
    expect(over.status).toBe(409);
    expect(over.body.code).toBe('CHILD_LIMIT_REACHED');
    const other = await request(app).post('/api/family/children').set('x-test-org', ORG_B).send({ name: 'De B' });
    expect(other.status).toBe(201);
  });

  it('rechaza el body inválido sin crear nada', async () => {
    const res = await request(app).post('/api/family/children').send({ name: '', template: 'x' });
    expect(res.status).toBe(400);
    expect((await rows('SELECT id FROM children WHERE id NOT IN (2, 3)')).length).toBe(0);
  });

  it('aislamiento: el padre de A no puede crear/rotar perfiles del niño de B', async () => {
    const b = await request(app).post('/api/family/children').set('x-test-org', ORG_B).send({ name: 'Hijo de B' });
    const bId = b.body.id as number;

    for (const role of ['child', 'parent']) {
      const res = await request(app).post(`/api/family/children/${bId}/profiles`).send({ role, pin: '1234' });
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('CHILD_NOT_FOUND');
    }
    expect((await rows('SELECT id FROM users WHERE organization_id = ? OR child_id = ?', [ORG_A, bId])).length).toBe(0);

    // También un id inexistente / basura.
    expect((await request(app).post('/api/family/children/99999/profiles').send({ role: 'child', pin: '1234' })).status).toBe(404);
    expect((await request(app).post('/api/family/children/abc/profiles').send({ role: 'child', pin: '1234' })).status).toBe(404);
  });

  it('PIN del niño y del padre: hash bcrypt, rotación revoca sesiones, conflicto 409', async () => {
    const c = await request(app).post('/api/family/children').send({ name: 'Luna' });
    const id = c.body.id as number;

    const kid = await request(app).post(`/api/family/children/${id}/profiles`).send({ role: 'child', pin: '1234' });
    expect(kid.status).toBe(201);
    const [kidRow] = await rows('SELECT pin_hash, child_id, organization_id, role FROM users WHERE id = ?', [kid.body.userId]);
    expect(kidRow).toMatchObject({ child_id: id, organization_id: ORG_A, role: 'child' });
    expect(kidRow.pin_hash).not.toBe('1234');
    expect(await bcrypt.compare('1234', kidRow.pin_hash)).toBe(true);

    // El padre no puede reutilizar el PIN del niño.
    const clash = await request(app).post(`/api/family/children/${id}/profiles`).send({ role: 'parent', pin: '1234' });
    expect(clash.status).toBe(409);
    expect(clash.body.code).toBe('PIN_CONFLICT');

    const parent = await request(app).post(`/api/family/children/${id}/profiles`).send({ role: 'parent', pin: '9876' });
    expect(parent.status).toBe(201);
    const [pRow] = await rows('SELECT child_id, role FROM users WHERE id = ?', [parent.body.userId]);
    expect(pRow).toMatchObject({ child_id: null, role: 'parent' });

    // Rotar el PIN del niño: misma fila, sesión previa revocada.
    await pool.execute(`INSERT INTO child_sessions (id, user_id, child_id, organization_id) VALUES ('s1', ?, ?, ?)`, [kid.body.userId, id, ORG_A]);
    const rot = await request(app).post(`/api/family/children/${id}/profiles`).send({ role: 'child', pin: '5555' });
    expect(rot.status).toBe(200);
    expect(rot.body.userId).toBe(kid.body.userId);
    expect(rot.body.revokedSessions).toBe(1);
    expect((await rows('SELECT id FROM users WHERE child_id = ?', [id])).length).toBe(1);

    expect((await request(app).post(`/api/family/children/${id}/profiles`).send({ role: 'child', pin: '12' })).status).toBe(400);
  });

  it('onboarding-status refleja el progreso y no mezcla familias', async () => {
    const empty = await request(app).get('/api/family/onboarding-status');
    expect(empty.body).toMatchObject({ hasChild: false, hasKidPin: false, hasParentPin: false, hasTasks: false, hasRewards: false, complete: false });

    const c = await request(app).post('/api/family/children').send({ name: 'Luna', template: 'rutina-manana' });
    let st = (await request(app).get('/api/family/onboarding-status')).body;
    expect(st).toMatchObject({ hasChild: true, hasKidPin: false, hasTasks: true, hasRewards: true, complete: false, childId: c.body.id });

    await request(app).post(`/api/family/children/${c.body.id}/profiles`).send({ role: 'child', pin: '1111' });
    await request(app).post(`/api/family/children/${c.body.id}/profiles`).send({ role: 'parent', pin: '2222' });
    st = (await request(app).get('/api/family/onboarding-status')).body;
    expect(st).toMatchObject({ hasKidPin: true, hasParentPin: true, complete: true });

    const other = (await request(app).get('/api/family/onboarding-status').set('x-test-org', ORG_B)).body;
    expect(other).toMatchObject({ hasChild: false, hasKidPin: false, hasParentPin: false, hasTasks: false, complete: false });
  });
});
