/**
 * Supermercado Routes
 * Módulo de gestión de lista de compras con ciclos por estado.
 *
 * Estados: DRAFT → PENDING_ORDER → RECEIVING → CLOSED (→ nuevo DRAFT)
 */
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { Router, Request, Response } from 'express';
import { pool } from '../services/mysql.js';
import { notifyStateChange, notifyPendingItems, notifySnooze } from '../services/waliChat.js';
import { batchToCamelCase, toCamelCase } from '../utils/mappers.js';
import { validateBody, validateParams } from '../middleware/validation.js';
import {
  cycleIdParam,
  cycleItemsUpdate,
  cycleSnooze,
  cycleTransition,
  productCreate,
  productIdParam,
  productUpdate,
  type CycleItemsUpdate,
  type CycleTransition,
  type ProductCreate,
  type ProductUpdate,
} from '../schemas/supermercado.js';
import {
  CYCLE_SELECT,
  getActiveCycle,
  createDraftCycle,
} from '../services/supermercado.service.js';


import { logger } from '../utils/logger.js';
/** Parámetro posicional válido para un prepared statement de mysql2. */
type SqlParam = string | number | boolean | null;

const router = Router();

const CYCLE_ITEMS_SELECT = `SELECT ci.*, p.name AS product_name, p.default_quantity,
          p.preferred_store, p.max_price,
          s.name AS section_name, s.sort_order AS section_sort_order, p.sort_order AS product_sort_order
   FROM supermercado_cycle_items ci
   JOIN supermercado_products p ON ci.product_id = p.id AND p.organization_id = ?
   JOIN supermercado_sections s ON p.section_id = s.id
   WHERE ci.cycle_id = ?
   ORDER BY s.sort_order, p.sort_order`;

const PRODUCT_WITH_SECTION_SELECT = `SELECT p.*, s.name AS section_name FROM supermercado_products p
   JOIN supermercado_sections s ON p.section_id = s.id WHERE p.id = ? AND p.organization_id = ?`;

async function fetchCycleItems(organizationId: string, cycleId: number) {
  const [rows] = await pool.execute<RowDataPacket[]>(CYCLE_ITEMS_SELECT, [organizationId, cycleId]);
  return batchToCamelCase(rows);
}

async function cycleBelongsToOrg(organizationId: string, cycleId: number): Promise<boolean> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id FROM supermercado_cycles WHERE id = ? AND organization_id = ?`,
    [cycleId, organizationId]
  );
  return rows.length > 0;
}

// ─────────────────────────────────────────────
// POST /api/supermercado/cycle  — ciclo activo, creando uno DRAFT si no existe
// ─────────────────────────────────────────────
router.post('/cycle', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const cycle = await getActiveCycle(organizationId);
    if (cycle) return res.json(cycle);
    const created = await createDraftCycle(organizationId);
    res.status(201).json(created);
  } catch (error) {
    logger.error('Error ensuring supermercado cycle:', error);
    res.status(500).json({ error: 'Failed to ensure cycle' });
  }
});

// ─────────────────────────────────────────────
// GET /api/supermercado/products?includeInactive=true  — productos con sección
// ─────────────────────────────────────────────
router.get('/products', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const includeInactive = req.query.includeInactive === 'true';
    const activeClause = includeInactive ? '' : ' AND p.active = 1';
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT p.*, s.name AS section_name, s.sort_order AS section_sort_order
       FROM supermercado_products p
       JOIN supermercado_sections s ON p.section_id = s.id AND s.organization_id = p.organization_id
       WHERE p.organization_id = ?${activeClause}
       ORDER BY s.sort_order, p.sort_order, p.name`,
      [organizationId]
    );
    res.json(batchToCamelCase(rows));
  } catch (error) {
    logger.error('Error fetching supermercado products:', error);
    res.status(500).json({ error: 'Failed to fetch products' });
  }
});

// ─────────────────────────────────────────────
// GET /api/supermercado/cycle/:id/items  — ítems de un ciclo
// ─────────────────────────────────────────────
router.get('/cycle/:id/items', validateParams(cycleIdParam), async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const cycleId = Number(req.params.id);

    // supermercado_cycle_items has no organization_id of its own — verify the
    // parent cycle belongs to this org before returning its items.
    if (!(await cycleBelongsToOrg(organizationId, cycleId))) {
      return res.status(404).json({ error: 'Cycle not found' });
    }

    res.json(await fetchCycleItems(organizationId, cycleId));
  } catch (error) {
    logger.error('Error fetching cycle items:', error);
    res.status(500).json({ error: 'Failed to fetch cycle items' });
  }
});

