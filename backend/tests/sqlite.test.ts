import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { toSqlite } from '../src/services/db/sqliteDialect.js';
import { createSqlitePool } from '../src/services/db/sqlitePool.js';

describe('toSqlite', () => {
  it.each([
    ['INSERT IGNORE INTO t (a) VALUES (?)', 'INSERT OR IGNORE INTO t (a) VALUES (?)'],
    ['SELECT a FROM t WHERE id=? FOR UPDATE', 'SELECT a FROM t WHERE id=?'],
    ['INSERT INTO t (a) VALUES (?) ON DUPLICATE KEY UPDATE a = VALUES(a)', 'INSERT INTO t (a) VALUES (?) ON CONFLICT DO UPDATE SET a = excluded.a'],
    ['x < (NOW() - INTERVAL ? DAY)', "x < (DATE_SHIFT(NOW(), -1, ?, 'DAY'))"],
    ['DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE)', "DATE_SHIFT(UTC_TIMESTAMP(), 1, ?, 'MINUTE')"],
    ['TIMESTAMPDIFF(HOUR, a, b)', "TIMESTAMPDIFF('HOUR', a, b)"],
  ])('traduce %s', (mysql, sqlite) => {
    expect(toSqlite(mysql)).toBe(sqlite);
  });

  it('no toca el texto dentro de literales', () => {
    expect(toSqlite("SELECT 'INSERT IGNORE FOR UPDATE'")).toBe("SELECT 'INSERT IGNORE FOR UPDATE'");
  });
});

describe('pool SQLite', () => {
  let dir: string;
  let pool: ReturnType<typeof createSqlitePool>;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'chichi-sqlite-'));
    pool = createSqlitePool(join(dir, 'app.db'));
  });
  afterEach(async () => {
    await pool.end();
    rmSync(dir, { recursive: true, force: true });
  });

  const addChild = () => pool.execute('INSERT INTO children (name) VALUES (?)', ['Demo']);

  it('crea el esquema y devuelve resultados con la forma de mysql2', async () => {
    const [header] = await addChild();
    expect(header).toMatchObject({ insertId: 1, affectedRows: 1 });
    const [rows] = await pool.execute('SELECT name, created_at FROM children');
    expect(rows).toEqual([{ name: 'Demo', created_at: expect.any(Date) }]);
    const [stats] = await pool.execute('SELECT child_id, level FROM child_stats');
    expect(stats).toEqual([{ child_id: 1, level: 1 }]);
  });

  it('expone los errores con los códigos de MySQL', async () => {
    await expect(pool.execute('SELECT * FROM no_existe')).rejects.toMatchObject({ code: 'ER_NO_SUCH_TABLE' });
    await expect(pool.execute('SELECT nope FROM children')).rejects.toMatchObject({ code: 'ER_BAD_FIELD_ERROR' });
    await pool.execute("INSERT INTO organization (id, name, slug) VALUES ('a','A','x')");
    await expect(pool.execute("INSERT INTO organization (id, name, slug) VALUES ('b','B','x')"))
      .rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
  });

  it('aísla una transacción de las consultas de fuera hasta el rollback', async () => {
    const conn = await pool.getConnection();
    await conn.beginTransaction();
    await conn.execute('INSERT INTO children (name) VALUES (?)', ['Temporal']);
    const outside = pool.execute('SELECT COUNT(*) AS n FROM children');
    await conn.rollback();
    conn.release();
    const [rows] = await outside;
    expect(rows).toEqual([{ n: 0 }]);
  });

  it('release sin commit deshace la transacción y libera el bloqueo', async () => {
    const conn = await pool.getConnection();
    await conn.beginTransaction();
    await conn.execute('INSERT INTO children (name) VALUES (?)', ['Temporal']);
    conn.release();
    const [rows] = await pool.execute('SELECT COUNT(*) AS n FROM children');
    expect(rows).toEqual([{ n: 0 }]);
  });

  it('se comporta como MySQL estricto con varchar y TIME', async () => {
    await addChild();
    const insert = "INSERT INTO tasks (id, child_id, name, coins, emoji, start_time, end_time) VALUES (?, 1, ?, 1, '*', '07:00', '08:00')";
    await expect(pool.execute(insert, ['a', 'x'.repeat(500)])).rejects.toThrow(/CHECK/);
    await pool.execute(insert, ['b', 'ok']);
    const [rows] = await pool.execute('SELECT start_time FROM tasks');
    expect(rows).toEqual([{ start_time: '07:00:00' }]);
  });

  it('GET_LOCK serializa por nombre hasta RELEASE_LOCK', async () => {
    const order: string[] = [];
    const work = async (tag: string) => {
      const conn = await pool.getConnection();
      const [rows] = await conn.execute('SELECT GET_LOCK(?, 10) AS got', ['ciclo']);
      expect(rows).toEqual([{ got: 1 }]);
      order.push(`${tag}+`);
      await new Promise(resolve => setTimeout(resolve, 5));
      order.push(`${tag}-`);
      await conn.execute('SELECT RELEASE_LOCK(?)', ['ciclo']);
      conn.release();
    };
    await Promise.all([work('a'), work('b')]);
    expect(order).toEqual(['a+', 'a-', 'b+', 'b-']);
  });
});
