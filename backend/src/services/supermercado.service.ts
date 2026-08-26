/**
 * Supermercado service — business helpers shared by the supermercado routers.
 *
 * Extracted from routes/supermercado.ts so both the main router and the
 * variants sub-router can reuse the same cycle helpers without duplicating
 * SQL. Behaviour is identical to the original inline helpers.
 */
import { pool } from './mysql.js';
import { toCamelCase } from '../utils/mappers.js';

/** Shared SELECT fragment: JOIN stages so every result has `status` (stage name) + `stage_display_name` */
export const CYCLE_SELECT = `SELECT c.*, st.name AS status, st.display_name AS stage_display_name
  FROM supermercado_cycles c
  JOIN supermercado_stages st ON c.stage_id = st.id AND st.organization_id = c.organization_id`;

export async function getActiveCycle(organizationId: string): Promise<any | null> {
  const [rows] = await pool.execute(
    `${CYCLE_SELECT} WHERE c.organization_id = ? AND st.name != 'CLOSED' ORDER BY c.id DESC LIMIT 1`,
    [organizationId]
  );
  const list = rows as any[];
  return list.length > 0 ? toCamelCase(list[0]) : null;
}

export async function getPendingProductIds(organizationId: string): Promise<number[]> {
  const [rows] = await pool.execute(
    `SELECT id FROM supermercado_products WHERE pending = 1 AND active = 1 AND organization_id = ?`,
    [organizationId]
  );
  return (rows as any[]).map(r => r.id);
}

export async function createDraftCycle(organizationId: string): Promise<any> {
  const [result] = await pool.execute(
    `INSERT INTO supermercado_cycles (stage_id, status_changed_at, organization_id)
     VALUES ((SELECT id FROM supermercado_stages WHERE name = 'DRAFT' AND organization_id = ? LIMIT 1), UTC_TIMESTAMP(), ?)`,
    [organizationId, organizationId]
  ) as any[];
  const cycleId: number = result.insertId;

  // Pre-populate items for all active products
  const [products] = await pool.execute(
    `SELECT id, default_quantity FROM supermercado_products WHERE active = 1 AND organization_id = ?`,
    [organizationId]
  );
  const productList = products as any[];

  // Get pending product ids
  const pendingIds = await getPendingProductIds(organizationId);
  const pendingSet = new Set(pendingIds);

  if (productList.length > 0) {
    const placeholders = productList.map(() => '(?, ?, ?, ?)').join(', ');
    const values: any[] = [];
    for (const p of productList) {
      values.push(cycleId, p.id, pendingSet.has(p.id) ? 1 : 0, p.default_quantity);
    }
    await pool.execute(
      `INSERT INTO supermercado_cycle_items (cycle_id, product_id, to_buy, requested_quantity) VALUES ${placeholders}`,
      values
    );
  }

  const [rows] = await pool.execute(`${CYCLE_SELECT} WHERE c.id = ? AND c.organization_id = ?`, [cycleId, organizationId]);
  return toCamelCase((rows as any[])[0]);
}