// ─────────────────────────────────────────────
// PUT /api/supermercado/cycle/:id/items  — actualizar toBuy / requestedQuantity
// Body: [{ productId, toBuy, requestedQuantity }]
// ─────────────────────────────────────────────
router.put(
  '/cycle/:id/items',
  validateParams(cycleIdParam),
  validateBody(cycleItemsUpdate),
  async (req: Request, res: Response) => {
    try {
      const organizationId = req.organizationId!;
      const cycleId = Number(req.params.id);

      // Verify the cycle belongs to this org before mutating its items.
      if (!(await cycleBelongsToOrg(organizationId, cycleId))) {
        return res.status(404).json({ error: 'Cycle not found' });
      }

      const updates = req.body as CycleItemsUpdate;

      for (const upd of updates) {
        const sets: string[] = [];
        const vals: SqlParam[] = [];
        if (upd.toBuy !== undefined) { sets.push('to_buy = ?'); vals.push(upd.toBuy ? 1 : 0); }
        if (upd.requestedQuantity !== undefined) { sets.push('requested_quantity = ?'); vals.push(upd.requestedQuantity); }
        if (sets.length === 0) continue;
        vals.push(cycleId, upd.productId);
        await pool.execute(
          `UPDATE supermercado_cycle_items SET ${sets.join(', ')} WHERE cycle_id = ? AND product_id = ?`,
          vals
        );
      }

      res.json(await fetchCycleItems(organizationId, cycleId));
    } catch (error) {
      logger.error('Error updating cycle items:', error);
      res.status(500).json({ error: 'Failed to update cycle items' });
    }
  }
);

