/**
 * Tests de `src/middleware/auth.ts` — la frontera de seguridad multi-tenant.
 *
 * Dos cosas se prueban acá, y las dos son barreras de contención:
 *
 *  1. `resolveChildIdFromSession`: la regla de "un solo hijo activo o nada".
 *     Si esto devolviera "el primero" ante ambigüedad, un padre con dos hijos
 *     vería (y modificaría) los datos del hijo equivocado.
 *
 *  2. `requireChild` + `validateChildSession`: el JWT del login por PIN NO
 *     expira nunca. Lo único que puede matar un token filtrado es que su
 *     `sid` deje de validar contra `child_sessions`. Por eso importa que
 *     falle CERRADO ante un error de DB: un 401 molesta, un `next()` abre
 *     la cuenta.
 *
 * Todo el I/O está mockeado — no se toca ninguna base real.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response, NextFunction } from 'express';

// ── Estado simulado de la base ────────────────────────────────────────────

interface FakeDb {
  members: Array<{ userId: string; organizationId: string }>;
  children: Array<{ id: number; organization_id: string; active: boolean }>;
  childSessions: Map<string, { revoked_at: string | null }>;
  /** Fuerza que TODA query falle, para probar el fail-closed. */
  throwOnQuery: boolean;
}

const db: FakeDb = {
  members: [],
  children: [],
  childSessions: new Map(),
  throwOnQuery: false,
};

const getSession = vi.fn();

const execute = vi.fn(async (sql: string, params: unknown[] = []) => {
  if (db.throwOnQuery) throw new Error('ECONNREFUSED: la DB se cayó');

  if (/FROM member WHERE userId/i.test(sql)) {
    const rows = db.members
      .filter(m => m.userId === params[0])
      .map(m => ({ organizationId: m.organizationId }));
    return [rows, []];
  }

  if (/FROM children WHERE organization_id/i.test(sql)) {
    // El filtro `active = TRUE` es parte de la garantía: si alguien lo saca
    // del SQL, este fake deja de filtrar y los tests de abajo fallan.
    const filtersActive = /active\s*=\s*TRUE/i.test(sql);
    const rows = db.children
      .filter(c => c.organization_id === params[0])
      .filter(c => (filtersActive ? c.active : true))
      .map(c => ({ id: c.id }));
    return [rows, []];
  }

  if (/SELECT revoked_at FROM child_sessions WHERE id/i.test(sql)) {
    const row = db.childSessions.get(String(params[0]));
    return [row ? [row] : [], []];
  }

  if (/UPDATE child_sessions SET last_seen_at/i.test(sql)) {
    return [{ affectedRows: 1 }, []];
  }

  return [[], []];
});

vi.mock('../src/services/better-auth.js', () => ({
  auth: { api: { getSession: (...args: unknown[]) => getSession(...args) } },
}));

vi.mock('../src/services/mysql.js', () => ({
  pool: { execute: (...args: [string, unknown[]?]) => execute(...args) },
}));

vi.mock('better-auth/node', () => ({
  fromNodeHeaders: (headers: unknown) => headers,
}));

const { resolveChildIdFromSession, requireChild } = await import('../src/middleware/auth.js');

// ── Helpers ───────────────────────────────────────────────────────────────

const makeReq = (over: Partial<Request> = {}) =>
  ({
    headers: {},
    method: 'GET',
    originalUrl: '/api/tasks',
    ...over,
  }) as Request;

function makeRes() {
  const res = {
    statusCode: undefined as number | undefined,
    body: undefined as unknown,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      res.body = payload;
      return res;
    },
  };
  return res as unknown as Response & { statusCode?: number; body?: unknown };
}

const sessionFor = (userId: string, activeOrganizationId: string | null = null) => ({
  user: { id: userId },
  session: { activeOrganizationId },
});

