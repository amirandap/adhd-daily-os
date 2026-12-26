/**
 * Pool con la misma interfaz que mysql2 (`execute`, `query`, `getConnection`,
 * transacciones) sobre un único archivo SQLite. Un bloqueo serializa las
 * transacciones: mientras una está abierta, las demás consultas esperan.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toSqlite } from './sqliteDialect.js';
import { formatDateTime, parseDateTime, registerFunctions } from './sqliteFunctions.js';
import { toSqliteSchema } from './sqliteSchema.js';
import type { SqliteDatabase } from './sqliteTypes.js';

const SCHEMA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'db', 'schema.sql');
const LOCK_TIMEOUT_MS = 10_000;
const DATE_TYPE = /^(datetime|timestamp|date)\b/i;
/** Agregados sin tipo declarado (`MAX(timestamp) AS last_ts`) que MySQL devuelve como Date. */
const DATE_ALIAS = /(_at|_ts|_date)$/;
/** Locks con nombre de MySQL (`GET_LOCK`), que aquí viven en el proceso. */
const NAMED_LOCK = /^\s*SELECT\s+(GET|RELEASE)_LOCK\(\?(?:,\s*\d+)?\)(?:\s+AS\s+(\w+))?\s*$/i;
/** Transacciones enviadas como texto (dialecto de better-auth). */
const TRANSACTION = /^\s*(begin|start transaction|commit|rollback)\s*;?\s*$/i;
const DATE_VALUE = /^\d{4}-\d\d-\d\d([ T]\d\d:\d\d:\d\d(\.\d+)?)?/;

type Callback = (err: unknown, result?: unknown) => void;

function toParam(value: unknown): unknown {
  if (value === undefined) throw new TypeError('Bind parameters must not contain undefined');
  if (typeof value === 'boolean') return Number(value);
  if (value instanceof Date) return formatDateTime(value);
  return value;
}

/** Errores de SQLite con los códigos que el código ya revisa. */
function mysqlError(error: unknown): unknown {
  const message = error instanceof Error ? error.message : '';
  const code = /UNIQUE constraint failed/.test(message) ? 'ER_DUP_ENTRY'
    : /no such table/.test(message) ? 'ER_NO_SUCH_TABLE'
      : /no such column|has no column/.test(message) ? 'ER_BAD_FIELD_ERROR'
        : null;
  return code ? Object.assign(new Error(message), { code, cause: error }) : error;
}

function run(db: SqliteDatabase, sql: string, params: unknown[] = []): unknown {
  try {
    const statement = db.prepare(toSqlite(sql));
    const values = params.map(toParam);
    const columns = statement.columns();
    if (!columns.length) {
      const { changes, lastInsertRowid } = statement.run(...values);
      return { affectedRows: Number(changes), insertId: Number(lastInsertRowid), changedRows: Number(changes) };
    }
    const dates = columns.filter(c => (c.type ? DATE_TYPE.test(c.type) : DATE_ALIAS.test(c.name)));
    const times = columns.filter(c => c.type?.toLowerCase() === 'time');
    return statement.all(...values).map(row => {
      const copy = { ...row };
      for (const { name } of dates) {
        const value = copy[name];
        if (typeof value === 'string' && DATE_VALUE.test(value)) copy[name] = parseDateTime(value);
      }
      // MySQL devuelve TIME como 'HH:MM:SS' aunque se haya escrito 'HH:MM'.
      for (const { name } of times) {
        const value = copy[name];
        if (typeof value === 'string' && /^\d\d:\d\d$/.test(value)) copy[name] = `${value}:00`;
      }
      return copy;
    });
  } catch (error) {
    throw mysqlError(error);
  }
}

function createLock() {
  let tail: Promise<void> = Promise.resolve();
  return async function acquire(): Promise<() => void> {
    let release!: () => void;
    const previous = tail;
    tail = previous.then(() => new Promise<void>(resolve => { release = resolve; }));
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('SQLite: bloqueo sin liberar (¿consulta del pool dentro de una transacción?)')), LOCK_TIMEOUT_MS);
    });
    try {
      await Promise.race([previous, timeout]);
    } catch (error) {
      void previous.then(() => release());
      throw error;
    } finally {
      clearTimeout(timer);
    }
    return release;
  };
}

