/**
 * MySQL Service — pool de conexiones y nombres de tablas.
 *
 * Las rutas y servicios consultan con `pool.execute` (SQL parametrizado, siempre
 * filtrado por `child_id` en tablas multi-tenant). No hay capa de registros
 * genérica ni caché: cada lectura va a la base.
 */
import mysql from 'mysql2/promise';
import { logger } from '../utils/logger.js';
import { createSqlitePool } from './db/sqlitePool.js';

// =====================================================
// CONFIGURACIÓN DE CONEXIÓN Y MULTI-TENANT
// =====================================================

const POOL_LIMIT = Math.max(1, parseInt(process.env.MYSQL_POOL_LIMIT || '10', 10) || 10);

/** `DB_CLIENT=sqlite` usa un archivo local en vez de MySQL/MariaDB (por defecto). */
export const IS_SQLITE = process.env.DB_CLIENT?.trim().toLowerCase() === 'sqlite';

const createMysqlPool = () => mysql.createPool({
  host: process.env.MYSQL_HOST || 'localhost',
  port: parseInt(process.env.MYSQL_PORT || '3306'),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'chichirutinas_db',
  waitForConnections: true,
  // Configurable con MYSQL_POOL_LIMIT (default 10). Ningún helper de este archivo
  // adquiere una segunda conexión mientras retiene una.
  connectionLimit: POOL_LIMIT,
  maxIdle: POOL_LIMIT,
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

export const pool: mysql.Pool = IS_SQLITE
  // Implementa la parte de mysql2 que usa la app: ver services/db/sqlitePool.ts.
  ? (createSqlitePool(process.env.SQLITE_PATH?.trim() || 'data/chichirutinas.db') as unknown as mysql.Pool)
  : createMysqlPool();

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
      logger.info(IS_SQLITE ? '✅ SQLite database ready' : '✅ MySQL connection pool established with UTF-8 support');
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