beforeEach(() => {
  db.members = [];
  db.children = [];
  db.childSessions = new Map();
  db.throwOnQuery = false;
  getSession.mockReset();
  execute.mockClear();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

// ── resolveChildIdFromSession ─────────────────────────────────────────────

describe('resolveChildIdFromSession — aislamiento multi-tenant', () => {
  it('devuelve el hijo cuando la organización tiene exactamente UNO activo', async () => {
    getSession.mockResolvedValue(sessionFor('u1', 'org-chichi'));
    db.children = [{ id: 2, organization_id: 'org-chichi', active: true }];

    await expect(resolveChildIdFromSession(makeReq())).resolves.toBe(2);
  });

  it('devuelve undefined con DOS hijos activos — NUNCA "el primero"', async () => {
    // Esta es LA barrera contra mostrarle a un padre los datos del otro hijo.
    getSession.mockResolvedValue(sessionFor('u1', 'org-chichi'));
    db.children = [
      { id: 2, organization_id: 'org-chichi', active: true },
      { id: 3, organization_id: 'org-chichi', active: true },
    ];

    await expect(resolveChildIdFromSession(makeReq())).resolves.toBeUndefined();
  });

  it('con 1 activo + 1 inactivo devuelve el ACTIVO (el inactivo no cuenta como ambigüedad)', async () => {
    // Caso real de este repo: child_id=1 "Demo Child" quedó active=FALSE
    // justamente para no competir con Chichi (child_id=2).
    getSession.mockResolvedValue(sessionFor('u1', 'org-chichi'));
    db.children = [
      { id: 1, organization_id: 'org-chichi', active: false },
      { id: 2, organization_id: 'org-chichi', active: true },
    ];

    await expect(resolveChildIdFromSession(makeReq())).resolves.toBe(2);
  });

  it('devuelve undefined si la organización no tiene ningún hijo activo', async () => {
    getSession.mockResolvedValue(sessionFor('u1', 'org-vacia'));
    db.children = [{ id: 9, organization_id: 'org-vacia', active: false }];

    await expect(resolveChildIdFromSession(makeReq())).resolves.toBeUndefined();
  });

  it('nunca cruza organizaciones: no ve al hijo de otra familia', async () => {
    getSession.mockResolvedValue(sessionFor('u1', 'org-a'));
    db.children = [{ id: 77, organization_id: 'org-b', active: true }];

    await expect(resolveChildIdFromSession(makeReq())).resolves.toBeUndefined();
  });

  it('devuelve undefined cuando no hay sesión', async () => {
    getSession.mockResolvedValue(null);
    await expect(resolveChildIdFromSession(makeReq())).resolves.toBeUndefined();
  });

  it('cae a la primera membresía cuando la sesión no tiene activeOrganizationId', async () => {
    getSession.mockResolvedValue(sessionFor('u1', null));
    db.members = [{ userId: 'u1', organizationId: 'org-chichi' }];
    db.children = [{ id: 2, organization_id: 'org-chichi', active: true }];

    await expect(resolveChildIdFromSession(makeReq())).resolves.toBe(2);
  });

  it('devuelve undefined si el usuario no pertenece a ninguna organización', async () => {
    getSession.mockResolvedValue(sessionFor('huerfano', null));

    await expect(resolveChildIdFromSession(makeReq())).resolves.toBeUndefined();
  });

  it('falla CERRADO ante un error de DB (undefined, no un hijo al azar)', async () => {
    getSession.mockResolvedValue(sessionFor('u1', 'org-chichi'));
    db.throwOnQuery = true;

    await expect(resolveChildIdFromSession(makeReq())).resolves.toBeUndefined();
  });

  it('falla CERRADO si better-auth lanza al resolver la sesión', async () => {
    getSession.mockRejectedValue(new Error('better-auth explotó'));

    await expect(resolveChildIdFromSession(makeReq())).resolves.toBeUndefined();
  });
});

// ── requireChild / validateChildSession ───────────────────────────────────

describe('requireChild — revocabilidad del JWT de PIN (que no expira nunca)', () => {
  it('deja pasar un token con sid de una sesión viva', async () => {
    db.childSessions.set('sid-vivo', { revoked_at: null });
    const req = makeReq({ childId: 2, childSessionId: 'sid-vivo' });
    const res = makeRes();
    const next = vi.fn() as NextFunction;

    await requireChild(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBeUndefined();
  });

  it('401 a un token SIN sid (emitido antes de child_sessions) → fuerza re-login', async () => {
    const req = makeReq({ childId: 2 });
    const res = makeRes();
    const next = vi.fn() as NextFunction;

    await requireChild(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
  });

  it('401 cuando la sesión fue REVOCADA desde el panel de papá', async () => {
    // Esto es lo único que puede matar un token filtrado: sin este chequeo,
    // "cerrar sesión" desde el panel no cerraría nada.
    db.childSessions.set('sid-revocado', { revoked_at: '2026-08-20 10:00:00' });
    const req = makeReq({ childId: 2, childSessionId: 'sid-revocado' });
    const res = makeRes();
    const next = vi.fn() as NextFunction;

    await requireChild(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
  });

  it('401 cuando el sid no existe en child_sessions (token forjado o purgado)', async () => {
    const req = makeReq({ childId: 2, childSessionId: 'sid-inexistente' });
    const res = makeRes();
    const next = vi.fn() as NextFunction;

    await requireChild(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
  });

  it('FAIL-CLOSED: un error de DB validando la sesión da 401, nunca next()', async () => {
    // Si esto abriera (next()) ante un hipo de la DB, un token filtrado
    // pasaría con solo tumbar momentáneamente la base.
    db.childSessions.set('sid-vivo', { revoked_at: null });
    db.throwOnQuery = true;
    const req = makeReq({ childId: 2, childSessionId: 'sid-vivo' });
    const res = makeRes();
    const next = vi.fn() as NextFunction;

    await requireChild(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
  });

  it('no revienta si el bump best-effort de last_seen_at falla', async () => {
    // El UPDATE de actividad es fire-and-forget: su rechazo no debe
    // convertirse en un unhandled rejection ni bloquear el request.
    db.childSessions.set('sid-vivo', { revoked_at: null });
    execute.mockImplementationOnce(async () => [[{ revoked_at: null }], []]);
    execute.mockImplementationOnce(async () => {
      throw new Error('update falló');
    });
    const req = makeReq({ childId: 2, childSessionId: 'sid-vivo' });
    const res = makeRes();
    const next = vi.fn() as NextFunction;

    await requireChild(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
  });

  it('sin JWT, cae a la sesión de padre y resuelve el childId', async () => {
    getSession.mockResolvedValue(sessionFor('u1', 'org-chichi'));
    db.children = [{ id: 2, organization_id: 'org-chichi', active: true }];
    const req = makeReq();
    const res = makeRes();
    const next = vi.fn() as NextFunction;

    await requireChild(req, res, next);

    expect(req.childId).toBe(2);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('401 sin JWT y sin sesión de padre — no hay DEFAULT_CHILD_ID de rescate', async () => {
    // El fallback a "child 1 por defecto" se eliminó justamente porque
    // servía los datos de una niña real a cualquier request anónimo.
    getSession.mockResolvedValue(null);
    const req = makeReq();
    const res = makeRes();
    const next = vi.fn() as NextFunction;

    await requireChild(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
  });

  it('401 sin JWT cuando la sesión de padre es ambigua (2 hijos activos)', async () => {
    getSession.mockResolvedValue(sessionFor('u1', 'org-chichi'));
    db.children = [
      { id: 2, organization_id: 'org-chichi', active: true },
      { id: 3, organization_id: 'org-chichi', active: true },
    ];
    const req = makeReq();
    const res = makeRes();
    const next = vi.fn() as NextFunction;

    await requireChild(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
  });
});