/** Promesa al estilo mysql2 `[rows, fields]`, o callback para el dialecto de better-auth. */
function deliver(work: Promise<unknown>, callback?: Callback): Promise<[unknown, unknown[]]> | void {
  if (!callback) return work.then(result => [result, []]);
  work.then(result => callback(null, result), callback);
}

export function openDatabase(path: string): SqliteDatabase {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  // `require` perezoso: con MySQL no se carga `node:sqlite` (ni se carga en servidores sin soporte).
  let DatabaseSync: new (file: string) => SqliteDatabase;
  try {
    ({ DatabaseSync } = createRequire(import.meta.url)('node:sqlite'));
  } catch (error) {
    throw new Error(`DB_CLIENT=sqlite requiere Node 24 o superior (esta es ${process.version})`, { cause: error });
  }
  const db = new DatabaseSync(path);
  registerFunctions(db);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON');
  db.exec(toSqliteSchema(readFileSync(SCHEMA, 'utf8')));
  return db;
}

export function createSqlitePool(path: string) {
  const db = openDatabase(path);
  const acquire = createLock();

  const namedLocks = new Map<string, ReturnType<typeof createLock>>();

  async function locked(sql: string, params?: unknown[]) {
    const release = await acquire();
    try {
      return run(db, sql, params);
    } finally {
      release();
    }
  }

  function connection() {
    let unlock: (() => void) | null = null;
    const held = new Map<string, () => void>();
    async function namedLock(action: string, alias: string, name: string) {
      if (action === 'GET') {
        const lock = namedLocks.get(name) ?? createLock();
        namedLocks.set(name, lock);
        held.set(name, await lock());
      } else {
        held.get(name)?.();
        held.delete(name);
      }
      return [{ [alias]: 1 }];
    }
    const finish = (sql: string) => {
      if (!unlock) return;
      try {
        db.exec(sql);
      } finally {
        unlock();
        unlock = null;
      }
    };
    const transaction = {
      async beginTransaction() {
        unlock = await acquire();
        db.exec('BEGIN IMMEDIATE');
      },
      async commit() { finish('COMMIT'); },
      async rollback() { finish('ROLLBACK'); },
    };
    async function control(command: string) {
      if (command === 'commit') await transaction.commit();
      else if (command === 'rollback') await transaction.rollback();
      else await transaction.beginTransaction();
      return { affectedRows: 0, insertId: 0, changedRows: 0 };
    }
    const execute = (sql: string, params?: unknown[] | Callback, callback?: Callback) => {
      const cb = typeof params === 'function' ? params : callback;
      const values = typeof params === 'function' ? undefined : params;
      const named = NAMED_LOCK.exec(sql);
      const command = TRANSACTION.exec(sql)?.[1].toLowerCase();
      const work = command ? control(command)
        : named ? namedLock(named[1].toUpperCase(), named[2] ?? 'result', String(values?.[0]))
        : unlock ? Promise.resolve().then(() => run(db, sql, values)) : locked(sql, values);
      return deliver(work, cb) as Promise<[unknown, unknown[]]>;
    };
    return {
      execute,
      query: execute,
      ...transaction,
      release() {
        finish('ROLLBACK');
        held.forEach(free => free());
        held.clear();
      },
    };
  }

  const execute = (sql: string, params?: unknown[] | Callback, callback?: Callback) =>
    connection().execute(sql, params, callback);

  const api = {
    /** mysql2 expone aquí el pool de callbacks; better-auth (Kysely) lo usa. */
    get pool() { return api; },
    execute,
    query: execute,
    getConnection(callback?: Callback) {
      const conn = connection();
      if (!callback) return Promise.resolve(conn);
      callback(null, conn);
      return Promise.resolve(conn);
    },
    async end() { db.close(); },
  };
  return api;
}
