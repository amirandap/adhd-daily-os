import { describe, it, expect, vi, beforeEach } from 'vitest';
import bcrypt from 'bcryptjs';

process.env.JWT_SECRET = 'test-secret';
const execute = vi.fn();
vi.mock('../src/services/database.js', () => ({ pool: { execute } }));

const router = (await import('../src/routes/parent-verify.js')).default;
const throttle = await import('../src/services/loginThrottle.js');

const handler = (router as any).stack[0].route.stack[0].handle;
const mkRes = () => {
  const res: any = { statusCode: 200, body: undefined, headers: {} };
  res.status = (c: number) => { res.statusCode = c; return res; };
  res.json = (b: unknown) => { res.body = b; return res; };
  res.setHeader = (k: string, v: string) => { res.headers[k] = v; };
  return res;
};
const call = async (body: unknown, orgId: string | null = 'org1') => {
  const res = mkRes();
  await handler({ body, organizationId: orgId ?? undefined, headers: {}, ip: '1.1.1.1' }, res);
  return res;
};

let hash: string;
beforeEach(async () => {
  throttle.resetLoginThrottle();
  hash = hash ?? await bcrypt.hash('1234', 4);
  execute.mockReset().mockResolvedValue([[{ pin_hash: hash }], []]);
});

describe('POST /verify-parent', () => {
  it('acepta el PIN de un padre de la organización', async () => {
    const res = await call({ pin: '1234' });
    expect(res.body).toEqual({ ok: true });
    expect(execute.mock.calls[0][1]).toEqual(['org1']);
  });
  it('rechaza PIN incorrecto y el literal viejo 8080', async () => {
    expect((await call({ pin: '8080' })).statusCode).toBe(401);
    expect((await call({ pin: '0000' })).statusCode).toBe(401);
  });
  it('sin padres con PIN nunca autoriza (sin contraseña por defecto)', async () => {
    execute.mockResolvedValue([[], []]);
    expect((await call({ pin: '1234' })).statusCode).toBe(401);
  });
  it('400 con PIN mal formado y 401 sin organización', async () => {
    expect((await call({ pin: 'abcd' })).statusCode).toBe(400);
    expect((await call({ pin: '1234' }, null)).statusCode).toBe(401);
  });
  it('bloquea con 429 tras demasiados fallos', async () => {
    for (let i = 0; i < 6; i++) await call({ pin: '0000' });
    const res = await call({ pin: '1234' });
    expect(res.statusCode).toBe(429);
    expect(res.headers['Retry-After']).toBeDefined();
  });
});