// ─────────────────────────────────────────────
// POST /api/supermercado/cycle/:id/transition
// Body: { action: 'send' | 'order' | 'receive_start' | 'reset' | 'confirm_receipt' }
// reset: PENDING_ORDER o RECEIVING → DRAFT, deshace el pedido sin perder la lista.
// confirm_receipt also requires: { items: [{ productId, receivedQuantity }] }
// ─────────────────────────────────────────────
router.post(
  '/cycle/:id/transition',
  validateParams(cycleIdParam),
  validateBody(cycleTransition),
  async (req: Request, res: Response) => {
    try {
      const organizationId = req.organizationId!;
      const cycleId = Number(req.params.id);
      const payload = req.body as CycleTransition;

      const [cycleRows] = await pool.execute<RowDataPacket[]>(
        `${CYCLE_SELECT} WHERE c.id = ? AND c.organization_id = ?`,
        [cycleId, organizationId]
      );
      const cycle = cycleRows[0];
      if (!cycle) return res.status(404).json({ error: 'Cycle not found' });

      const STATUS_MAP: Record<string, { from: string; to: string }> = {
        send: { from: 'DRAFT', to: 'PENDING_ORDER' },
        order: { from: 'PENDING_ORDER', to: 'RECEIVING' },
        // backward-compat: cycles that were previously left in ORDERED state
        receive_start: { from: 'ORDERED', to: 'RECEIVING' },
      };

      // 'reset' — deshace un pedido en curso y lo devuelve a DRAFT para poder
      // editarlo y reenviarlo. Permitido desde PENDING_ORDER (enviado por error)
      // o RECEIVING (marcado como pedido demasiado pronto). NO desde CLOSED: ahí
      // ya hay un recibo registrado y no se puede "deshacer" sin tocar histórico.
      // Los items y el to_buy quedan intactos — el punto es no perder el trabajo.
      //
      // Va ANTES del STATUS_MAP a propósito: 'reset' no está en ese mapa, así que
      // desestructurar { from, to } de undefined tiraría un TypeError.
      if (payload.action === 'reset') {
        if (cycle.status !== 'PENDING_ORDER' && cycle.status !== 'RECEIVING') {
          return res.status(400).json({ error: `Invalid transition: cycle is ${cycle.status}, expected PENDING_ORDER or RECEIVING` });
        }
        await pool.execute(
          `UPDATE supermercado_cycles
           SET stage_id = (SELECT id FROM supermercado_stages WHERE name = 'DRAFT' AND organization_id = ? LIMIT 1),
               status_changed_at = UTC_TIMESTAMP(), last_reminder_at = NULL, snoozed_until = NULL
           WHERE id = ? AND organization_id = ?`,
          [organizationId, cycleId, organizationId]
        );
        const [updated] = await pool.execute<RowDataPacket[]>(`${CYCLE_SELECT} WHERE c.id = ? AND c.organization_id = ?`, [cycleId, organizationId]);
        notifyStateChange('DRAFT', organizationId, cycleId).catch(err => logger.error('[WaliChat] notify error:', err));
        return res.json(toCamelCase(updated[0]));
      }

      if (payload.action !== 'confirm_receipt') {
        const { from, to } = STATUS_MAP[payload.action];
        if (cycle.status !== from) {
          return res.status(400).json({ error: `Invalid transition: cycle is ${cycle.status}, expected ${from}` });
        }
        await pool.execute(
          `UPDATE supermercado_cycles
           SET stage_id = (SELECT id FROM supermercado_stages WHERE name = ? AND organization_id = ? LIMIT 1),
               status_changed_at = UTC_TIMESTAMP(), last_reminder_at = NULL
           WHERE id = ? AND organization_id = ?`,
          [to, organizationId, cycleId, organizationId]
        );
        const [updated] = await pool.execute<RowDataPacket[]>(`${CYCLE_SELECT} WHERE c.id = ? AND c.organization_id = ?`, [cycleId, organizationId]);
        // Fire WhatsApp notification (non-blocking)
        notifyStateChange(to, organizationId, cycleId).catch(err => logger.error('[WaliChat] notify error:', err));
        return res.json(toCamelCase(updated[0]));
      }

      if (cycle.status !== 'RECEIVING') {
        return res.status(400).json({ error: `Invalid transition: cycle is ${cycle.status}, expected RECEIVING` });
      }

      const items = payload.items;
      const conn = await pool.getConnection();
      const pendingNames: string[] = [];
      let receiptId: number;
      try {
        await conn.beginTransaction();

        // 1. Close cycle
        await conn.execute(
          `UPDATE supermercado_cycles
           SET stage_id = (SELECT id FROM supermercado_stages WHERE name = 'CLOSED' AND organization_id = ? LIMIT 1),
               closed_at = UTC_TIMESTAMP(), status_changed_at = UTC_TIMESTAMP(), last_reminder_at = NULL
           WHERE id = ? AND organization_id = ?`,
          [organizationId, cycleId, organizationId]
        );

        // 2. Create receipt
        const [receiptResult] = await conn.execute<ResultSetHeader>(
          `INSERT INTO supermercado_receipts (cycle_id) VALUES (?)`,
          [cycleId]
        );
        receiptId = receiptResult.insertId;

        // 3. Save receipt items + update product.pending
        for (const item of items) {
          // Get requested_quantity from cycle_items
          const [ciRows] = await conn.execute<RowDataPacket[]>(
            `SELECT requested_quantity FROM supermercado_cycle_items WHERE cycle_id = ? AND product_id = ?`,
            [cycleId, item.productId]
          );
          const requestedQty = ciRows[0]?.requested_quantity ?? 0;

          await conn.execute(
            `INSERT INTO supermercado_receipt_items (receipt_id, product_id, requested_quantity, received_quantity) VALUES (?, ?, ?, ?)`,
            [receiptId, item.productId, requestedQty, item.receivedQuantity]
          );

          // Update pending flag: not received → pending=1, received → pending=0
          // item.productId is client-supplied — scope the update to this org's products.
          const newPending = item.receivedQuantity === 0 ? 1 : 0;
          await conn.execute(
            `UPDATE supermercado_products SET pending = ? WHERE id = ? AND organization_id = ?`,
            [newPending, item.productId, organizationId]
          );

          // Collect names of items not received
          if (item.receivedQuantity === 0) {
            const [pRows] = await conn.execute<RowDataPacket[]>(
              `SELECT name FROM supermercado_products WHERE id = ? AND organization_id = ?`,
              [item.productId, organizationId]
            );
            const pName = (pRows as Array<{ name: string }>)[0]?.name;
            if (pName) pendingNames.push(pName);
          }
        }

        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }

      // 4. Create new DRAFT cycle
      const newCycle = await createDraftCycle(organizationId);
      // Fire WhatsApp notification for CLOSED (non-blocking)
      notifyStateChange('CLOSED', organizationId, cycleId).catch(err => logger.error('[WaliChat] notify error:', err));
      // If any items were not received, notify the group (non-blocking)
      if (pendingNames.length > 0) {
        notifyPendingItems(pendingNames, organizationId).catch(err => logger.error('[WaliChat] pending notify error:', err));
      }
      return res.json({ closedCycleId: cycleId, newCycle });
    } catch (error) {
      logger.error('Error in supermercado transition:', error);
      res.status(500).json({ error: 'Failed to transition cycle' });
    }
  }
);

