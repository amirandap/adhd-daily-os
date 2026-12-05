/**
 * Supermercado service — business helpers shared by the supermercado routers.
 *
 * Extracted from routes/supermercado.ts so both the main router and the
 * variants sub-router can reuse the same cycle helpers without duplicating
 * SQL. Behaviour is identical to the original inline helpers.
 */
import type { PoolConnection, ResultSetHeader } from 'mysql2/promise';
import { pool } from './mysql.js';
import { toCamelCase } from '../utils/mappers.js';

/** Shared SELECT fragment: JOIN stages so every result has `status` (stage name) + `stage_display_name` */
export const CYCLE_SELECT = `SELECT c.*, st.name AS status, st.display_name AS stage_display_name
  FROM supermercado_cycles c
  JOIN supermercado_stages st ON c.stage_id = st.id AND st.organization_id = c.organization_id`;

export async function getActiveCycle(
  organizationId: string, db: Pick<PoolConnection, 'execute'> = pool
): Promise<any | null> {
  const [rows] = await db.execute(
    `${CYCLE_SELECT} WHERE c.organization_id = ? AND st.name != 'CLOSED' ORDER BY c.id DESC LIMIT 1`,
    [organizationId]
  );
  const list = rows as any[];
  return list.length > 0 ? toCamelCase(list[0]) : null;
}

/**
 * Crea un ciclo DRAFT con sus items. Todo en una transacción (sobre `conn` si
 * se pasa una ya abierta por el llamador, que entonces es dueño del commit).
 */
export async function createDraftCycle(organizationId: string, existingConn?: PoolConnection): Promise<any> {
  const conn = existingConn ?? (await pool.getConnection());
  try {
    if (!existingConn) await conn.beginTransaction();

    const [result] = await conn.execute(
      `INSERT INTO supermercado_cycles (stage_id, status_changed_at, organization_id)
       VALUES ((SELECT id FROM supermercado_stages WHERE name = 'DRAFT' AND organization_id = ? LIMIT 1), UTC_TIMESTAMP(), ?)`,
      [organizationId, organizationId]
    ) as any[];
    const cycleId: number = result.insertId;

    // Pre-populate items for all active products (pending = 1 → to_buy)
    const [products] = await conn.execute(
      `SELECT id, default_quantity, pending FROM supermercado_products WHERE active = 1 AND organization_id = ?`,
      [organizationId]
    );
    const productList = products as any[];

    if (productList.length > 0) {
      const placeholders = productList.map(() => '(?, ?, ?, ?)').join(', ');
      const values: any[] = [];
      for (const p of productList) {
        values.push(cycleId, p.id, p.pending ? 1 : 0, p.default_quantity);
      }
      await conn.execute(
        `INSERT INTO supermercado_cycle_items (cycle_id, product_id, to_buy, requested_quantity) VALUES ${placeholders}`,
        values
      );
    }

    // Se lee con la MISMA conexión (nunca pool.* mientras se retiene una conexión;
    // además así se ve la fila aún no confirmada cuando el llamador es dueño de la transacción).
    const [rows] = await conn.execute(`${CYCLE_SELECT} WHERE c.id = ? AND c.organization_id = ?`, [cycleId, organizationId]);
    if (!existingConn) await conn.commit();
    return toCamelCase((rows as any[])[0]);
  } catch (err) {
    if (!existingConn) await conn.rollback();
    throw err;
  } finally {
    if (!existingConn) conn.release();
  }
}

/**
 * Devuelve el ciclo activo de la organización o crea uno DRAFT, serializando
 * la creación por organización con un advisory lock (GET_LOCK es por conexión,
 * así que no requiere migración ni clave única). Evita ciclos DRAFT duplicados
 * ante doble click / requests concurrentes.
 */
export async function ensureActiveCycle(organizationId: string): Promise<{ cycle: any; created: boolean }> {
  const lockName = `supermercado_cycle_${organizationId}`.slice(0, 64);
  const lockConn = await pool.getConnection();
  let locked = false;
  try {
    const [lockRows] = await lockConn.execute(`SELECT GET_LOCK(?, 10) AS got`, [lockName]);
    locked = (lockRows as any[])[0]?.got === 1;
    if (!locked) throw new Error('No se pudo obtener el lock de ciclo');
    // Todo sobre lockConn: GET_LOCK es por conexión y no se llama a pool.* mientras se retiene.
    const existing = await getActiveCycle(organizationId, lockConn);
    if (existing) return { cycle: existing, created: false };
    await lockConn.beginTransaction();
    try {
      const cycle = await createDraftCycle(organizationId, lockConn);
      await lockConn.commit();
      return { cycle, created: true };
    } catch (err) {
      await lockConn.rollback();
      throw err;
    }
  } finally {
    if (locked) {
      await lockConn.execute(`SELECT RELEASE_LOCK(?)`, [lockName]).catch(() => undefined);
    }
    lockConn.release();
  }
}

/**
 * Transición condicional de etapa: solo actualiza si el ciclo sigue en alguna
 * de las etapas `from` (check-and-set atómico). Devuelve false si otra request
 * ya lo movió (affectedRows = 0).
 */
export async function transitionCycleStage(
  conn: Pick<PoolConnection, 'execute'>,
  organizationId: string,
  cycleId: number,
  from: string[],
  to: string,
  extraSet = ''
): Promise<boolean> {
  const placeholders = from.map(() => '?').join(', ');
  const [res] = await conn.execute(
    `UPDATE supermercado_cycles
     SET stage_id = (SELECT id FROM supermercado_stages WHERE name = ? AND organization_id = ? LIMIT 1),
         status_changed_at = UTC_TIMESTAMP()${extraSet ? ', ' + extraSet : ''}
     WHERE id = ? AND organization_id = ?
       AND stage_id IN (SELECT id FROM supermercado_stages WHERE name IN (${placeholders}) AND organization_id = ?)`,
    [to, organizationId, cycleId, organizationId, ...from, organizationId]
  );
  return (res as ResultSetHeader).affectedRows > 0;
}
