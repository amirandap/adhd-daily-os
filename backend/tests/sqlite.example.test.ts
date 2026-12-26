import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/services/db/sqlitePool.js';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
const EXAMPLE = join(__dirname, '..', 'db', 'demo.sqlite');

const COLUMNS = `SELECT m.name || '.' || c.name AS col FROM sqlite_master m, pragma_table_info(m.name) c
  WHERE m.type = 'table' ORDER BY col`;

describe('base SQLite de ejemplo (db/demo.sqlite)', () => {
  const example = () => new DatabaseSync(EXAMPLE, { readOnly: true });

  it('tiene las mismas columnas que el esquema actual (si falla: npm run sqlite:demo:build)', () => {
    const fresh = openDatabase(':memory:');
    const db = example();
    expect(db.prepare(COLUMNS).all()).toEqual(fresh.prepare(COLUMNS).all());
    db.close();
    fresh.close();
  });

  it('trae solo la familia de demostración y ninguna sesión', () => {
    const db = example();
    const one = (sql: string) => db.prepare(sql).all().map(row => ({ ...row }));
    expect(one('SELECT email FROM user')).toEqual([{ email: 'demo@example.com' }]);
    expect(one('SELECT name FROM children')).toEqual([{ name: 'Demo' }]);
    for (const table of ['session', 'browser_sessions', 'activity_log']) {
      expect(one(`SELECT COUNT(*) AS n FROM ${table}`)).toEqual([{ n: 0 }]);
    }
    db.close();
  });
});