// ─────────────────────────────────────────────
// GET /api/supermercado/cycles?status=&limit=&offset=  — ciclos (admin)
// status: 'active' (todo lo que no está CLOSED) o un CycleStatus exacto
// ─────────────────────────────────────────────
const CYCLE_STATUSES = new Set(['DRAFT', 'PENDING_ORDER', 'ORDERED', 'RECEIVING', 'CLOSED']);
const CYCLES_DEFAULT_LIMIT = 50;
const CYCLES_MAX_LIMIT = 200;

router.get('/cycles', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const { status, limit, offset } = req.query as Record<string, string | undefined>;

    const where = ['c.organization_id = ?'];
    const params: (string | number)[] = [organizationId];

    if (status !== undefined && status !== 'all') {
      if (status === 'active') {
        where.push("c.status <> 'CLOSED'");
      } else if (CYCLE_STATUSES.has(status)) {
        where.push('c.status = ?');
        params.push(status);
      } else {
        return res.status(400).json({ error: `Invalid status: ${status}` });
      }
    }

    const parsedLimit = limit === undefined ? CYCLES_DEFAULT_LIMIT : parseInt(limit, 10);
    if (isNaN(parsedLimit) || parsedLimit < 1 || parsedLimit > CYCLES_MAX_LIMIT) {
      return res.status(400).json({ error: `limit must be between 1 and ${CYCLES_MAX_LIMIT}` });
    }
    const parsedOffset = offset === undefined ? 0 : parseInt(offset, 10);
    if (isNaN(parsedOffset) || parsedOffset < 0) {
      return res.status(400).json({ error: 'offset must be >= 0' });
    }

    const [rows] = await pool.execute<RowDataPacket[]>(
      `${CYCLE_SELECT} WHERE ${where.join(' AND ')} ORDER BY c.id DESC LIMIT ? OFFSET ?`,
      [...params, parsedLimit, parsedOffset]
    );
    res.json(batchToCamelCase(rows));
  } catch (error) {
    logger.error('Error fetching supermercado cycles:', error);
    res.status(500).json({ error: 'Failed to fetch cycles' });
  }
});

// ─────────────────────────────────────────────
// POST /api/supermercado/cycle/:id/snooze
// Body: { minutes: number }  (minutes = 0 → clear snooze)
// ─────────────────────────────────────────────
router.post(
  '/cycle/:id/snooze',
  validateParams(cycleIdParam),
  validateBody(cycleSnooze),
  async (req: Request, res: Response) => {
    try {
      const organizationId = req.organizationId!;
      const cycleId = Number(req.params.id);
      const { minutes } = req.body as { minutes: number };

      // Fetch cycle to get current status
      const [cycleRows] = await pool.execute<RowDataPacket[]>(
        `${CYCLE_SELECT} WHERE c.id = ? AND c.organization_id = ?`,
        [cycleId, organizationId]
      );
      const cycle = cycleRows[0];
      if (!cycle) return res.status(404).json({ error: 'Cycle not found' });

      if (minutes === 0) {
        // Clear snooze
        await pool.execute(
          `UPDATE supermercado_cycles SET snoozed_until = NULL WHERE id = ? AND organization_id = ?`,
          [cycleId, organizationId]
        );
      } else {
        await pool.execute(
          `UPDATE supermercado_cycles SET snoozed_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE) WHERE id = ? AND organization_id = ?`,
          [minutes, cycleId, organizationId]
        );
        // Notify the WhatsApp group (non-blocking)
        const snoozedUntil = new Date(Date.now() + minutes * 60_000);
        notifySnooze(cycle.status, organizationId, cycleId, snoozedUntil)
          .catch(err => logger.error('[Snooze] notify error:', err));
      }

      const [rows] = await pool.execute<RowDataPacket[]>(`${CYCLE_SELECT} WHERE c.id = ? AND c.organization_id = ?`, [cycleId, organizationId]);
      res.json(toCamelCase(rows[0]));
    } catch (error) {
      logger.error('Error snoozing cycle:', error);
      res.status(500).json({ error: 'Failed to snooze cycle' });
    }
  }
);

