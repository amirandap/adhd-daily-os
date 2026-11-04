/**
 * MySQL Service
 * Servicio para interactuar con MySQL remoto con interfaz compatible con base de datos
 *
 * OPTIMIZACIONES: Cache (60s) | Connection Pool | Batch Operations
 */
import mysql from 'mysql2/promise';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { cache, getCacheKey, invalidateTableCache } from '../utils/cache.js';
import { debounceAsync } from '../utils/debounce.js';
import { logger } from '../utils/logger.js';

/** Parámetro posicional válido para un prepared statement de mysql2. */
export type SqlParam = string | number | boolean | null;

// Base field set type for MySQL records
// `any` deliberado: FieldSet es la base de tipos de todas las tablas; con `unknown` cada acceso a campos exigiría narrowing.
export type FieldSet = Record<string, unknown>;

// =====================================================
// CONFIGURACIÓN DE CONEXIÓN Y MULTI-TENANT
// =====================================================

export const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || 'localhost',
  port: parseInt(process.env.MYSQL_PORT || '3306'),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'chichirutinas_db',
  waitForConnections: true,
  // App pequeña: la BD remota (cPanel) limita conexiones nuevas por IP, así que
  // se mantiene un pool mínimo y se reutilizan las conexiones el mayor tiempo posible.
  connectionLimit: 2,
  maxIdle: 2,
  idleTimeout: 300000,
  connectTimeout: 20000,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  ssl: process.env.MYSQL_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  timezone: 'Z', // UTC
  charset: 'utf8mb4',
  // Ensure proper UTF-8 handling for emojis
  supportBigNumbers: true,
  bigNumberStrings: false,
  decimalNumbers: true,
  multipleStatements: false,
  typeCast: true,
  // Set charset at connection initialization
  charsetNumber: 224 // utf8mb4_unicode_ci charset number
});

// Test connection on startup.
// Se omite bajo NODE_ENV=test: los tests mockean el pool con `vi.mock`, pero
// módulos que importan `pool` directamente (p. ej. middleware/auth.ts) cargan
// este archivo real. Sin este guard, el `pool.getConnection()` de arranque
// intenta una conexión real, falla con ECONNREFUSED y el `throw` queda como
// unhandled rejection que Vitest cuenta como fallo de la corrida.
if (process.env.NODE_ENV !== 'test') {
  (async () => {
    try {
      const connection = await pool.getConnection();
      logger.info('✅ MySQL connection pool established with UTF-8 support');
      connection.release();
    } catch (error) {
      logger.error('❌ MySQL connection failed:', error);
      throw error;
    }
  })();
}

// =====================================================
// TABLA NAMES
// =====================================================

export const TABLES = {
  TASKS: 'tasks',
  REWARDS: 'rewards',
  CATEGORIES: 'categories',
  ACTIVITY_LOG: 'activity_log',
  USER_STATS: 'user_stats',           // Deprecated: usar child_stats
  CHILD_STATS: 'child_stats',        // Multi-tenant stats
  REGISTRO_INCIDENTES: 'registro_incidentes',
  USERS: 'users',                    // Multi-tenant: padres
  CHILDREN: 'children',              // Multi-tenant: perfiles niños
  PUNISHMENTS: 'punishments'         // Sistema de castigos
} as const;

/**
 * Tablas que requieren child_id (multi-tenant)
 */
const MULTI_TENANT_TABLES = [
  TABLES.TASKS,
  TABLES.REWARDS,
  TABLES.ACTIVITY_LOG,
  TABLES.CHILD_STATS,
  TABLES.PUNISHMENTS,
  TABLES.REGISTRO_INCIDENTES
] as const;

function isMultiTenantTable(tableName: string): boolean {
  return (MULTI_TENANT_TABLES as readonly string[]).includes(tableName);
}

// =====================================================
// TIPOS COMPATIBLE WITH DATABASE INTERFACE
// NOTE: These interfaces mirror the types defined in ../types.ts but use
// snake_case field names to match the database schema. They are duplicated
// intentionally for clarity at the data layer; keep them in sync or consider
// refactoring to a single source once the mapper layer is stabilized.

// =====================================================

// Estructura que simulates a database record
export interface DatabaseRecord<T extends FieldSet> {
  id: string;
  fields: T;
  createdTime?: string;
}

