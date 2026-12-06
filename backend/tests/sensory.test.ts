import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

let stored: string | null;
let missingColumn = false;
const execute = vi.fn(async (sql: string, params: unknown[] = []): Promise<unknown> => {
  if (missingColumn) throw Object.assign(new Error('Unknown column'), { code: 'ER_BAD_FIELD_ERROR' });
  if (/^\s*SELECT/i.test(sql)) return [stored === null ? [] : [{ sensory_settings: stored }], []];
  if (/INSERT INTO task_settings/i.test(sql)) { stored = params[1] as string; return [{}, []]; }
  throw new Error(`SQL no soportado: ${sql}`);
});

vi.mock('../src/services/mysql.js', () => ({ pool: { execute } }));
vi.mock('../src/middleware/auth.js', () => ({
  requireParentOrg: (req: express.Request, res: express.Response, next: () => void) =>
    req.headers['x-parent'] === '1' ? next() : void res.status(401).json({ error: 'Unauthorized' }),
}));

const { default: router, parseSensory, DEFAULT_SENSORY } = await import('../src/routes/sensory.js');
const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.childId = 2; next(); });
app.use('/api/settings/sensory', router);

const valid = { level: 'calmo', sounds: false, confetti: false, celebrations: false, haptics: false, largeText: true };

beforeEach(() => { stored = null; missingColumn = false; execute.mockClear(); });

describe('/api/settings/sensory', () => {
  it('GET devuelve defaults sin fila', async () => {
    const res = await request(app).get('/api/settings/sensory');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(DEFAULT_SENSORY);
    expect(res.body.level).toBe('normal');
  });

  it('GET tolera la columna ausente (migración sin aplicar)', async () => {
    missingColumn = true;
    const res = await request(app).get('/api/settings/sensory');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(DEFAULT_SENSORY);
  });

  it('PUT exige padre', async () => {
    const res = await request(app).put('/api/settings/sensory').send(valid);
    expect(res.status).toBe(401);
    expect(stored).toBeNull();
  });

  it('PUT guarda por child_id y GET lo devuelve', async () => {
    const put = await request(app).put('/api/settings/sensory').set('x-parent', '1').send(valid);
    expect(put.status).toBe(200);
    expect(execute.mock.calls.at(-1)?.[1]?.[0]).toBe(2);
    const get = await request(app).get('/api/settings/sensory');
    expect(get.body).toEqual(valid);
  });

  it('PUT rechaza niveles y campos inválidos', async () => {
    for (const body of [{ ...valid, level: 'loco' }, { ...valid, sounds: 'si' }, { ...valid, extra: 1 }, { level: 'calmo' }]) {
      const res = await request(app).put('/api/settings/sensory').set('x-parent', '1').send(body);
      expect(res.status).toBe(400);
    }
    expect(stored).toBeNull();
  });

  it('PUT responde 503 si falta la migración', async () => {
    missingColumn = true;
    const res = await request(app).put('/api/settings/sensory').set('x-parent', '1').send(valid);
    expect(res.status).toBe(503);
  });
});

describe('parseSensory', () => {
  it('JSON corrupto o parcial cae a defaults por campo', () => {
    expect(parseSensory('{nope')).toEqual(DEFAULT_SENSORY);
    expect(parseSensory(null)).toEqual(DEFAULT_SENSORY);
    expect(parseSensory(JSON.stringify({ level: 'festivo', sounds: 'x', largeText: true })))
      .toEqual({ ...DEFAULT_SENSORY, level: 'festivo', largeText: true });
  });
});