// ─────────────────────────────────────────────
// GET /api/supermercado/sections  — todas las secciones
// ─────────────────────────────────────────────
router.get('/sections', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT * FROM supermercado_sections WHERE organization_id = ? ORDER BY sort_order`,
      [organizationId]
    );
    res.json(batchToCamelCase(rows));
  } catch (error) {
    logger.error('Error fetching sections:', error);
    res.status(500).json({ error: 'Failed to fetch sections' });
  }
});

// ─────────────────────────────────────────────
// POST /api/supermercado/products  — crear producto genérico
// ─────────────────────────────────────────────
router.post('/products', validateBody(productCreate), async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const {
      sectionId,
      name,
      active,
      sortOrder,
      defaultQuantity,
      frequencyDays,
      pending,
      preferredVariantId,
    } = req.body as ProductCreate;

    // Verify the section belongs to this org before attaching a product to it.
    const [sectionRows] = await pool.execute<RowDataPacket[]>(
      `SELECT id FROM supermercado_sections WHERE id = ? AND organization_id = ?`,
      [sectionId, organizationId]
    );
    if (sectionRows.length === 0) {
      return res.status(400).json({ error: 'Invalid sectionId' });
    }

    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO supermercado_products
        (section_id, name, active, sort_order, default_quantity, frequency_days, pending, preferred_variant_id, organization_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [sectionId, name, active ? 1 : 0, sortOrder, defaultQuantity,
       frequencyDays, pending ? 1 : 0, preferredVariantId, organizationId]
    );

    const [rows] = await pool.execute<RowDataPacket[]>(PRODUCT_WITH_SECTION_SELECT, [result.insertId, organizationId]);
    res.status(201).json(toCamelCase(rows[0]));
  } catch (error) {
    logger.error('Error creating product:', error);
    res.status(500).json({ error: 'Failed to create product' });
  }
});

// ─────────────────────────────────────────────
// PUT /api/supermercado/products/:id  — actualizar producto
// ─────────────────────────────────────────────
router.put(
  '/products/:id',
  validateParams(productIdParam),
  validateBody(productUpdate),
  async (req: Request, res: Response) => {
    try {
      const organizationId = req.organizationId!;
      const id = Number(req.params.id);
      const body = req.body as ProductUpdate;

      if (body.sectionId !== undefined) {
        const [sectionRows] = await pool.execute<RowDataPacket[]>(
          `SELECT id FROM supermercado_sections WHERE id = ? AND organization_id = ?`,
          [body.sectionId, organizationId]
        );
        if (sectionRows.length === 0) {
          return res.status(400).json({ error: 'Invalid sectionId' });
        }
      }

      const sets: string[] = [];
      const vals: SqlParam[] = [];

      if (body.sectionId !== undefined)          { sets.push('section_id = ?');           vals.push(body.sectionId); }
      if (body.name !== undefined)               { sets.push('name = ?');                 vals.push(body.name); }
      if (body.active !== undefined)             { sets.push('active = ?');               vals.push(body.active ? 1 : 0); }
      if (body.sortOrder !== undefined)          { sets.push('sort_order = ?');           vals.push(body.sortOrder); }
      if (body.defaultQuantity !== undefined)    { sets.push('default_quantity = ?');     vals.push(body.defaultQuantity); }
      if (body.frequencyDays !== undefined)      { sets.push('frequency_days = ?');       vals.push(body.frequencyDays); }
      if (body.pending !== undefined)            { sets.push('pending = ?');              vals.push(body.pending ? 1 : 0); }
      if (body.preferredVariantId !== undefined) { sets.push('preferred_variant_id = ?'); vals.push(body.preferredVariantId); }

      vals.push(id, organizationId);
      await pool.execute(`UPDATE supermercado_products SET ${sets.join(', ')} WHERE id = ? AND organization_id = ?`, vals);

      const [rows] = await pool.execute<RowDataPacket[]>(PRODUCT_WITH_SECTION_SELECT, [id, organizationId]);
      const updated = rows[0];
      if (!updated) return res.status(404).json({ error: 'Product not found' });
      res.json(toCamelCase(updated));
    } catch (error) {
      logger.error('Error updating product:', error);
      res.status(500).json({ error: 'Failed to update product' });
    }
  }
);

// ─────────────────────────────────────────────
// GET /api/supermercado/analytics  — estadísticas de pedidos para análisis predictivo
// ─────────────────────────────────────────────
router.get('/analytics', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;

    // 1. Product-level stats (ahora agregado a nivel de producto genérico)
    // ri/r/c are child tables joined transitively via p.id (globally-unique
    // product ids), so restricting p.organization_id is sufficient scoping.
    const [productRows] = await pool.execute<RowDataPacket[]>(
      `SELECT
         p.id,
         p.name,
         p.active,
         p.pending,
         p.frequency_days,
         p.default_quantity,
         p.preferred_variant_id,
         s.name AS section_name,
         s.sort_order AS section_sort_order,
         COUNT(ri.id)                                                 AS order_count,
         COALESCE(SUM(ri.requested_quantity), 0)                      AS total_requested,
         COALESCE(SUM(ri.received_quantity), 0)                       AS total_received,
         COALESCE(AVG(ri.requested_quantity), 0)                      AS avg_requested,
         COALESCE(AVG(ri.received_quantity), 0)                       AS avg_received,
         ROUND(
           CASE WHEN SUM(ri.requested_quantity) = 0 THEN NULL
                ELSE SUM(ri.received_quantity) * 100.0 / SUM(ri.requested_quantity)
           END, 1)                                                    AS fulfillment_rate,
         MAX(c.closed_at)                                             AS last_order_date,
         MIN(c.closed_at)                                             AS first_order_date
       FROM supermercado_products p
       JOIN supermercado_sections s ON p.section_id = s.id
       LEFT JOIN supermercado_receipt_items ri ON ri.product_id = p.id
       LEFT JOIN supermercado_receipts r ON ri.receipt_id = r.id
       LEFT JOIN supermercado_cycles c ON r.cycle_id = c.id AND c.closed_at IS NOT NULL
       WHERE p.active = 1 AND p.organization_id = ?
       GROUP BY p.id, p.name, p.active, p.pending, p.frequency_days,
                p.default_quantity, p.preferred_variant_id,
                s.name, s.sort_order
       ORDER BY s.sort_order, order_count DESC, p.sort_order`,
      [organizationId]
    );

    // 2. Cycle-level stats (closed cycles only)
    const [cycleRows] = await pool.execute<RowDataPacket[]>(
      `SELECT
         c.id,
         c.created_at,
         c.closed_at,
         TIMESTAMPDIFF(HOUR, c.created_at, c.closed_at)              AS duration_hours,
         COUNT(ri.id)                                                 AS items_count,
         COALESCE(SUM(ri.requested_quantity), 0)                      AS total_requested,
         COALESCE(SUM(ri.received_quantity), 0)                       AS total_received,
         ROUND(
           CASE WHEN SUM(ri.requested_quantity) = 0 THEN NULL
                ELSE SUM(ri.received_quantity) * 100.0 / SUM(ri.requested_quantity)
           END, 1)                                                    AS fulfillment_rate,
         SUM(CASE WHEN ri.received_quantity = 0 THEN 1 ELSE 0 END)   AS missing_items
       FROM supermercado_cycles c
       JOIN supermercado_receipts r ON r.cycle_id = c.id
       JOIN supermercado_receipt_items ri ON ri.receipt_id = r.id
       WHERE c.closed_at IS NOT NULL AND c.organization_id = ?
       GROUP BY c.id, c.created_at, c.closed_at
       ORDER BY c.id DESC
       LIMIT 50`,
      [organizationId]
    );

    // 3. Gap analysis per product (days between consecutive orders)
    const [gapRows] = await pool.execute<RowDataPacket[]>(
      `SELECT
         ri.product_id,
         c.closed_at,
         LAG(c.closed_at) OVER (PARTITION BY ri.product_id ORDER BY c.closed_at) AS prev_closed_at
       FROM supermercado_receipt_items ri
       JOIN supermercado_receipts r ON ri.receipt_id = r.id
       JOIN supermercado_cycles c ON r.cycle_id = c.id
       WHERE c.closed_at IS NOT NULL AND c.organization_id = ?`,
      [organizationId]
    );

    // Compute avg gap per product in JS
    const gapMap: Record<number, number[]> = {};
    for (const row of gapRows) {
      if (row.prev_closed_at && row.closed_at) {
        const days = Math.round(
          (new Date(row.closed_at).getTime() - new Date(row.prev_closed_at).getTime()) / 86400000
        );
        if (days >= 0) {
          if (!gapMap[row.product_id]) gapMap[row.product_id] = [];
          gapMap[row.product_id].push(days);
        }
      }
    }
    const avgGap: Record<number, number> = {};
    for (const [pid, gaps] of Object.entries(gapMap)) {
      avgGap[Number(pid)] = Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length);
    }

    // Attach avg gap to product rows
    const products = productRows.map(p => toCamelCase<Record<string, unknown>>({
      ...p,
      avg_gap_days: avgGap[p.id] ?? null,
    }));

    // 4. Summary
    const rawCycles = cycleRows;
    const closedCycles = rawCycles.length;
    const avgFulfillment = closedCycles > 0
      ? Math.round(rawCycles.reduce((acc, c) => acc + (c.fulfillment_rate ?? 0), 0) / closedCycles)
      : null;
    const avgDurationHours = closedCycles > 0
      ? Math.round(rawCycles.reduce((acc, c) => acc + (c.duration_hours ?? 0), 0) / closedCycles)
      : null;

    res.json({
      products,
      cycles: batchToCamelCase(rawCycles),
      summary: { closedCycles, avgFulfillmentRate: avgFulfillment, avgDurationHours },
    });
  } catch (error) {
    logger.error('Error fetching analytics:', error);
    res.status(500).json({ error: 'Failed to fetch analytics' });
  }
});

// ─────────────────────────────────────────────
// GET /api/supermercado/products/:id/history  — historial de pedidos de un producto
// ─────────────────────────────────────────────
router.get('/products/:id/history', validateParams(productIdParam), async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const id = Number(req.params.id);

    // Verify the product belongs to this org before returning its history.
    const [productRows] = await pool.execute<RowDataPacket[]>(
      `SELECT id FROM supermercado_products WHERE id = ? AND organization_id = ?`,
      [id, organizationId]
    );
    if (productRows.length === 0) return res.status(404).json({ error: 'Product not found' });

    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT
         ri.requested_quantity,
         ri.received_quantity,
         r.id          AS receipt_id,
         c.id          AS cycle_id,
         c.closed_at
       FROM supermercado_receipt_items ri
       JOIN supermercado_receipts r ON ri.receipt_id = r.id
       JOIN supermercado_cycles   c ON r.cycle_id    = c.id
       WHERE ri.product_id = ? AND c.organization_id = ?
       ORDER BY c.closed_at DESC
       LIMIT 30`,
      [id, organizationId]
    );
    res.json(batchToCamelCase(rows));
  } catch (error) {
    logger.error('Error fetching product history:', error);
    res.status(500).json({ error: 'Failed to fetch product history' });
  }
});

// ─────────────────────────────────────────────
// DELETE /api/supermercado/products/:id  — desactivar producto (soft-delete)
// ─────────────────────────────────────────────
router.delete('/products/:id', validateParams(productIdParam), async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const id = Number(req.params.id);

    const [existing] = await pool.execute<RowDataPacket[]>(
      `SELECT id FROM supermercado_products WHERE id = ? AND organization_id = ?`,
      [id, organizationId]
    );
    if (existing.length === 0) return res.status(404).json({ error: 'Product not found' });

    await pool.execute(`UPDATE supermercado_products SET active = 0 WHERE id = ? AND organization_id = ?`, [id, organizationId]);
    res.status(204).end();
  } catch (error) {
    logger.error('Error deleting product:', error);
    res.status(500).json({ error: 'Failed to delete product' });
  }
});

export default router;
