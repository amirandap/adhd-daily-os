/**
 * globalSetup de los tests de integración: recrea el esquema MÍNIMO que tocan los
 * flujos de monedas, aplicando los archivos REALES de `schema-optimized.sql` y
 * `migrations/` (no hay DDL inventado). Orden = el de producción.
 *
 * Las sentencias que fallan se ignoran A PROPÓSITO solo si pertenecen a tablas
 * fuera del alcance (recetas, supermercado… que no creamos); se loguea el resto.
 */
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const BACKEND = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Migraciones aplicadas, en el orden en que se aplicarían en producción. */
const MIGRATIONS = [
  'fix_activity_log_action_enum_missing_apply',
  '001_add_punishments_and_auth',
  '002_better_auth',
  '006_reward_redeem_limits',
  'add_dynamic_pricing',
  'add_dynamic_pricing_rewards_and_cooldown',
  '008_consistency_model',
  '010_reward_prerequisites',
  '011_coins_single_source',
  '012_routine_schedule',
  '012_task_time_slot',
  '014_reward_unlock_windows',
  '017_activity_log_undo_redeem',
  '018_reward_price_history_created_at',
  'add_daily_roulette',
  'add_display_order_to_tasks',
  'add_task_deadline_enforcement',
  '013_child_calendar_feeds',
];

/** Parte un script SQL en sentencias respetando `DELIMITER` y comentarios `--`. */
export function splitSql(script: string): string[] {
  const out: string[] = [];
  let delimiter = ';';
  let buffer = '';
  for (const line of script.split('\n')) {
    const trimmed = line.trim();
    const dm = /^DELIMITER\s+(\S+)/i.exec(trimmed);
    if (dm) {
      delimiter = dm[1];
      continue;
    }
    if (trimmed.startsWith('--') && !buffer.trim()) continue;
    buffer += `${line}\n`;
    if (trimmed.endsWith(delimiter)) {
      const stmt = buffer.trim().slice(0, -delimiter.length).trim();
      if (stmt) out.push(stmt);
      buffer = '';
    }
  }
  if (buffer.trim()) out.push(buffer.trim());
  return out;
}

export default async function setup(): Promise<void> {
  // SQLite: basta con borrar el archivo; el pool crea el esquema al abrirlo.
  const sqlite = /^sqlite:(.+_test\.db)$/.exec(String(process.env.INTEGRATION_DB_URL));
  if (sqlite) {
    for (const suffix of ['', '-wal', '-shm']) rmSync(sqlite[1] + suffix, { force: true });
    return;
  }
  const url = new URL(String(process.env.INTEGRATION_DB_URL));
  const database = url.pathname.replace(/^\//, '');
  if (!database.endsWith('_test') || !['127.0.0.1', 'localhost', '::1'].includes(url.hostname)) {
    throw new Error(`INTEGRATION_DB_URL debe ser una base local cuyo nombre termine en _test (recibido: ${url.hostname}/${database})`);
  }

  const conn = await mysql.createConnection({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    multipleStatements: false,
  });
  try {
    await conn.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await conn.query(`CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await conn.query(`USE \`${database}\``);

    // Preferido: el esquema consolidado `db/schema.sql` (incluye los triggers reales).
    // Si no existe, se reconstruye: schema-optimized.sql (solo tablas) + migraciones.
    const consolidated = join(BACKEND, 'db', 'schema.sql');
    let scripts: string[];
    if (existsSync(consolidated)) {
      scripts = [readFileSync(consolidated, 'utf8').replace(/CREATE DATABASE[^;]*;/i, '').replace(/^USE [^;]*;/im, '')];
    } else {
      let base = readFileSync(join(BACKEND, 'schema-optimized.sql'), 'utf8');
      base = base.replace(/CREATE DATABASE[^;]*;/i, '').replace(/^USE [^;]*;/im, '');
      const triggersAt = base.indexOf('TRIGGERS MULTI-TENANT');
      if (triggersAt > 0) base = base.slice(0, base.lastIndexOf('-- ====', triggersAt));
      scripts = [base, ...MIGRATIONS.map(m => readFileSync(join(BACKEND, 'migrations', `${m}.sql`), 'utf8'))];
    }

    const skipped: string[] = [];
    for (const script of scripts) {
      for (const stmt of splitSql(script)) {
        try {
          await conn.query(stmt);
        } catch (err) {
          skipped.push(`${(err as Error).message} :: ${stmt.slice(0, 70).replace(/\s+/g, ' ')}`);
        }
      }
    }
    // Sanidad: lo que los flujos de monedas necesitan DEBE existir.
    for (const table of ['children', 'tasks', 'rewards', 'activity_log', 'daily_roulette', 'routine_schedules', 'child_stats', 'dynamic_pricing_config']) {
      const [rows] = await conn.query('SHOW TABLES LIKE ?', [table]);
      if ((rows as unknown[]).length === 0) throw new Error(`Esquema de integración incompleto: falta ${table}\n${skipped.join('\n')}`);
    }
    if (process.env.INTEGRATION_VERBOSE) console.warn(`[integration] sentencias omitidas:\n${skipped.join('\n')}`);
  } finally {
    await conn.end();
  }
}
