import { describe, it, expect, vi, beforeEach } from 'vitest';

const execute = vi.fn();
const release = vi.fn();
vi.mock('mysql2/promise', () => ({
  default: {
    createPool: () => ({ getConnection: async () => ({ execute, release }) }),
  },
}));

import { findRecordsByField, getAllRecords, TABLES } from '../src/services/mysql.js';
import { schemas } from '../src/middleware/validation.js';
import { cache } from '../src/utils/cache.js';

const EVIL = ["x' OR 1=1 -- ", "x' OR child_id=1 -- ", "x\\' OR child_id = 1 -- "];

describe('SQL injection hardening', () => {
  beforeEach(() => {
    execute.mockReset();
    execute.mockResolvedValue([[], []]);
    cache.clear?.();
  });

  it.each(EVIL)('findRecordsByField binds %j as a parameter and always scopes child_id', async (evil) => {
    await findRecordsByField(TABLES.TASKS, 'id', evil, false, 2);
    const [sql, params] = execute.mock.calls[0];
    expect(sql).toBe('SELECT * FROM tasks WHERE child_id = ? AND (id = ?)');
    expect(sql).not.toContain(evil);
    expect(params).toEqual([2, evil]);
  });

  it('requires childId for multi-tenant tables', async () => {
    await expect(findRecordsByField(TABLES.TASKS, 'id', '1', false)).rejects.toThrow(/childId/);
  });

  it('does not add child_id to non multi-tenant tables', async () => {
    await findRecordsByField(TABLES.CATEGORIES, 'id', EVIL[1], false);
    expect(execute.mock.calls[0][0]).toBe('SELECT * FROM categories WHERE (id = ?)');
  });

  it('getAllRecords where keeps child_id first and binds params', async () => {
    await getAllRecords(TABLES.ACTIVITY_LOG, {
      where: { sql: 'DATE(timestamp) = ? AND type = ?', params: ['2026-01-01', 'task'] },
      childId: 2,
      useCache: false,
    });
    const [sql, params] = execute.mock.calls[0];
    expect(sql).toContain('WHERE child_id = ? AND (DATE(timestamp) = ? AND type = ?)');
    expect(params).toEqual([2, '2026-01-01', 'task']);
  });

  it('rejects invalid field names', async () => {
    await expect(findRecordsByField(TABLES.TASKS, "id; DROP", '1', false, 2)).rejects.toThrow();
  });

  it('idParam rejects injection-shaped ids and accepts uuid/numeric/slug ids', () => {
    for (const evil of EVIL) expect(schemas.idParam.safeParse({ id: evil }).success).toBe(false);
    for (const ok of ['12', 'skill_abc-1', '3f2504e0-4f89-11d3-9a0c-0305e82c3301'])
      expect(schemas.idParam.safeParse({ id: ok }).success).toBe(true);
  });
});
