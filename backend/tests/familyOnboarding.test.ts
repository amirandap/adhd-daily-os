import { describe, it, expect, vi, beforeEach } from 'vitest';
import bcrypt from 'bcryptjs';

process.env.JWT_SECRET = 'test-secret';

const calls: Array<{ sql: string; params: unknown[] }> = [];
let handler: (sql: string, params: unknown[]) => unknown[] = () => [[], []];
const conn = {
  beginTransaction: vi.fn(async () => {}),
  commit: vi.fn(async () => {}),
  rollback: vi.fn(async () => {}),
  release: vi.fn(),
  execute: vi.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    return handler(sql, params);
  }),
};
const execute = vi.fn(async (sql: string, params: unknown[] = []) => {
  calls.push({ sql, params });
  return handler(sql, params);
});
vi.mock('../src/services/database.js', () => ({
  pool: { execute, getConnection: vi.fn(async () => conn) },
}));
vi.mock('../src/middleware/auth.js', () => ({ requireParentOrg: vi.fn() }));

const { createChildSchema, profileSchema, onboardingGate } = await import('../src/routes/family-onboarding.js');
const svc = await import('../src/services/familyOnboarding.js');
const { requireParentOrg } = await import('../src/middleware/auth.js');

beforeEach(() => {
  calls.length = 0;
  conn.commit.mockClear();
  conn.rollback.mockClear();
  conn.release.mockClear();
  (requireParentOrg as any).mockClear();
  handler = () => [[], []];
});

describe('esquemas de validación', () => {
  it('createChild: aplica defaults y rechaza nombre vacío / emoji enorme / plantilla desconocida', () => {
    expect(createChildSchema.parse({ name: ' Ana ' })).toEqual({ name: 'Ana', avatarEmoji: '🌟', template: 'vacia' });
    expect(createChildSchema.safeParse({ name: '  ' }).success).toBe(false);
    expect(createChildSchema.safeParse({ name: 'Ana', avatarEmoji: 'abcdefghijk' }).success).toBe(false);
    expect(createChildSchema.safeParse({ name: 'Ana', template: 'otra' }).success).toBe(false);
    expect(createChildSchema.safeParse({ name: '<b>x</b>' }).success).toBe(false);
    expect(createChildSchema.safeParse({ name: 'a\u0000b' }).success).toBe(false);
    expect(createChildSchema.safeParse({ name: 'a\u001fb' }).success).toBe(false);
    expect(createChildSchema.safeParse({ name: 'a\u007fb' }).success).toBe(false);
  });
  it('profile: PIN de exactamente 4 dígitos y rol válido', () => {
    expect(profileSchema.safeParse({ role: 'child', pin: '1234' }).success).toBe(true);
    for (const pin of ['123', '12345', 'abcd', '12 4', '１２３４']) {
      expect(profileSchema.safeParse({ role: 'child', pin }).success).toBe(false);
    }
    expect(profileSchema.safeParse({ role: 'admin', pin: '1234' }).success).toBe(false);
  });
});

describe('onboardingGate', () => {
  const run = (path: string) => {
    const next = vi.fn();
    onboardingGate({ path } as any, {} as any, next);
    return next;
  };
  it('exige sesión de padre/madre solo en rutas de onboarding', () => {
    for (const p of ['/onboarding-status', '/children', '/children/3/profiles']) {
      (requireParentOrg as any).mockClear();
      run(p);
      expect(requireParentOrg).toHaveBeenCalledTimes(1);
    }
  });
  it('deja pasar el lookup público /:slug', () => {
    const next = run('/mi-familia');
    expect(requireParentOrg).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    run('/childrenfamily');
    expect(requireParentOrg).not.toHaveBeenCalled();
  });
});

