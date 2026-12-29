/**
 * Token de embed INTERACTIVO (alcance `interactive`): Chichi toca el timeline en el iframe de HA.
 *  - Solo la lista blanca exacta de método+ruta; todo lo demás (incluidas rutas de padre) sigue en 403.
 *  - child_id forzado (body/query/header del cliente se ignoran).
 *  - El token de lectura no gana nada y cada token solo vale en su lista.
 *  - Rate limit propio de escrituras, auditoría sin token y sin CORS abierto.
 * El I/O está mockeado; la app de prueba usa la misma cadena de middlewares que server.ts.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'crypto';
import express, { Router } from 'express';
import request from 'supertest';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';

process.env.JWT_SECRET = 'test-secret';

vi.mock('../src/services/better-auth.js', () => ({ auth: { api: { getSession: vi.fn(async () => null) } } }));
vi.mock('../src/services/mysql.js', () => ({ pool: { execute: vi.fn(async () => [[{ revoked_at: null }], []]) } }));
vi.mock('better-auth/node', () => ({ fromNodeHeaders: (h: unknown) => h }));

const newToken = () => `cre_${crypto.randomBytes(32).toString('base64url')}`;
const READ_TOKEN = newToken();
const INTERACTIVE_TOKEN = newToken();
const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

/** Escrituras que la niña hace sola (y SOLO esas) con el token interactivo. */
const ALLOWED_WRITES: Array<[string, string]> = [
  ['POST', '/api/progress/complete'],
  ['POST', '/api/rewards/r-1/redeem'],
  ['POST', '/api/rewards/redemptions/42/undo'],
];

const FORBIDDEN_WRITES: Array<[string, string]> = [
  ['POST', '/api/progress/uncomplete'],
  ['POST', '/api/progress'],
  ['POST', '/api/tasks'],
  ['PUT', '/api/tasks/12'],
  ['PATCH', '/api/tasks/reorder'],
  ['PATCH', '/api/tasks/12'],
  ['DELETE', '/api/tasks/12'],
  ['POST', '/api/rewards'],
  ['PUT', '/api/rewards/r-1'],
  ['DELETE', '/api/rewards/r-1'],
  ['POST', '/api/rewards/redemptions/42/unclaim'],
  ['PUT', '/api/rewards/r-1/prerequisites'],
  ['POST', '/api/rewards/r-1/redeem/extra'],
  ['POST', '/api/rewards/redemptions/abc/undo'],
  ['POST', '/api/categories'],
  ['PATCH', '/api/categories/c1'],
  ['DELETE', '/api/categories/c1'],
  ['PUT', '/api/routine'],
  ['POST', '/api/routine/blocks/b1/advance'],
  ['PUT', '/api/settings/task-deadline'],
  ['POST', '/api/settings/pricing'],
  ['PATCH', '/api/settings/sensory'],
  ['POST', '/api/roulette/spin'],
  ['POST', '/api/roulette/complete'],
  ['POST', '/api/punishments'],
  ['POST', '/api/punishments/p1/apply'],
  ['POST', '/api/supermercado/invoices'],
  ['POST', '/api/templates'],
  ['POST', '/api/profiles/switch/child/2'],
  ['POST', '/api/child-auth/manage/children'],
  ['POST', '/api/child-auth/verify-parent'],
  ['POST', '/api/calendar'],
  ['POST', '/api/embed/status'],
];