// Array de registros (as database returns)
export type Records<T extends FieldSet> = Array<DatabaseRecord<T>>;

// Tipos para campos (database field types)
export interface Task extends FieldSet {
  task_id: string;
  name: string;
  description: string;
  skill_id?: string;
  task_type_id: string;
  display_order?: number;
  coins: number;
  emoji: string;
  start_time?: string;
  end_time?: string;
  bonus_time?: number;
  created_at: string;
  updated_at: string;
}

export interface Reward extends FieldSet {
  reward_id: string;
  name: string;
  reward_type?: string | string[];
  reward_type_id?: string | string[];
  time_slot?: string | string[];
  time_slot_id?: string | string[];
  cost: number;
  emoji: string;
  created_at: string;
  updated_at: string;
  ha_action?: string;
}

export interface Category extends FieldSet {
  id: string;
  name: string;
  emoji: string;
  type: 'skill' | 'task_type' | 'reward_type' | 'time_slot';
  applicable_to: 'tasks' | 'rewards' | 'both';
  order_index: number;
  metadata?: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserProgress extends FieldSet {
  progress_id?: number;
  task_id: string;
  completed: boolean;
  completed_at?: string;
  coins_earned: number;
  difficulty_feedback?: 'angry' | 'neutral' | 'happy';
  created_at: string;
}

export interface UserStats extends FieldSet {
  stat_id: number;
  total_coins: number;
  tasks_completed: number;
  current_streak: number;
  last_updated: string;
}

export interface ChildStats extends FieldSet {
  child_id: number;
  total_coins: number;
  tasks_completed: number;
  rewards_redeemed: number;
  current_streak: number;
  best_streak: number;
  last_activity_date?: string;
  level: number;
  experience_points: number;
  last_updated: string;
}

export interface ActivityLog extends FieldSet {
  activity_id?: string;
  type: 'task' | 'reward' | 'punishment';
  action?: 'complete' | 'uncomplete' | 'redeem' | 'apply';
  task_id?: string;
  reward_id?: string;
  task_name?: string;
  reward_name?: string;
  punishment_id?: string;
  punishment_name?: string;
  coins_change: number;
  difficulty_feedback?: 'angry' | 'neutral' | 'happy';
  timestamp: string;
  created_at: string;
}

// =====================================================
// HELPERS INTERNOS
// =====================================================

/**
 * Converts database filter a WHERE clause SQL
 * CON SOPORTE MULTI-TENANT: Inyecta child_id automáticamente
 * 
 * Ejemplos:
 *   {field}="value" → field = "value"
 *   {field}=123 → field = 123
 *   AND({a}="x",{b}="y") → a="x" AND b="y"
 */
function convertFormulaToWhere(
  formula: string,
  tableName?: string,
  childId?: number
): string {
  const isMultiTenant = !!tableName && isMultiTenantTable(tableName);

  if (!formula) {
    // Si no hay formula pero la tabla es multi-tenant, agregar child_id
    if (isMultiTenant) {
      if (childId === undefined) {
        throw new Error(`childId is required for multi-tenant table "${tableName}"`);
      }
      return `child_id = ${childId}`;
    }
    return '';
  }

  let whereClause = formula
    .replace(/{([^}]+)}/g, '$1') // Quitar llaves
    .replace(/AND\(([^)]+)\)/gi, (_, inner) => {
      return inner.split(',').map((s: string) => s.trim()).join(' AND ');
    })
    .replace(/OR\(([^)]+)\)/gi, (_, inner) => {
      return inner.split(',').map((s: string) => s.trim()).join(' OR ');
    });

  // Inyectar child_id si la tabla es multi-tenant
  if (isMultiTenant) {
    // Si ya tiene child_id en la formula, no agregar
    if (!/child_id\s*[=<>]/i.test(whereClause)) {
      if (childId === undefined) {
        throw new Error(`childId is required for multi-tenant table "${tableName}"`);
      }
      whereClause = `child_id = ${childId} AND (${whereClause})`;
    }
  }

  return whereClause;
}

/**
 * Convierte campos de texto que pueden contener emojis desde latin1 a utf8mb4
 */
/**
 * Convierte una fila de MySQL a database format
 */