describe('createChild', () => {
  it('respeta el tope de niños por familia y hace rollback', async () => {
    handler = sql => {
      if (sql.includes('FROM `organization`')) return [[{ id: 'org1' }], []];
      if (sql.includes('COUNT(*)')) return [[{ n: svc.MAX_CHILDREN_PER_ORG }], []];
      return [[], []];
    };
    await expect(svc.createChild('org1', { name: 'X', avatarEmoji: '🌟', template: 'vacia' }))
      .rejects.toMatchObject({ status: 409, code: 'CHILD_LIMIT_REACHED' });
    expect(conn.rollback).toHaveBeenCalled();
    expect(conn.commit).not.toHaveBeenCalled();
    expect(conn.release).toHaveBeenCalled();
    expect(calls.some(c => c.sql.includes('INSERT INTO children'))).toBe(false);
  });
  it('404 si la organización no existe', async () => {
    await expect(svc.createChild('nope', { name: 'X', avatarEmoji: '🌟', template: 'vacia' }))
      .rejects.toMatchObject({ code: 'FAMILY_NOT_FOUND' });
  });
  it('inserta el niño con la organización de la sesión (parámetros, nunca del body)', async () => {
    handler = sql => {
      if (sql.includes('FROM `organization`')) return [[{ id: 'org1' }], []];
      if (sql.includes('COUNT(*)')) return [[{ n: 0 }], []];
      if (sql.includes('INSERT INTO children')) return [{ insertId: 9 }, []];
      return [[], []];
    };
    const out = await svc.createChild('org1', { name: 'Ana', avatarEmoji: '🦁', template: 'rutina-manana' });
    expect(out.id).toBe(9);
    expect(out.seeded.tasks).toBeGreaterThan(0);
    const ins = calls.find(c => c.sql.includes('INSERT INTO children'))!;
    expect(ins.params).toContain('org1');
    expect(calls.filter(c => c.sql.includes('INSERT IGNORE INTO tasks')).every(c => c.params[1] === 9)).toBe(true);
    expect(conn.commit).toHaveBeenCalled();
  });
});

describe('setProfilePin', () => {
  it('404 si el niño no es de la organización del padre', async () => {
    handler = () => [[], []];
    await expect(svc.setProfilePin('orgA', 77, { role: 'child', pin: '1234' }))
      .rejects.toMatchObject({ status: 404, code: 'CHILD_NOT_FOUND' });
    const q = calls.find(c => c.sql.includes('FROM children'))!;
    expect(q.params).toEqual([77, 'orgA']);
    expect(calls.some(c => c.sql.includes('INSERT INTO users'))).toBe(false);
  });
  it('rechaza un PIN igual al de otro rol de la familia', async () => {
    const hash = await bcrypt.hash('4321', 4);
    handler = sql => {
      if (sql.includes('FROM children')) return [[{ id: 5, name: 'Ana', avatar_emoji: '🦁' }], []];
      if (sql.includes("FROM users WHERE child_id = ?")) return [[], []];
      if (sql.includes('SELECT pin_hash')) return [[{ pin_hash: hash }], []];
      return [[], []];
    };
    await expect(svc.setProfilePin('orgA', 5, { role: 'child', pin: '4321' }))
      .rejects.toMatchObject({ status: 409, code: 'PIN_CONFLICT' });
  });
  it('guarda un hash bcrypt, nunca el PIN en claro', async () => {
    handler = sql => {
      if (sql.includes('FROM children')) return [[{ id: 5, name: 'Ana', avatar_emoji: '🦁' }], []];
      if (sql.includes('INSERT INTO users')) return [{ insertId: 4 }, []];
      return [[], []];
    };
    const out = await svc.setProfilePin('orgA', 5, { role: 'parent', pin: '1234' });
    expect(out).toMatchObject({ userId: 4, role: 'parent', created: true });
    const ins = calls.find(c => c.sql.includes('INSERT INTO users'))!;
    expect(ins.params).toContain('orgA');
    expect(ins.params).not.toContain('1234');
    const hash = ins.params.find(p => typeof p === 'string' && p.startsWith('$2')) as string;
    expect(await bcrypt.compare('1234', hash)).toBe(true);
  });
});