const buildApp = async () => {
  vi.resetModules();
  const { embedAuth } = await import('../src/middleware/embedAuth.js');
  const { extractChildId, requireChild, requireOrganization, requireParentOrg } = await import('../src/middleware/auth.js');
  const { parentWritesOnly } = await import('../src/middleware/parentWritesOnly.js');
  const { default: embedRouter } = await import('../src/routes/embed.js');

  const echo = (req: express.Request, res: express.Response) =>
    res.json({ childId: req.childId, scope: req.embedScope, orgId: req.organizationId ?? null });
  const stub = () => {
    const r = Router();
    r.all('/{*splat}', echo);
    return r;
  };

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.use(embedAuth);
  app.use(extractChildId);
  app.use('/api/embed', embedRouter);
  app.use('/api/tasks', requireChild, parentWritesOnly({ allow: [{ method: 'PATCH', path: /^\/reorder\/?$/ }] }), stub());
  app.use('/api/rewards', requireChild, parentWritesOnly({
    allow: [
      { method: 'POST', path: /^\/[^/]+\/redeem\/?$/ },
      { method: 'POST', path: /^\/redemptions\/[^/]+\/undo\/?$/ },
    ],
  }), stub());
  app.use('/api/routine', requireChild, stub());
  app.use('/api/progress', requireChild, stub());
  app.use('/api/stats', requireChild, stub());
  app.use('/api/categories', parentWritesOnly(), stub());
  app.use('/api/settings', requireChild, stub());
  app.use('/api/roulette', requireChild, stub());
  app.use('/api/punishments', requireChild, parentWritesOnly(), stub());
  app.use('/api/calendar', requireChild, parentWritesOnly(), stub());
  app.use('/api/supermercado', requireOrganization, stub());
  app.use('/api/templates', requireChild, requireParentOrg, stub());
  app.use('/api/profiles', requireOrganization, stub());
  app.use('/api/child-auth/manage', requireParentOrg, stub());
  app.use('/api/child-auth/verify-parent', requireChild, requireOrganization, stub());
  return app;
};

let warn: ReturnType<typeof vi.spyOn>;
let info: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  info = vi.spyOn(console, 'log').mockImplementation(() => {});
  process.env.EMBED_TOKEN_SHA256 = sha256(READ_TOKEN);
  process.env.EMBED_INTERACTIVE_TOKEN_SHA256 = sha256(INTERACTIVE_TOKEN);
  delete process.env.EMBED_CHILD_ID;
});

afterEach(() => {
  delete process.env.EMBED_TOKEN_SHA256;
  delete process.env.EMBED_INTERACTIVE_TOKEN_SHA256;
  vi.restoreAllMocks();
});

const send = (app: express.Express, method: string, path: string, token: string) =>
  (request(app) as any)[method.toLowerCase()](path).set('X-Embed-Token', token).send({});

describe('resolveEmbedScope', () => {
  it('cada token solo vale en su lista', async () => {
    const { resolveEmbedScope } = await import('../src/services/embedToken.js');
    expect(resolveEmbedScope(READ_TOKEN)).toBe('read');
    expect(resolveEmbedScope(INTERACTIVE_TOKEN)).toBe('interactive');
    expect(resolveEmbedScope(newToken())).toBeNull();
    expect(resolveEmbedScope(undefined)).toBeNull();
    expect(resolveEmbedScope('corto')).toBeNull();
  });

  it('el hash en ambas listas se trata como lectura (mínimo privilegio)', async () => {
    process.env.EMBED_TOKEN_SHA256 = sha256(INTERACTIVE_TOKEN);
    const { resolveEmbedScope } = await import('../src/services/embedToken.js');
    expect(resolveEmbedScope(INTERACTIVE_TOKEN)).toBe('read');
  });

  it('solo EMBED_INTERACTIVE_TOKEN_SHA256 también habilita el embed; sin ninguno, no', async () => {
    delete process.env.EMBED_TOKEN_SHA256;
    const { isEmbedEnabled, resolveEmbedScope } = await import('../src/services/embedToken.js');
    expect(isEmbedEnabled()).toBe(true);
    expect(resolveEmbedScope(READ_TOKEN)).toBeNull();
    delete process.env.EMBED_INTERACTIVE_TOKEN_SHA256;
    expect(isEmbedEnabled()).toBe(false);
    expect(resolveEmbedScope(INTERACTIVE_TOKEN)).toBeNull();
  });

  it('rotación: acepta hash viejo y nuevo; quitar el viejo lo revoca', async () => {
    const next = newToken();
    process.env.EMBED_INTERACTIVE_TOKEN_SHA256 = `${sha256(INTERACTIVE_TOKEN)}, ${sha256(next)}`;
    const { resolveEmbedScope } = await import('../src/services/embedToken.js');
    expect(resolveEmbedScope(INTERACTIVE_TOKEN)).toBe('interactive');
    expect(resolveEmbedScope(next)).toBe('interactive');
    process.env.EMBED_INTERACTIVE_TOKEN_SHA256 = sha256(next);
    expect(resolveEmbedScope(INTERACTIVE_TOKEN)).toBeNull();
  });
});