function rowToDatabaseRecord<T extends FieldSet>(row: RowDataPacket): DatabaseRecord<T> {
  const { id, created_at, ...fields } = row;
  
  return {
    id: id || row.task_id || row.reward_id || row.category_id || row.activity_id || String(row.stat_id),
    fields: {
      ...fields,
      created_at: created_at ? new Date(created_at).toISOString() : undefined
    } as unknown as T,
    createdTime: created_at ? new Date(created_at).toISOString() : undefined
  };
}

/**
 * Escapa valores para SQL (prevención básica de injection)
 */
function escapeTableName(tableName: string): string {
  // Validar que solo contenga letras, números y guiones bajos
  if (!/^[a-zA-Z0-9_]+$/.test(tableName)) {
    throw new Error(`Invalid table name: ${tableName}`);
  }
  return tableName;
}

/**
 * Escapes a string value for safe insertion into SQL queries.
 * Only simple quoting is required since we never interpolate untrusted
 * values directly into table/column names; the strings themselves
 * go inside single quotes.
 */
export function escapeSqlString(value: string): string {
  return "'" + value.replace(/'/g, "''") + "'";
}

// =====================================================
// FUNCIONES PÚBLICAS - COMPATIBLE WITH DATABASE INTERFACE
// =====================================================


// =====================================================
// FUNCIONES PÚBLICAS - COMPATIBLE WITH DATABASE INTERFACE
// =====================================================

/**
 * Get all records from a table
 * WITH CACHE and compatible with database interface
 * MULTI-TENANT: Filtra automáticamente por child_id
 */
export async function getAllRecords<T extends FieldSet>(
  tableName: string,
  options?: {
    filterByFormula?: string;
    sort?: Array<{ field: string; direction: 'asc' | 'desc' }>;
    maxRecords?: number;
    view?: string;
    useCache?: boolean;
    childId?: number;  // Override default child_id
  }
): Promise<Records<T>> {
  const useCache = options?.useCache !== false;
  const childId = options?.childId;
  const cacheKey = getCacheKey(tableName, 'getAll', { ...options, childId });

  // Check cache first
  if (useCache) {
    const cached = cache.get<Records<T>>(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const connection = await pool.getConnection();
  try {
    const safeTableName = escapeTableName(tableName);
    let query = `SELECT * FROM ${safeTableName}`;
    const params: SqlParam[] = [];

    // Convertir filterByFormula a WHERE (con child_id inyectado)
    const whereClause = convertFormulaToWhere(
      options?.filterByFormula || '',
      tableName,
      childId
    );
    
    if (whereClause) {
      query += ` WHERE ${whereClause}`;
    }

    // Sort
    if (options?.sort && options.sort.length > 0) {
      const orderBy = options.sort
        .map(s => `${s.field} ${s.direction.toUpperCase()}`)
        .join(', ');
      query += ` ORDER BY ${orderBy}`;
    }

    // Limit
    if (options?.maxRecords) {
      query += ` LIMIT ?`;
      params.push(options.maxRecords);
    }

    const [rows] = await connection.execute<RowDataPacket[]>(query, params);
    
    // Convertir a database format
    const records: Records<T> = rows.map(row => rowToDatabaseRecord<T>(row));

    if (useCache) {
      cache.set(cacheKey, records);
    }

    return records;
  } finally {
    connection.release();
  }
}

/**
 * Find records by field value
 * WITH CACHE from getAllRecords
 *
 * SECURITY: `value` is untrusted in most call sites (often a raw req.params.id).
 * It is always emitted as a single-quoted, escaped SQL string literal via
 * escapeSqlString — never interpolated raw — even for numeric values, since
 * `col = '123'` is valid SQL and safe regardless of the column's real type.
 * `fieldName` is restricted to identifier characters as defense-in-depth
 * (every current call site passes a hardcoded literal, never user input).
 */
export async function findRecordsByField<T extends FieldSet>(
  tableName: string,
  fieldName: string,
  value: string | number,
  useCache: boolean = true,
  childId?: number
): Promise<Records<T>> {
  if (!/^[a-zA-Z0-9_]+$/.test(fieldName)) {
    throw new Error(`Invalid field name: ${fieldName}`);
  }
  const valueStr = escapeSqlString(String(value));
  const formula = `{${fieldName}}=${valueStr}`;

  return await getAllRecords<T>(tableName, { filterByFormula: formula, useCache, childId });
}

/**
 * Create a single record
 * WITH CACHE INVALIDATION and MULTI-TENANT child_id injection
 */
export async function createRecord<T extends FieldSet>(
  tableName: string,
  fields: Partial<T>,
  childId?: number
): Promise<DatabaseRecord<T>> {
  const connection = await pool.getConnection();
  try {
    const safeTableName = escapeTableName(tableName);

    // Inyectar child_id si la tabla es multi-tenant
    const fieldsToInsert = { ...fields };
    if (isMultiTenantTable(tableName) && !('child_id' in fieldsToInsert)) {
      if (childId === undefined) {
        throw new Error(`childId is required for multi-tenant table "${tableName}"`);
      }
      (fieldsToInsert as Record<string, unknown>).child_id = childId;
    }
    
    const columns = Object.keys(fieldsToInsert);
    const values = Object.values(fieldsToInsert);
    const placeholders = columns.map(() => '?').join(', ');

    const query = `INSERT INTO ${safeTableName} (${columns.join(', ')}) VALUES (${placeholders})`;
    const [result] = await connection.execute<ResultSetHeader>(query, values);

    invalidateTableCache(tableName);

    // Obtener el registro creado
    const insertId = result.insertId || fields['id' as keyof T];
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT * FROM ${safeTableName} WHERE id = ?`, 
      [insertId]
    );
    const row = rows[0];

    return rowToDatabaseRecord<T>(row);
  } finally {
    connection.release();
  }
}

/**
 * Update a single record
 * WITH CACHE INVALIDATION and MULTI-TENANT security check
 * (compatible con parámetro useBatch que se ignora)
 */
export async function updateRecord<T extends FieldSet>(
  tableName: string,
  recordId: string,
  fields: Partial<T>,
  _useBatch: boolean = false, // Se mantiene por compatibilidad pero se ignora
  childId?: number
): Promise<DatabaseRecord<T>> {
  const connection = await pool.getConnection();
  try {
    const safeTableName = escapeTableName(tableName);

    // Verificar que el registro pertenece al child_id correcto (seguridad multi-tenant)
    if (isMultiTenantTable(tableName)) {
      if (childId === undefined) {
        throw new Error(`childId is required for multi-tenant table "${tableName}"`);
      }
      const [checkRows] = await connection.execute<RowDataPacket[]>(
        `SELECT id FROM ${safeTableName} WHERE id = ? AND child_id = ?`,
        [recordId, childId]
      );
      if (checkRows.length === 0) {
        throw new Error(`Record ${recordId} not found for child_id ${childId} in ${tableName}`);
      }
    }
    
    // Filtrar campos que no se deben actualizar
    const { id: _id, created_at: _created_at, child_id: _child_id, ...updateFields } = fields as Record<string, unknown>;
    
    const updates = Object.keys(updateFields)
      .map(key => `${key} = ?`)
      .join(', ');
    const values = [...Object.values(updateFields), recordId];

    if (Object.keys(updateFields).length === 0) {
      // No hay campos para actualizar, solo devolver el registro actual
      const [rows] = await connection.execute<RowDataPacket[]>(
        `SELECT * FROM ${safeTableName} WHERE id = ?`,
        [recordId]
      );
      return rowToDatabaseRecord<T>(rows[0]);
    }

    await connection.execute(
      `UPDATE ${safeTableName} SET ${updates} WHERE id = ?`,
      values
    );

    invalidateTableCache(tableName);

    // Obtener registro actualizado
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT * FROM ${safeTableName} WHERE id = ?`,
      [recordId]
    );
    const row = rows[0];

    return rowToDatabaseRecord<T>(row);
  } finally {
    connection.release();
  }
}

/**
 * Update a single record with debouncing (1s)
 * Avoids multiple rapid updates to the same record
 */
export const updateRecordDebounced = debounceAsync(updateRecord, 1000);

/**
 * Delete a single record
 * WITH CACHE INVALIDATION and MULTI-TENANT security check
 */
export async function deleteRecord(
  tableName: string,
  recordId: string,
  childId?: number
): Promise<DatabaseRecord<FieldSet>> {
  const connection = await pool.getConnection();
  try {
    const safeTableName = escapeTableName(tableName);

    // Obtener antes de borrar
    let whereClause = 'WHERE id = ?';
    const params: SqlParam[] = [recordId];

    // Verificar child_id si es tabla multi-tenant (seguridad)
    if (isMultiTenantTable(tableName)) {
      if (childId === undefined) {
        throw new Error(`childId is required for multi-tenant table "${tableName}"`);
      }
      whereClause += ' AND child_id = ?';
      params.push(childId);
    }
    
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT * FROM ${safeTableName} ${whereClause}`,
      params
    );
    const row = rows[0];

    if (!row) {
      throw new Error(`Record ${recordId} not found in ${tableName} for child_id ${childId}`);
    }

    await connection.execute(
      `DELETE FROM ${safeTableName} ${whereClause}`,
      params
    );
    
    invalidateTableCache(tableName);

    return rowToDatabaseRecord<FieldSet>(row);
  } finally {
    connection.release();
  }
}

/**
 * Update multiple records
 * WITH CACHE INVALIDATION
 */
export async function updateRecords<T extends FieldSet>(
  tableName: string,
  records: Array<{ id: string; fields: Partial<T> }>
): Promise<Records<T>> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const updatedRecords: Records<T> = [];

    for (const record of records) {
      const result = await updateRecord<T>(tableName, record.id, record.fields);
      updatedRecords.push(result);
    }

    await connection.commit();
    invalidateTableCache(tableName);

    return updatedRecords;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Create multiple records
 * WITH CACHE INVALIDATION
 */
export async function createRecords<T extends FieldSet>(
  tableName: string,
  records: Array<{ fields: Partial<T>; childId?: number }>
): Promise<Records<T>> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const createdRecords: Records<T> = [];

    for (const record of records) {
      const result = await createRecord<T>(tableName, record.fields, record.childId);
      createdRecords.push(result);
    }

    await connection.commit();
    invalidateTableCache(tableName);

    return createdRecords;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Atomically increment/decrement numeric fields using SQL arithmetic.
 * Avoids read-modify-write race conditions.
 * @param tableName - Table to update
 * @param recordId  - Row ID, or null to update all rows (safe for single-row tables)
 * @param deltas    - Map of columnName → numeric delta (can be negative)
 */
export async function atomicIncrementFields(
  tableName: string,
  recordId: string | null,
  deltas: Record<string, number>
): Promise<void> {
  if (Object.keys(deltas).length === 0) return;

  const connection = await pool.getConnection();
  try {
    const safeTableName = escapeTableName(tableName);
    const setClauses = Object.keys(deltas)
      .map(field => `${field} = ${field} + ?`)
      .join(', ');

    let sql: string;
    let values: SqlParam[];

    if (recordId !== null) {
      sql = `UPDATE ${safeTableName} SET ${setClauses} WHERE id = ?`;
      values = [...Object.values(deltas), recordId];
    } else {
      // No WHERE: safe only for guaranteed single-row tables (e.g. user_stats)
      sql = `UPDATE ${safeTableName} SET ${setClauses} LIMIT 1`;
      values = Object.values(deltas);
    }

    await connection.execute(sql, values);
    invalidateTableCache(tableName);
  } finally {
    connection.release();
  }
}

/**
 * Aggregate SUM of a numeric column with optional equality filters.
 * Much more efficient than getAllRecords + JS reduce for large tables.
 * @param tableName - Table to aggregate
 * @param field     - Column to sum
 * @param where     - Optional equality conditions { column: value }
 * @returns         - Sum as a number (0 if no rows)
 */
export async function sumField(
  tableName: string,
  field: string,
  where: Record<string, SqlParam> = {}
): Promise<number> {
  const connection = await pool.getConnection();
  try {
    const safeTableName = escapeTableName(tableName);
    const safeField = field.replace(/[^a-zA-Z0-9_]/g, '');

    const conditions = Object.keys(where).map(k => `${k} = ?`).join(' AND ');
    const values = Object.values(where);
    const whereClause = conditions ? `WHERE ${conditions}` : '';

    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT COALESCE(SUM(${safeField}), 0) AS total FROM ${safeTableName} ${whereClause}`,
      values
    );
    return Number(rows[0].total);
  } finally {
    connection.release();
  }
}

