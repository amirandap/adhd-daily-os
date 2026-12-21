import { describe, it, expect, vi, beforeEach } from 'vitest';

const execute = vi.fn();
vi.mock('../src/services/database.js', () => ({ pool: { execute } }));

const router = (await import('../src/routes/child-screen.js')).default;
const { slugify } = await import('../src/utils/slug.js');

const handler = (router as any).stack[0].route.stack[0].handle;
const mkRes = () => {
  const res: any = { statusCode: 200, body: undefined, locals: {} };
  res.status = (c: number) => { res.statusCode = c; return res; };
  res.json = (b: unknown) => { res.body = b; return res; };
  return res;
};

const ORG = 'org-miranda';
const CHILDREN = [
  { id: 2, name: 'Chichi', slug: null, avatar_emoji: '🌟' },
  { id: 3, name: 'Luna Pérez', slug: 'luna', avatar_emoji: null },
];

/** orgRow: lo que devuelve `organization WHERE id = ? AND slug = ?`. */
function mockDb(orgRow: object | null = { id: ORG, slug: 'miranda' }, children = CHILDREN) {
  execute.mockImplementation(async (sql: string) =>
    sql.includes('FROM `organization`') ? [orgRow ? [orgRow] : [], []] : [children, []]
  );
}
const call = async (params: Record<string, string>, req: Record<string, unknown> = { organizationId: ORG }) => {
  const res = mkRes();
  await handler({ params, ...req }, res);
  return res;
};

beforeEach(() => {
  execute.mockReset();
  mockDb();
});

describe('GET /api/child-screen/:familySlug/:childSlug', () => {
  it('resuelve el niño por slug del nombre cuando children.slug es NULL (Chichi)', async () => {
    const res = await call({ familySlug: 'miranda', childSlug: 'chichi' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ childId: 2, name: 'Chichi', familySlug: 'miranda' });
  });

  it('usa children.slug cuando existe y ignora mayúsculas', async () => {
    const res = await call({ familySlug: 'Miranda', childSlug: 'LUNA' });
    expect(res.body).toMatchObject({ childId: 3 });
  });

  it('la familia se valida contra la organización de la SESIÓN (consulta con id + slug)', async () => {
    await call({ familySlug: 'miranda', childSlug: 'chichi' });
    const [sql, args] = execute.mock.calls[0];
    expect(sql).toContain('id = ? AND slug = ?');
    expect(args).toEqual([ORG, 'miranda']);
  });

  it('familia ajena o inexistente: mismo 404 que un niño inexistente (sin revelar nada)', async () => {
    mockDb(null);
    const foreign = await call({ familySlug: 'otra-familia', childSlug: 'chichi' });
    mockDb();
    const missingChild = await call({ familySlug: 'miranda', childSlug: 'nadie' });
    expect(foreign.statusCode).toBe(404);
    expect(missingChild.statusCode).toBe(404);
    expect(foreign.body).toEqual(missingChild.body);
  });

  it('un niño de otra familia no se resuelve aunque el slug exista allá', async () => {
    mockDb({ id: ORG, slug: 'miranda' }, []); // la org de la sesión no tiene ese niño
    expect((await call({ familySlug: 'miranda', childSlug: 'chichi' })).statusCode).toBe(404);
  });

  it('sesión de niño: solo su propia pantalla', async () => {
    const own = await call({ familySlug: 'miranda', childSlug: 'chichi' }, { organizationId: ORG, childId: 2 });
    const sibling = await call({ familySlug: 'miranda', childSlug: 'luna' }, { organizationId: ORG, childId: 2 });
    expect(own.statusCode).toBe(200);
    expect(sibling.statusCode).toBe(404);
  });

  it('slug ambiguo (dos niños con el mismo slug) → 404, nunca se adivina', async () => {
    mockDb({ id: ORG, slug: 'miranda' }, [
      { id: 2, name: 'Chichi', slug: null, avatar_emoji: null },
      { id: 5, name: 'Chichi', slug: 'chichi', avatar_emoji: null },
    ]);
    expect((await call({ familySlug: 'miranda', childSlug: 'chichi' })).statusCode).toBe(404);
  });

  it('rechaza slugs mal formados y sesión sin organización sin tocar la base', async () => {
    expect((await call({ familySlug: 'mi randa', childSlug: 'chichi' })).statusCode).toBe(404);
    expect((await call({ familySlug: 'miranda', childSlug: "x' OR 1=1" })).statusCode).toBe(404);
    expect((await call({ familySlug: 'miranda', childSlug: 'chichi' }, {})).statusCode).toBe(404);
    expect(execute).not.toHaveBeenCalled();
  });
});

describe('slugify', () => {
  it('quita acentos y símbolos', () => {
    expect(slugify('Luna Pérez')).toBe('luna-perez');
    expect(slugify('***')).toBe('nino');
  });
});