describe('lista blanca del alcance interactive', () => {
  it('contiene exactamente 3 escrituras, todas POST', async () => {
    const { EMBED_INTERACTIVE_WRITE_ALLOWLIST } = await import('../src/services/embedToken.js');
    expect(EMBED_INTERACTIVE_WRITE_ALLOWLIST.map(rule => rule.label)).toEqual([
      'POST /api/progress/complete',
      'POST /api/rewards/:id/redeem',
      'POST /api/rewards/redemptions/:id/undo',
    ]);
  });

  it.each(ALLOWED_WRITES)('permite %s %s como child_id = 2', async (method, path) => {
    const app = await buildApp();
    const res = await send(app, method, path, INTERACTIVE_TOKEN);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ childId: 2, scope: 'interactive', orgId: null });
  });

  it.each(FORBIDDEN_WRITES)('rechaza con 403 %s %s (token interactivo válido)', async (method, path) => {
    const app = await buildApp();
    const res = await send(app, method, path, INTERACTIVE_TOKEN);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('embed_not_allowed');
  });

  it('la lectura incluye el timeline y las categorías, y nada de administración', async () => {
    const app = await buildApp();
    for (const path of ['/api/tasks', '/api/rewards', '/api/progress', '/api/stats', '/api/routine', '/api/categories?type=time_slot&applicable_to=rewards', '/api/categories/type/time_slot', '/api/embed/status']) {
      const res = await request(app).get(path).set('X-Embed-Token', INTERACTIVE_TOKEN);
      expect(res.status).toBe(200);
    }
    for (const path of ['/api/tasks/12', '/api/settings/pricing', '/api/supermercado', '/api/templates', '/api/categories/c1', '/api/profiles', '/api/child-auth/manage/sessions']) {
      const res = await request(app).get(path).set('X-Embed-Token', INTERACTIVE_TOKEN);
      expect(res.status).toBe(403);
    }
  });

  it('el token interactivo nunca satisface requireOrganization ni requireParentOrg', async () => {
    const { requireOrganization, requireParentOrg } = await import('../src/middleware/auth.js');
    for (const guard of [requireOrganization, requireParentOrg]) {
      const res: any = { statusCode: 200 };
      res.status = (c: number) => { res.statusCode = c; return res; };
      res.json = () => res;
      const next = vi.fn();
      await guard({ embed: true, embedScope: 'interactive', headers: {}, childId: 2 } as any, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(403);
    }
  });
});

describe('el token de lectura sigue siendo de solo lectura', () => {
  it.each([...ALLOWED_WRITES, ...FORBIDDEN_WRITES])('403 embed_read_only en %s %s', async (method, path) => {
    const app = await buildApp();
    const res = await send(app, method, path, READ_TOKEN);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('embed_read_only');
  });

  it('no puede leer las categorías (eso es del alcance interactivo)', async () => {
    const app = await buildApp();
    const res = await request(app).get('/api/categories').set('X-Embed-Token', READ_TOKEN);
    expect(res.status).toBe(403);
  });

  it('/api/embed/status reporta el alcance de cada token', async () => {
    const app = await buildApp();
    const read = await request(app).get('/api/embed/status').set('X-Embed-Token', READ_TOKEN);
    expect(read.body).toMatchObject({ ok: true, scope: 'read', childId: 2 });
    const interactive = await request(app).get('/api/embed/status').set('X-Embed-Token', INTERACTIVE_TOKEN);
    expect(interactive.body).toMatchObject({ ok: true, scope: 'interactive', childId: 2 });
  });
});

describe('child_id forzado', () => {
  it('ignora child_id/childId del cliente en body, query y headers', async () => {
    const app = await buildApp();
    const res = await request(app)
      .post('/api/progress/complete?childId=99&child_id=99')
      .set('X-Embed-Token', INTERACTIVE_TOKEN)
      .set('X-Child-Id', '99')
      .send({ taskId: 't1', taskName: 'x', childId: 99, child_id: 99 });
    expect(res.body.childId).toBe(2);
  });

  it('EMBED_CHILD_ID cambia la niña del token, no el cliente', async () => {
    process.env.EMBED_CHILD_ID = '7';
    const app = await buildApp();
    const res = await send(app, 'POST', '/api/rewards/r-1/redeem', INTERACTIVE_TOKEN);
    expect(res.body.childId).toBe(7);
  });

  it('descarta un Bearer enviado junto al token (no se mezcla con un login)', async () => {
    const jwt = (await import('jsonwebtoken')).default;
    const bearer = jwt.sign({ childId: 99, role: 'parent', organizationId: 'org-x' }, 'test-secret');
    const app = await buildApp();
    const res = await request(app)
      .post('/api/progress/complete')
      .set('X-Embed-Token', INTERACTIVE_TOKEN)
      .set('Authorization', `Bearer ${bearer}`)
      .send({});
    expect(res.body).toEqual({ childId: 2, scope: 'interactive', orgId: null });
  });
});

