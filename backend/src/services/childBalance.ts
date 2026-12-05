/**
 * Serialización de TODA mutación del saldo de un niño (canje, deshacer,
 * devolución de un padre, castigo, ruleta, completar/descompletar tarea).
 *
 * Dos capas, con roles distintos:
 *  · `runExclusiveForChild` — cola en memoria (un solo proceso PM2). No protege
 *    la integridad: solo ordena a quienes esperan SIN gastar una conexión del
 *    pool mientras tanto, y deja hacer trabajo previo con el pool.
 *  · `withChildTransaction` — transacción + `SELECT … FROM children FOR UPDATE`.
 *    Esta es la FUENTE DE VERDAD: dos operaciones sobre el mismo niño no pueden
 *    intercalarse, ni siquiera entre procesos.
 *
 * `withChildLock` = ambas capas. REGLA: dentro de `fn` usar SOLO la conexión
 * recibida; llamar a `pool.*` reteniendo una conexión puede dejar el pool sin
 * conexiones (deadlock). Y no anidar `withChildLock`/`runExclusiveForChild`
 * dentro de otra (la cola se esperaría a sí misma).
 */
import type { PoolConnection } from 'mysql2/promise';
import type { RowDataPacket } from 'mysql2';
import { pool } from './database.js';

const childQueue = new Map<number, Promise<void>>();

export function runExclusiveForChild<T>(childId: number, task: () => Promise<T>): Promise<T> {
  const previous = childQueue.get(childId) ?? Promise.resolve();
  const result = previous.then(task);
  const settled = result.then(() => undefined, () => undefined);
  childQueue.set(childId, settled);
  void settled.then(() => {
    if (childQueue.get(childId) === settled) childQueue.delete(childId);
  });
  return result;
}

/** Transacción con la fila del niño bloqueada. Hace commit/rollback/release. */
export async function withChildTransaction<T>(
  childId: number,
  fn: (connection: PoolConnection) => Promise<T>
): Promise<T> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // La fila existe aun antes del primer movimiento del ledger.
    await connection.execute('SELECT id FROM children WHERE id = ? FOR UPDATE', [childId]);
    const result = await fn(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      // La conexión pudo haberse caído; el error original es el relevante.
    }
    throw error;
  } finally {
    connection.release();
  }
}

export function withChildLock<T>(
  childId: number,
  fn: (connection: PoolConnection) => Promise<T>
): Promise<T> {
  return runExclusiveForChild(childId, () => withChildTransaction(childId, fn));
}

interface BalanceRow extends RowDataPacket {
  balance: number | string | null;
}

/** Saldo = SUM(coins_change) del ledger, leído con la conexión de la transacción. */
export async function getBalance(connection: PoolConnection, childId: number): Promise<number> {
  const [rows] = await connection.execute<BalanceRow[]>(
    `SELECT COALESCE(SUM(coins_change), 0) AS balance FROM activity_log WHERE child_id = ?`,
    [childId]
  );
  return Number(rows[0]?.balance ?? 0);
}

/** Fecha JS → 'YYYY-MM-DD HH:MM:SS' en UTC (el formato con que se guardan los timestamps). */
export function toSqlUtc(date: Date | string): string {
  return new Date(date).toISOString().slice(0, 19).replace('T', ' ');
}
