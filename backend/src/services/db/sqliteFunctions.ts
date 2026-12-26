/** Funciones de MySQL que la app usa y SQLite no trae. Todas trabajan en UTC. */
import { randomUUID } from 'node:crypto';
import type { SqliteDatabase } from './sqliteTypes.js';

const MS: Record<string, number> = { SECOND: 1e3, MINUTE: 6e4, HOUR: 36e5, DAY: 864e5, WEEK: 6048e5 };

/** Date → 'YYYY-MM-DD HH:MM:SS[.mmm]' en UTC, el formato en que se guarda todo. */
export function formatDateTime(date: Date): string {
  const iso = date.toISOString();
  const base = `${iso.slice(0, 10)} ${iso.slice(11, 19)}`;
  return date.getUTCMilliseconds() ? `${base}.${iso.slice(20, 23)}` : base;
}

export function parseDateTime(value: string): Date {
  const iso = value.includes('T') ? value : value.replace(' ', 'T');
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(iso) || !iso.includes('T') ? iso : `${iso}Z`);
}

function shift(value: unknown, sign: unknown, amount: unknown, unit: unknown): string | null {
  if (value == null || amount == null) return null;
  const text = String(value);
  const date = parseDateTime(text);
  const n = Number(sign) * Number(amount);
  if (unit === 'MONTH') date.setUTCMonth(date.getUTCMonth() + n);
  else date.setTime(date.getTime() + n * MS[String(unit)]);
  const dateOnly = text.length === 10 && ['DAY', 'WEEK', 'MONTH'].includes(String(unit));
  return dateOnly ? date.toISOString().slice(0, 10) : formatDateTime(date);
}

function diff(unit: unknown, from: unknown, to: unknown): number | null {
  if (from == null || to == null) return null;
  const elapsed = parseDateTime(String(to)).getTime() - parseDateTime(String(from)).getTime();
  return Math.trunc(unit === 'MICROSECOND' ? elapsed * 1000 : elapsed / MS[String(unit)]);
}

function dateFormat(value: unknown, pattern: unknown): string | null {
  if (value == null) return null;
  const iso = parseDateTime(String(value)).toISOString();
  const parts: Record<string, string> = {
    Y: iso.slice(0, 4), m: iso.slice(5, 7), d: iso.slice(8, 10),
    H: iso.slice(11, 13), i: iso.slice(14, 16), s: iso.slice(17, 19),
  };
  return String(pattern).replace(/%([YmdHis])/g, (_m, key: string) => parts[key]);
}

export function registerFunctions(db: SqliteDatabase): void {
  const now = () => formatDateTime(new Date());
  const today = () => new Date().toISOString().slice(0, 10);
  db.function('NOW', now);
  db.function('UTC_TIMESTAMP', now);
  db.function('CURDATE', today);
  db.function('UTC_DATE', today);
  db.function('UUID', () => randomUUID());
  db.function('RAND', () => Math.random());
  db.function('DATE_SHIFT', shift);
  db.function('TIMESTAMPDIFF', diff);
  db.function('DATE_FORMAT', dateFormat);
  db.function('GREATEST', { varargs: true }, (...v: unknown[]) => (v.includes(null) ? null : Math.max(...v.map(Number))));
  db.function('LEAST', { varargs: true }, (...v: unknown[]) => (v.includes(null) ? null : Math.min(...v.map(Number))));
}