describe('rate limit de escrituras', () => {
  it('tras 60 escrituras desde la misma IP responde 429; las lecturas siguen', async () => {
    const app = await buildApp();
    for (let i = 0; i < 60; i++) {
      const res = await send(app, 'POST', '/api/progress/complete', INTERACTIVE_TOKEN);
      expect(res.status).toBe(200);
    }
    const blocked = await send(app, 'POST', '/api/progress/complete', INTERACTIVE_TOKEN);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe('too_many_embed_writes');
    const read = await request(app).get('/api/tasks').set('X-Embed-Token', INTERACTIVE_TOKEN);
    expect(read.status).toBe(200);
  });

  it('las lecturas no consumen cupo de escrituras', async () => {
    const app = await buildApp();
    for (let i = 0; i < 80; i++) await request(app).get('/api/stats').set('X-Embed-Token', INTERACTIVE_TOKEN);
    const res = await send(app, 'POST', '/api/progress/complete', INTERACTIVE_TOKEN);
    expect(res.status).toBe(200);
  });

  it('un token inválido sigue frenado por el límite de intentos fallidos (429 tras 20)', async () => {
    const app = await buildApp();
    for (let i = 0; i < 20; i++) {
      expect((await send(app, 'POST', '/api/progress/complete', newToken())).status).toBe(401);
    }
    expect((await send(app, 'POST', '/api/progress/complete', newToken())).status).toBe(429);
  });
});

describe('auditoría y logs', () => {
  it('registra cada escritura (ruta, hora y resultado) sin el token', async () => {
    const app = await buildApp();
    await send(app, 'POST', '/api/progress/complete', INTERACTIVE_TOKEN);
    await send(app, 'POST', '/api/rewards/r-1/redeem', INTERACTIVE_TOKEN);
    const lines = info.mock.calls.map(call => String(call[0])).filter(line => line.includes('[embed-audit]'));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/scope=interactive POST \/api\/progress\/complete path=\/api\/progress\/complete status=200 child=2 .* at=\d{4}-\d\d-\d\dT/);
    expect(lines[1]).toContain('POST /api/rewards/:id/redeem path=/api/rewards/r-1/redeem status=200');
    const everything = JSON.stringify([info.mock.calls, warn.mock.calls]);
    expect(everything).not.toContain(INTERACTIVE_TOKEN);
    expect(everything).not.toContain(READ_TOKEN);
  });

  it('no audita lecturas y deja warn (sin token) de las escrituras rechazadas', async () => {
    const app = await buildApp();
    await request(app).get('/api/tasks').set('X-Embed-Token', INTERACTIVE_TOKEN);
    await send(app, 'POST', '/api/tasks', INTERACTIVE_TOKEN);
    expect(info.mock.calls.some(call => String(call[0]).includes('[embed-audit]'))).toBe(false);
    const warned = JSON.stringify(warn.mock.calls);
    expect(warned).toContain('POST /api/tasks');
    expect(warned).not.toContain(INTERACTIVE_TOKEN);
  });
});

describe('sin CORS abierto ni cookies', () => {
  const source = readFileSync(fileURLToPath(new URL('../src/server.ts', import.meta.url)), 'utf8');

  it('X-Embed-Token no se añade a los headers CORS permitidos (mismo origen)', () => {
    expect(source).not.toMatch(/allowedHeaders:[^\]]*Embed/i);
    expect(source).not.toMatch(/origin:\s*(true|'\*')/);
  });

  it('las respuestas del embed no fijan cookies', async () => {
    const app = await buildApp();
    const res = await send(app, 'POST', '/api/progress/complete', INTERACTIVE_TOKEN);
    expect(res.headers['set-cookie']).toBeUndefined();
  });
});
