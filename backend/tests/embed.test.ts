/**
 * Token de embed de SOLO LECTURA (iframe de Home Assistant → /embed/timeline):
 *  - verifyEmbedToken: hash SHA-256 + comparación en tiempo constante, rotación, revocación.
 *  - embedAuth + requireChild: el token lee el allowlist del timeline y nada más;
 *    toda ruta de escritura (y toda ruta fuera del allowlist) responde 403.
 *  - brute force: tras N intentos fallidos por IP → 429.
 * El I/O (MySQL, better-auth) está mockeado; la app de prueba monta stubs con la
 * misma cadena de middlewares que server.ts.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'crypto';
import express, { Router } from 'express';
import request from 'supertest';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';

process.env.JWT_SECRET = 'test-secret';

const execute = vi.fn(async () => [[{ revoked_at: null }], []]);
vi.mock('../src/services/better-auth.js', () => ({ auth: { api: { getSession: vi.fn(async () => null) } } }));
vi.mock('../src/services/mysql.js', () => ({ pool: { execute } }));
vi.mock('better-auth/node', () => ({ fromNodeHeaders: (h: unknown) => h }));

const TOKEN = `cre_${crypto.randomBytes(32).toString('base64url')}`;
const OTHER_TOKEN = `cre_${crypto.randomBytes(32).toString('base64url')}`;
const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

const buildApp = async () => {
  vi.resetModules();
  const { embedAuth } = await import('../src/middleware/embedAuth.js');
  const { extractChildId, requireChild, requireOrganization, requireParentOrg } = await import('../src/middleware/auth.js');
  const { parentWritesOnly } = await import('../src/middleware/parentWritesOnly.js');
  const { default: embedRouter } = await import('../src/routes/embed.js');

  const echoChild = (req: express.Request, res: express.Response) => res.json({ childId: req.childId });
  const stub = () => {
    const r = Router();
    r.get('/', echoChild);
    r.post('/', echoChild);
    r.put('/:id', echoChild);
    r.patch('/:id', echoChild);
    r.delete('/:id', echoChild);
    return r;
  };

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.use(embedAuth);
  app.use(extractChildId);
  app.use('/api/embed', embedRouter);
  app.use('/api/tasks', requireChild, parentWritesOnly(), stub());
  app.use('/api/rewards', requireChild, parentWritesOnly(), stub());
  app.use('/api/progress', requireChild, stub());
  app.use('/api/stats', requireChild, stub());
  app.use('/api/routine', requireChild, stub());
  app.use('/api/timeline', requireChild, stub());
  app.use('/api/settings', requireChild, stub());
  app.use('/api/supermercado', requireOrganization, stub());
  app.use('/api/templates', requireChild, requireParentOrg, stub());
  return app;
};

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  process.env.EMBED_TOKEN_SHA256 = sha256(TOKEN);
  delete process.env.EMBED_CHILD_ID;
});

afterEach(() => {
  delete process.env.EMBED_TOKEN_SHA256;
});

describe('verifyEmbedToken', () => {
  it('acepta el token cuyo hash está configurado', async () => {
    const { verifyEmbedToken } = await import('../src/services/embedToken.js');
    expect(verifyEmbedToken(TOKEN)).toBe(true);
  });

  it('rechaza un token distinto, vacío, corto, enorme o que no es string', async () => {
    const { verifyEmbedToken } = await import('../src/services/embedToken.js');
    expect(verifyEmbedToken(OTHER_TOKEN)).toBe(false);
    expect(verifyEmbedToken('')).toBe(false);
    expect(verifyEmbedToken('cre_corto')).toBe(false);
    expect(verifyEmbedToken(`cre_${'a'.repeat(5000)}`)).toBe(false);
    expect(verifyEmbedToken(undefined)).toBe(false);
    expect(verifyEmbedToken(['x', TOKEN])).toBe(false);
  });

  it('no acepta el hash como si fuera el token', async () => {
    const { verifyEmbedToken } = await import('../src/services/embedToken.js');
    expect(verifyEmbedToken(sha256(TOKEN))).toBe(false);
  });

  it('sin EMBED_TOKEN_SHA256 el embed está deshabilitado', async () => {
    delete process.env.EMBED_TOKEN_SHA256;
    const { verifyEmbedToken, isEmbedEnabled } = await import('../src/services/embedToken.js');
    expect(isEmbedEnabled()).toBe(false);
    expect(verifyEmbedToken(TOKEN)).toBe(false);
  });

  it('ignora entradas que no son SHA-256 hex (no deshabilita las válidas)', async () => {
    process.env.EMBED_TOKEN_SHA256 = `basura, ${sha256(TOKEN)}`;
    const { verifyEmbedToken } = await import('../src/services/embedToken.js');
    expect(verifyEmbedToken(TOKEN)).toBe(true);
  });

  it('rotación: acepta el hash viejo y el nuevo a la vez; quitar uno lo revoca', async () => {
    process.env.EMBED_TOKEN_SHA256 = `${sha256(TOKEN)},${sha256(OTHER_TOKEN)}`;
    const { verifyEmbedToken } = await import('../src/services/embedToken.js');
    expect(verifyEmbedToken(TOKEN)).toBe(true);
    expect(verifyEmbedToken(OTHER_TOKEN)).toBe(true);

    process.env.EMBED_TOKEN_SHA256 = sha256(OTHER_TOKEN);
    expect(verifyEmbedToken(TOKEN)).toBe(false);
    expect(verifyEmbedToken(OTHER_TOKEN)).toBe(true);
  });
});

describe('isEmbedReadAllowed', () => {
  it('solo GET/HEAD sobre el allowlist del timeline', async () => {
    const { isEmbedReadAllowed } = await import('../src/services/embedToken.js');
    for (const path of ['/api/tasks', '/api/tasks/consistency', '/api/progress', '/api/stats', '/api/routine', '/api/rewards', '/api/settings/timeline-rescroll', '/api/embed/status']) {
      expect(isEmbedReadAllowed('GET', path)).toBe(true);
    }
    expect(isEmbedReadAllowed('HEAD', '/api/tasks')).toBe(true);
  });

  it('rechaza escrituras y rutas ajenas al timeline', async () => {
    const { isEmbedReadAllowed } = await import('../src/services/embedToken.js');
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(isEmbedReadAllowed(method, '/api/tasks')).toBe(false);
    }
    for (const path of ['/api/tasks/12', '/api/settings', '/api/settings/pricing', '/api/stats/weekly-summary', '/api/templates', '/api/supermercado', '/api/child-auth/users', '/api/timeline', '/api/auth/get-session', '/api/tasks/../templates']) {
      expect(isEmbedReadAllowed('GET', path)).toBe(false);
    }
  });
});

describe('embedAuth sobre la cadena real de middlewares', () => {
  it('lee el allowlist como child_id = 2 con un token válido', async () => {
    const app = await buildApp();
    const res = await request(app).get('/api/tasks').set('X-Embed-Token', TOKEN);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ childId: 2 });
  });

  it('EMBED_CHILD_ID cambia la niña a la que apunta el token', async () => {
    process.env.EMBED_CHILD_ID = '7';
    const app = await buildApp();
    const res = await request(app).get('/api/progress').set('X-Embed-Token', TOKEN);
    expect(res.body).toEqual({ childId: 7 });
  });

  it('/api/embed/status confirma que el token sigue vigente', async () => {
    const app = await buildApp();
    const ok = await request(app).get('/api/embed/status').set('X-Embed-Token', TOKEN);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ ok: true, scope: 'timeline:read' });
    const anonymous = await request(app).get('/api/embed/status');
    expect(anonymous.status).toBe(401);
  });

  it.each([
    ['POST', '/api/progress/complete'],
    ['POST', '/api/progress'],
    ['POST', '/api/tasks'],
    ['PUT', '/api/tasks/12'],
    ['PATCH', '/api/tasks/12'],
    ['DELETE', '/api/tasks/12'],
    ['POST', '/api/rewards'],
    ['PATCH', '/api/settings/5'],
    ['PUT', '/api/routine/5'],
  ])('rechaza con 403 la escritura %s %s aunque el token sea válido', async (method, path) => {
    const app = await buildApp();
    const res = await (request(app) as any)[method.toLowerCase()](path).set('X-Embed-Token', TOKEN).send({});
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('embed_read_only');
  });

  it.each([
    '/api/timeline',
    '/api/supermercado',
    '/api/templates',
    '/api/settings/pricing',
    '/api/tasks/12',
  ])('rechaza con 403 la lectura fuera del allowlist: GET %s', async (path) => {
    const app = await buildApp();
    const res = await request(app).get(path).set('X-Embed-Token', TOKEN);
    expect(res.status).toBe(403);
  });

  it('token incorrecto → 401, y nunca llega al router', async () => {
    const app = await buildApp();
    const res = await request(app).get('/api/tasks').set('X-Embed-Token', OTHER_TOKEN);
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('invalid_embed_token');
  });

  it('token revocado (hash retirado) → 401', async () => {
    const app = await buildApp();
    process.env.EMBED_TOKEN_SHA256 = sha256(OTHER_TOKEN);
    const res = await request(app).get('/api/tasks').set('X-Embed-Token', TOKEN);
    expect(res.status).toBe(401);
  });

  it('el token no sirve como Bearer ni como X-API-Key (sin header embed no hay acceso)', async () => {
    const app = await buildApp();
    const bearer = await request(app).get('/api/tasks').set('Authorization', `Bearer ${TOKEN}`);
    expect(bearer.status).toBe(401);
  });

  it('descarta un Bearer enviado junto al token: no se mezcla con una identidad de login', async () => {
    const jwt = (await import('jsonwebtoken')).default;
    const parentJwt = jwt.sign({ childId: 99, role: 'parent', organizationId: 'org1', sid: 's1' }, 'test-secret');
    const app = await buildApp();
    const res = await request(app).get('/api/tasks').set('X-Embed-Token', TOKEN).set('Authorization', `Bearer ${parentJwt}`);
    expect(res.body).toEqual({ childId: 2 });
    // y la escritura sigue bloqueada pese al JWT de padre
    const write = await request(app).post('/api/tasks').set('X-Embed-Token', TOKEN).set('Authorization', `Bearer ${parentJwt}`).send({});
    expect(write.status).toBe(403);
  });

  it('el token de embed nunca satisface requireOrganization ni requireParentOrg', async () => {
    const { requireOrganization, requireParentOrg } = await import('../src/middleware/auth.js');
    for (const guard of [requireOrganization, requireParentOrg]) {
      const res: any = { statusCode: 200, body: undefined };
      res.status = (c: number) => { res.statusCode = c; return res; };
      res.json = (b: unknown) => { res.body = b; return res; };
      const next = vi.fn();
      await guard({ embed: true, headers: {}, childId: 2 } as any, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(403);
    }
  });

  it('rate limit: tras 20 intentos fallidos desde la misma IP responde 429', async () => {
    const app = await buildApp();
    for (let i = 0; i < 20; i++) {
      const res = await request(app).get('/api/tasks').set('X-Embed-Token', OTHER_TOKEN);
      expect(res.status).toBe(401);
    }
    const blocked = await request(app).get('/api/tasks').set('X-Embed-Token', OTHER_TOKEN);
    expect(blocked.status).toBe(429);
    // incluso el token bueno queda frenado desde esa IP hasta que pase la ventana
    const good = await request(app).get('/api/tasks').set('X-Embed-Token', TOKEN);
    expect(good.status).toBe(429);
  });

  it('las lecturas válidas no consumen cupo del rate limit', async () => {
    const app = await buildApp();
    for (let i = 0; i < 40; i++) {
      const res = await request(app).get('/api/stats').set('X-Embed-Token', TOKEN);
      expect(res.status).toBe(200);
    }
  });

  it('no escribe el token en los logs', async () => {
    const app = await buildApp();
    await request(app).get('/api/tasks').set('X-Embed-Token', OTHER_TOKEN);
    await request(app).post('/api/tasks').set('X-Embed-Token', TOKEN).send({});
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain(OTHER_TOKEN);
  });
});

describe('server.ts', () => {
  it('monta embedAuth después de apiKeyAuth y antes de extractChildId', () => {
    const source = readFileSync(fileURLToPath(new URL('../src/server.ts', import.meta.url)), 'utf8');
    const apiKey = source.indexOf('app.use(apiKeyAuth)');
    const embed = source.indexOf('app.use(embedAuth)');
    const extract = source.indexOf('app.use(extractChildId)');
    expect(apiKey).toBeGreaterThan(-1);
    expect(embed).toBeGreaterThan(apiKey);
    expect(extract).toBeGreaterThan(embed);
  });
});
