/**
 * Seguridad de autorización/login:
 *  - parentWritesOnly: un JWT de niño recibe 403 en escrituras parent-only.
 *  - requireParentOrg: un JWT de padre sin `sid` (legacy) se rechaza.
 *  - loginThrottle: backoff por usuario / por IP.
 * Todo el I/O está mockeado.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';

process.env.JWT_SECRET = 'test-secret';

const getSession = vi.fn(async () => null);
const execute = vi.fn(async () => [[{ revoked_at: null }], []]);

vi.mock('../src/services/better-auth.js', () => ({ auth: { api: { getSession } } }));
vi.mock('../src/services/mysql.js', () => ({ pool: { execute } }));
vi.mock('better-auth/node', () => ({ fromNodeHeaders: (h: unknown) => h }));

const { parentWritesOnly } = await import('../src/middleware/parentWritesOnly.js');
const { requireParentOrg } = await import('../src/middleware/auth.js');
const throttle = await import('../src/services/loginThrottle.js');

const mkRes = () => {
  const res: any = { statusCode: 200, body: undefined };
  res.status = (c: number) => { res.statusCode = c; return res; };
  res.json = (b: unknown) => { res.body = b; return res; };
  return res as Response & { statusCode: number; body: any };
};
const mkReq = (o: Partial<Request>) => ({ headers: {}, originalUrl: '/x', ...o }) as unknown as Request;

beforeEach(() => {
  getSession.mockReset().mockResolvedValue(null);
  execute.mockReset().mockResolvedValue([[{ revoked_at: null }], []] as any);
  throttle.resetLoginThrottle();
});

describe('parentWritesOnly', () => {
  const guard = parentWritesOnly({
    allow: [{ method: 'PATCH', path: /^\/reorder\/?$/ }],
  });

  it('deja pasar GET de un niño', async () => {
    const next = vi.fn();
    await guard(mkReq({ method: 'GET', path: '/', userRole: 'child' }), mkRes(), next);
    expect(next).toHaveBeenCalled();
  });

  it('403 en PUT /api/tasks/:id con token de niño', async () => {
    const next = vi.fn();
    const res = mkRes();
    await guard(mkReq({ method: 'PUT', path: '/12', userRole: 'child', childId: 2, childSessionId: 's' }), res, next);
    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('permite la escritura allow-listed al niño (reorder)', async () => {
    const next = vi.fn();
    await guard(mkReq({ method: 'PATCH', path: '/reorder', userRole: 'child' }), mkRes(), next);
    expect(next).toHaveBeenCalled();
  });

  it('PATCH /:id sigue siendo parent-only', async () => {
    const next = vi.fn();
    const res = mkRes();
    await guard(mkReq({ method: 'PATCH', path: '/12', userRole: 'child' }), res, next);
    expect(res.statusCode).toBe(403);
  });

  it('padre con JWT y sid vigente puede escribir', async () => {
    const next = vi.fn();
    await guard(mkReq({
      method: 'DELETE', path: '/12', userRole: 'parent', organizationId: 'org1', childSessionId: 'sid1',
    }), mkRes(), next);
    expect(next).toHaveBeenCalled();
  });

  it('sin identidad de padre -> 401', async () => {
    const res = mkRes();
    await guard(mkReq({ method: 'POST', path: '/' }), res, vi.fn());
    expect(res.statusCode).toBe(401);
  });
});

describe('requireParentOrg', () => {
  it('rechaza JWT de padre legacy sin sid', async () => {
    const res = mkRes();
    const next = vi.fn();
    await requireParentOrg(mkReq({ userRole: 'parent', organizationId: 'org1' }), res, next);
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('rechaza JWT de padre con sid revocado', async () => {
    execute.mockResolvedValue([[{ revoked_at: '2026-01-01' }], []] as any);
    const res = mkRes();
    await requireParentOrg(mkReq({ userRole: 'parent', organizationId: 'org1', childSessionId: 's' }), res, vi.fn());
    expect(res.statusCode).toBe(401);
  });
});

describe('loginThrottle', () => {
  it('bloquea al usuario tras 5 fallos y crece exponencialmente', () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i++) throttle.recordLoginFailure(7, '1.1.1.1', t0);
    expect(throttle.getLoginLockSeconds(7, '1.1.1.1', t0)).toBe(0);
    throttle.recordLoginFailure(7, '1.1.1.1', t0);
    expect(throttle.getLoginLockSeconds(7, '9.9.9.9', t0)).toBe(30);
    throttle.recordLoginFailure(7, '1.1.1.1', t0);
    expect(throttle.getLoginLockSeconds(7, '9.9.9.9', t0)).toBe(60);
    expect(throttle.getLoginLockSeconds(7, '9.9.9.9', t0 + 61_000)).toBe(0);
  });

  it('el éxito limpia el contador del usuario', () => {
    for (let i = 0; i < 6; i++) throttle.recordLoginFailure(7, '1.1.1.1');
    throttle.recordLoginSuccess(7);
    expect(throttle.getLoginLockSeconds(7, '2.2.2.2')).toBe(0);
  });

  it('bloquea por IP aunque cambie el usuario', () => {
    const t0 = 5_000_000;
    for (let i = 0; i < 21; i++) throttle.recordLoginFailure(i, '3.3.3.3', t0);
    expect(throttle.getLoginLockSeconds(999, '3.3.3.3', t0)).toBeGreaterThan(0);
  });
});
