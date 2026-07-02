/**
 * Supermercado Routes
 * Módulo de gestión de lista de compras con ciclos por estado.
 *
 * Estados: DRAFT → PENDING_ORDER → RECEIVING → CLOSED (→ nuevo DRAFT)
 */
import { Router, Request, Response } from 'express';
import { pool } from '../services/mysql.js';
import { notifyStateChange, notifyPendingItems, notifySnooze } from '../services/waliChat.js';
import { DEFAULT_ORGANIZATION_ID } from '../services/database.js';

const router = Router();

// ─────────────────────────────────────────────
// SQL helpers
// ─────────────────────────────────────────────

/** Shared SELECT fragment: JOIN stages so every result has `status` (stage name) + `stage_display_name` */
const CYCLE_SELECT = `SELECT c.*, st.name AS status, st.display_name AS stage_display_name
  FROM supermercado_cycles c
  JOIN supermercado_stages st ON c.stage_id = st.id AND st.organization_id = c.organization_id`;

async function getActiveCycle(organizationId: string): Promise<any | null> {
  const [rows] = await pool.execute(
    `${CYCLE_SELECT} WHERE c.organization_id = ? AND st.name != 'CLOSED' ORDER BY c.id DESC LIMIT 1`,
    [organizationId]
  );
  const list = rows as any[];
  return list.length > 0 ? list[0] : null;
}

async function getPendingProductIds(organizationId: string): Promise<number[]> {
  const [rows] = await pool.execute(
    `SELECT id FROM supermercado_products WHERE pending = 1 AND active = 1 AND organization_id = ?`,
    [organizationId]
  );
  return (rows as any[]).map(r => r.id);
}

async function createDraftCycle(organizationId: string): Promise<any> {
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
  return (rows as any[])[0];
}

// ─────────────────────────────────────────────
// GET /api/supermercado/cycle  — ciclo activo (o crear DRAFT)
// ─────────────────────────────────────────────
router.get('/cycle', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    let cycle = await getActiveCycle(organizationId);
    if (!cycle) {
      cycle = await createDraftCycle(organizationId);
    }
    res.json(cycle);
  } catch (error) {
    console.error('Error fetching supermercado cycle:', error);
    res.status(500).json({ error: 'Failed to fetch cycle' });
  }
});

// ─────────────────────────────────────────────
// GET /api/supermercado/products  — todos los productos con sección
// ─────────────────────────────────────────────
router.get('/products', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const [rows] = await pool.execute(
      `SELECT p.*, s.name AS section_name, s.sort_order AS section_sort_order
       FROM supermercado_products p
       JOIN supermercado_sections s ON p.section_id = s.id AND s.organization_id = p.organization_id
       WHERE p.active = 1 AND p.organization_id = ?
       ORDER BY s.sort_order, p.sort_order`,
      [organizationId]
    );
    res.json(rows);
  } catch (error) {
    console.error('Error fetching supermercado products:', error);
    res.status(500).json({ error: 'Failed to fetch products' });
  }
});

// ─────────────────────────────────────────────
// GET /api/supermercado/cycle/:id/items  — ítems de un ciclo
// ─────────────────────────────────────────────
router.get('/cycle/:id/items', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const cycleId = parseInt(req.params.id, 10);
    if (isNaN(cycleId)) return res.status(400).json({ error: 'Invalid cycle id' });

    // supermercado_cycle_items has no organization_id of its own — verify the
    // parent cycle belongs to this org before returning its items.
    const [cycleRows] = await pool.execute(
      `SELECT id FROM supermercado_cycles WHERE id = ? AND organization_id = ?`,
      [cycleId, organizationId]
    );
    if ((cycleRows as any[]).length === 0) return res.status(404).json({ error: 'Cycle not found' });

    const [rows] = await pool.execute(
      `SELECT ci.*, p.name AS product_name, p.default_quantity,
              p.preferred_store, p.max_price,
              s.name AS section_name, s.sort_order AS section_sort_order, p.sort_order AS product_sort_order
       FROM supermercado_cycle_items ci
       JOIN supermercado_products p ON ci.product_id = p.id AND p.organization_id = ?
       JOIN supermercado_sections s ON p.section_id = s.id
       WHERE ci.cycle_id = ?
       ORDER BY s.sort_order, p.sort_order`,
      [organizationId, cycleId]
    );
    res.json(rows);
  } catch (error) {
    console.error('Error fetching cycle items:', error);
    res.status(500).json({ error: 'Failed to fetch cycle items' });
  }
});

// ─────────────────────────────────────────────
// PUT /api/supermercado/cycle/:id/items  — actualizar to_buy / requested_quantity
// Body: [{ product_id, to_buy, requested_quantity }]
// ─────────────────────────────────────────────
router.put('/cycle/:id/items', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const cycleId = parseInt(req.params.id, 10);
    if (isNaN(cycleId)) return res.status(400).json({ error: 'Invalid cycle id' });

    // Verify the cycle belongs to this org before mutating its items.
    const [cycleRows] = await pool.execute(
      `SELECT id FROM supermercado_cycles WHERE id = ? AND organization_id = ?`,
      [cycleId, organizationId]
    );
    if ((cycleRows as any[]).length === 0) return res.status(404).json({ error: 'Cycle not found' });

    const updates: Array<{ product_id: number; to_buy?: number; requested_quantity?: number }> = req.body;
    if (!Array.isArray(updates) || updates.length === 0) {
      return res.status(400).json({ error: 'Body must be a non-empty array' });
    }

    for (const upd of updates) {
      const sets: string[] = [];
      const vals: any[] = [];
      if (upd.to_buy !== undefined) { sets.push('to_buy = ?'); vals.push(upd.to_buy ? 1 : 0); }
      if (upd.requested_quantity !== undefined) { sets.push('requested_quantity = ?'); vals.push(upd.requested_quantity); }
      if (sets.length === 0) continue;
      vals.push(cycleId, upd.product_id);
      await pool.execute(
        `UPDATE supermercado_cycle_items SET ${sets.join(', ')} WHERE cycle_id = ? AND product_id = ?`,
        vals
      );
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Error updating cycle items:', error);
    res.status(500).json({ error: 'Failed to update cycle items' });
  }
});

// ─────────────────────────────────────────────
// POST /api/supermercado/cycle/:id/transition
// Body: { action: 'send' | 'order' | 'receive_start' | 'confirm_receipt' }
// confirm_receipt also requires: { items: [{ product_id, received_quantity }] }
// ─────────────────────────────────────────────
router.post('/cycle/:id/transition', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const cycleId = parseInt(req.params.id, 10);
    if (isNaN(cycleId)) return res.status(400).json({ error: 'Invalid cycle id' });

    const { action, items } = req.body as {
      action: string;
      items?: Array<{ product_id: number; received_quantity: number }>;
    };

    const [cycleRows] = await pool.execute(
      `${CYCLE_SELECT} WHERE c.id = ? AND c.organization_id = ?`,
      [cycleId, organizationId]
    );
    const cycle = (cycleRows as any[])[0];
    if (!cycle) return res.status(404).json({ error: 'Cycle not found' });

    const STATUS_MAP: Record<string, { from: string; to: string }> = {
      send: { from: 'DRAFT', to: 'PENDING_ORDER' },
      order: { from: 'PENDING_ORDER', to: 'RECEIVING' },
      // backward-compat: cycles that were previously left in ORDERED state
      receive_start: { from: 'ORDERED', to: 'RECEIVING' },
    };

    if (action in STATUS_MAP) {
      const { from, to } = STATUS_MAP[action];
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
      const [updated] = await pool.execute(`${CYCLE_SELECT} WHERE c.id = ? AND c.organization_id = ?`, [cycleId, organizationId]);
      // Fire WhatsApp notification (non-blocking)
      notifyStateChange(to, cycleId).catch(err => console.error('[WaliChat] notify error:', err));
      return res.json((updated as any[])[0]);
    }

    if (action === 'confirm_receipt') {
      if (cycle.status !== 'RECEIVING') {
        return res.status(400).json({ error: `Invalid transition: cycle is ${cycle.status}, expected RECEIVING` });
      }
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'items required for confirm_receipt' });
      }

      // 1. Close cycle
      await pool.execute(
        `UPDATE supermercado_cycles
         SET stage_id = (SELECT id FROM supermercado_stages WHERE name = 'CLOSED' AND organization_id = ? LIMIT 1),
             closed_at = UTC_TIMESTAMP(), status_changed_at = UTC_TIMESTAMP(), last_reminder_at = NULL
         WHERE id = ? AND organization_id = ?`,
        [organizationId, cycleId, organizationId]
      );

      // 2. Create receipt
      const [receiptResult] = await pool.execute(
        `INSERT INTO supermercado_receipts (cycle_id) VALUES (?)`,
        [cycleId]
      ) as any[];
      const receiptId: number = receiptResult.insertId;

      // 3. Save receipt items + update product.pending
      const pendingNames: string[] = [];
      for (const item of items) {
        // Get requested_quantity from cycle_items
        const [ciRows] = await pool.execute(
          `SELECT requested_quantity FROM supermercado_cycle_items WHERE cycle_id = ? AND product_id = ?`,
          [cycleId, item.product_id]
        );
        const requestedQty = (ciRows as any[])[0]?.requested_quantity ?? 0;

        await pool.execute(
          `INSERT INTO supermercado_receipt_items (receipt_id, product_id, requested_quantity, received_quantity) VALUES (?, ?, ?, ?)`,
          [receiptId, item.product_id, requestedQty, item.received_quantity]
        );

        // Update pending flag: not received → pending=1, received → pending=0
        // item.product_id is client-supplied — scope the update to this org's products.
        const newPending = item.received_quantity === 0 ? 1 : 0;
        await pool.execute(
          `UPDATE supermercado_products SET pending = ? WHERE id = ? AND organization_id = ?`,
          [newPending, item.product_id, organizationId]
        );

        // Collect names of items not received
        if (item.received_quantity === 0) {
          const [pRows] = await pool.execute(
            `SELECT name FROM supermercado_products WHERE id = ? AND organization_id = ?`,
            [item.product_id, organizationId]
          );
          const pName = (pRows as Array<{ name: string }>)[0]?.name;
          if (pName) pendingNames.push(pName);
        }
      }

      // 4. Create new DRAFT cycle
      const newCycle = await createDraftCycle(organizationId);
      // Fire WhatsApp notification for CLOSED (non-blocking)
      notifyStateChange('CLOSED', cycleId).catch(err => console.error('[WaliChat] notify error:', err));
      // If any items were not received, notify the group (non-blocking)
      if (pendingNames.length > 0) {
        notifyPendingItems(pendingNames).catch(err => console.error('[WaliChat] pending notify error:', err));
      }
      return res.json({ closed_cycle_id: cycleId, new_cycle: newCycle });
    }

    return res.status(400).json({ error: `Unknown action: ${action}` });
  } catch (error) {
    console.error('Error in supermercado transition:', error);
    res.status(500).json({ error: 'Failed to transition cycle' });
  }
});

// ─────────────────────────────────────────────
// GET /api/supermercado/cycles  — todos los ciclos (admin)
// ─────────────────────────────────────────────
router.get('/cycles', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const [rows] = await pool.execute(
      `${CYCLE_SELECT} WHERE c.organization_id = ? ORDER BY c.id DESC LIMIT 50`,
      [organizationId]
    );
    res.json(rows);
  } catch (error) {
    console.error('Error fetching supermercado cycles:', error);
    res.status(500).json({ error: 'Failed to fetch cycles' });
  }
});

// ─────────────────────────────────────────────
// POST /api/supermercado/cycle/:id/snooze
// Body: { minutes: number }  (minutes = 0 → clear snooze)
// ─────────────────────────────────────────────
router.post('/cycle/:id/snooze', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const cycleId = parseInt(req.params.id, 10);
    if (isNaN(cycleId)) return res.status(400).json({ error: 'Invalid cycle id' });

    const { minutes } = req.body as { minutes?: number };
    if (minutes === undefined || typeof minutes !== 'number' || minutes < 0) {
      return res.status(400).json({ error: 'Body must include minutes (number >= 0)' });
    }

    // Fetch cycle to get current status
    const [cycleRows] = await pool.execute(
      `${CYCLE_SELECT} WHERE c.id = ? AND c.organization_id = ?`,
      [cycleId, organizationId]
    );
    const cycle = (cycleRows as any[])[0];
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
      notifySnooze(cycle.status, cycleId, snoozedUntil)
        .catch(err => console.error('[Snooze] notify error:', err));
    }

    const [rows] = await pool.execute(`${CYCLE_SELECT} WHERE c.id = ? AND c.organization_id = ?`, [cycleId, organizationId]);
    res.json((rows as any[])[0]);
  } catch (error) {
    console.error('Error snoozing cycle:', error);
    res.status(500).json({ error: 'Failed to snooze cycle' });
  }
});

// ─────────────────────────────────────────────
// GET /api/supermercado/sections  — todas las secciones
// ─────────────────────────────────────────────
router.get('/sections', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const [rows] = await pool.execute(
      `SELECT * FROM supermercado_sections WHERE organization_id = ? ORDER BY sort_order`,
      [organizationId]
    );
    res.json(rows);
  } catch (error) {
    console.error('Error fetching sections:', error);
    res.status(500).json({ error: 'Failed to fetch sections' });
  }
});

// ─────────────────────────────────────────────
// ─────────────────────────────────────────────
// GET /api/supermercado/products/by-barcode/:code  — lookup por código de barra
// ─────────────────────────────────────────────
router.get('/products/by-barcode/:code', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const code = req.params.code?.trim();
    if (!code) return res.status(400).json({ error: 'code is required' });

    // Buscar en variants (barcode ahora es VARCHAR en variants, no JSON en products)
    const [rows] = await pool.execute(
      `SELECT spv.*, sp.name AS product_name, s.name AS section_name, sp.section_id
       FROM supermercado_product_variants spv
       JOIN supermercado_products sp ON sp.id = spv.product_id
       JOIN supermercado_sections s ON s.id = sp.section_id
       WHERE spv.barcode = ? AND spv.active = 1 AND sp.active = 1 AND spv.organization_id = ?
       LIMIT 1`,
      [code, organizationId]
    );
    const variant = (rows as any[])[0];
    if (!variant) return res.status(404).json({ found: false });
    res.json({ found: true, variant });
  } catch (error) {
    console.error('Error lookup by barcode:', error);
    res.status(500).json({ error: 'Failed to lookup barcode' });
  }
});

// GET /api/supermercado/products/all  — todos los productos (incl. inactivos)
// ─────────────────────────────────────────────
router.get('/products/all', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const [rows] = await pool.execute(
      `SELECT p.*, s.name AS section_name, s.sort_order AS section_sort_order
       FROM supermercado_products p
       JOIN supermercado_sections s ON p.section_id = s.id       WHERE p.active = 1 AND p.organization_id = ?       ORDER BY s.sort_order, p.sort_order, p.name`,
      [organizationId]
    );
    res.json(rows);
  } catch (error) {
    console.error('Error fetching all products:', error);
    res.status(500).json({ error: 'Failed to fetch products' });
  }
});

// ─────────────────────────────────────────────
// POST /api/supermercado/products  — crear producto genérico
// ─────────────────────────────────────────────
router.post('/products', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const {
      section_id,
      name,
      active = 1,
      sort_order = 0,
      default_quantity = 1,
      frequency_days = null,
      pending = 0,
      preferred_variant_id = null,
    } = req.body;

    if (!section_id || !name?.trim()) {
      return res.status(400).json({ error: 'section_id and name are required' });
    }

    // Verify the section belongs to this org before attaching a product to it.
    const [sectionRows] = await pool.execute(
      `SELECT id FROM supermercado_sections WHERE id = ? AND organization_id = ?`,
      [section_id, organizationId]
    );
    if ((sectionRows as any[]).length === 0) {
      return res.status(400).json({ error: 'Invalid section_id' });
    }

    const [result] = await pool.execute(
      `INSERT INTO supermercado_products
        (section_id, name, active, sort_order, default_quantity, frequency_days, pending, preferred_variant_id, organization_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [section_id, name.trim(), active ? 1 : 0, sort_order, default_quantity,
       frequency_days ?? null, pending ? 1 : 0, preferred_variant_id ?? null, organizationId]
    ) as any[];

    const [rows] = await pool.execute(
      `SELECT p.*, s.name AS section_name FROM supermercado_products p
       JOIN supermercado_sections s ON p.section_id = s.id WHERE p.id = ? AND p.organization_id = ?`,
      [result.insertId, organizationId]
    );
    res.status(201).json((rows as any[])[0]);
  } catch (error) {
    console.error('Error creating product:', error);
    res.status(500).json({ error: 'Failed to create product' });
  }
});

// ─────────────────────────────────────────────
// PUT /api/supermercado/products/:id  — actualizar producto
// ─────────────────────────────────────────────
router.put('/products/:id', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid product id' });

    const {
      section_id,
      name,
      active,
      sort_order,
      default_quantity,
      frequency_days,
      pending,
    } = req.body;

    if (section_id !== undefined) {
      const [sectionRows] = await pool.execute(
        `SELECT id FROM supermercado_sections WHERE id = ? AND organization_id = ?`,
        [section_id, organizationId]
      );
      if ((sectionRows as any[]).length === 0) {
        return res.status(400).json({ error: 'Invalid section_id' });
      }
    }

    const sets: string[] = [];
    const vals: any[] = [];

    if (section_id !== undefined)         { sets.push('section_id = ?');         vals.push(section_id); }
    if (name !== undefined)               { sets.push('name = ?');               vals.push(name.trim()); }
    if (active !== undefined)             { sets.push('active = ?');             vals.push(active ? 1 : 0); }
    if (sort_order !== undefined)         { sets.push('sort_order = ?');         vals.push(sort_order); }
    if (default_quantity !== undefined)   { sets.push('default_quantity = ?');   vals.push(default_quantity); }
    if (frequency_days !== undefined)     { sets.push('frequency_days = ?');     vals.push(frequency_days ?? null); }
    if (pending !== undefined)            { sets.push('pending = ?');            vals.push(pending ? 1 : 0); }
    if (req.body.preferred_variant_id !== undefined) {
      sets.push('preferred_variant_id = ?');
      vals.push(req.body.preferred_variant_id ?? null);
    }

    if (sets.length === 0) return res.status(400).json({ error: 'No fields to update' });

    vals.push(id, organizationId);
    await pool.execute(`UPDATE supermercado_products SET ${sets.join(', ')} WHERE id = ? AND organization_id = ?`, vals);

    const [rows] = await pool.execute(
      `SELECT p.*, s.name AS section_name FROM supermercado_products p
       JOIN supermercado_sections s ON p.section_id = s.id WHERE p.id = ? AND p.organization_id = ?`,
      [id, organizationId]
    );
    const updated = (rows as any[])[0];
    if (!updated) return res.status(404).json({ error: 'Product not found' });
    res.json(updated);
  } catch (error) {
    console.error('Error updating product:', error);
    res.status(500).json({ error: 'Failed to update product' });
  }
});

// ─────────────────────────────────────────────
// GET /api/supermercado/analytics  — estadísticas de pedidos para análisis predictivo
// ─────────────────────────────────────────────
router.get('/analytics', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;

    // 1. Product-level stats (ahora agregado a nivel de producto genérico)
    // ri/r/c are child tables joined transitively via p.id (globally-unique
    // product ids), so restricting p.organization_id is sufficient scoping.
    const [productRows] = await pool.execute(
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
    const [cycleRows] = await pool.execute(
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
    const [gapRows] = await pool.execute(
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
    for (const row of gapRows as any[]) {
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
    const products = (productRows as any[]).map(p => ({
      ...p,
      avg_gap_days: avgGap[p.id] ?? null,
    }));

    // 4. Summary
    const cycles = cycleRows as any[];
    const closedCycles = cycles.length;
    const avgFulfillment = closedCycles > 0
      ? Math.round(cycles.reduce((acc, c) => acc + (c.fulfillment_rate ?? 0), 0) / closedCycles)
      : null;
    const avgDurationHours = closedCycles > 0
      ? Math.round(cycles.reduce((acc, c) => acc + (c.duration_hours ?? 0), 0) / closedCycles)
      : null;

    res.json({ products, cycles, summary: { closed_cycles: closedCycles, avg_fulfillment_rate: avgFulfillment, avg_duration_hours: avgDurationHours } });
  } catch (error) {
    console.error('Error fetching analytics:', error);
    res.status(500).json({ error: 'Failed to fetch analytics' });
  }
});

// ─────────────────────────────────────────────
// GET /api/supermercado/products/:id/history  — historial de pedidos de un producto
// ─────────────────────────────────────────────
router.get('/products/:id/history', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid product id' });

    // Verify the product belongs to this org before returning its history.
    const [productRows] = await pool.execute(
      `SELECT id FROM supermercado_products WHERE id = ? AND organization_id = ?`,
      [id, organizationId]
    );
    if ((productRows as any[]).length === 0) return res.status(404).json({ error: 'Product not found' });

    const [rows] = await pool.execute(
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
    res.json(rows);
  } catch (error) {
    console.error('Error fetching product history:', error);
    res.status(500).json({ error: 'Failed to fetch product history' });
  }
});

// ─────────────────────────────────────────────
// DELETE /api/supermercado/products/:id  — desactivar producto (soft-delete)
// ─────────────────────────────────────────────
router.delete('/products/:id', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid product id' });

    await pool.execute(`UPDATE supermercado_products SET active = 0 WHERE id = ? AND organization_id = ?`, [id, organizationId]);
    res.json({ ok: true });
  } catch (error) {
    console.error('Error deleting product:', error);
    res.status(500).json({ error: 'Failed to delete product' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// PRODUCT VARIANTS CRUD
// ═════════════════════════════════════════════════════════════════════════════

// GET /api/supermercado/variants  — todas las variantes activas con info del producto
router.get('/variants', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const [rows] = await pool.execute(
      `SELECT spv.*, sp.name AS product_name, sp.section_id, s.name AS section_name
       FROM supermercado_product_variants spv
       JOIN supermercado_products sp ON sp.id = spv.product_id AND sp.organization_id = spv.organization_id
       JOIN supermercado_sections s ON s.id = sp.section_id
       WHERE spv.active = 1 AND sp.active = 1 AND spv.organization_id = ?
       ORDER BY s.sort_order, sp.sort_order, spv.name`,
      [organizationId]
    );
    res.json(rows);
  } catch (error) {
    console.error('Error fetching variants:', error);
    res.status(500).json({ error: 'Failed to fetch variants' });
  }
});

// GET /api/supermercado/variants/by-product/:product_id  — variantes de un producto
router.get('/variants/by-product/:product_id', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const product_id = parseInt(req.params.product_id, 10);
    if (isNaN(product_id)) return res.status(400).json({ error: 'Invalid product_id' });

    const [rows] = await pool.execute(
      `SELECT spv.*, sp.name AS product_name
       FROM supermercado_product_variants spv
       JOIN supermercado_products sp ON sp.id = spv.product_id
       WHERE spv.product_id = ? AND spv.active = 1 AND spv.organization_id = ? AND sp.organization_id = ?
       ORDER BY spv.name`,
      [product_id, organizationId, organizationId]
    );
    res.json(rows);
  } catch (error) {
    console.error('Error fetching variants by product:', error);
    res.status(500).json({ error: 'Failed to fetch variants' });
  }
});

// GET /api/supermercado/variants/:id  — variante específica
router.get('/variants/:id', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid variant id' });

    const [rows] = await pool.execute(
      `SELECT spv.*, sp.name AS product_name, sp.section_id, s.name AS section_name
       FROM supermercado_product_variants spv
       JOIN supermercado_products sp ON sp.id = spv.product_id
       JOIN supermercado_sections s ON s.id = sp.section_id
       WHERE spv.id = ? AND spv.organization_id = ?`,
      [id, organizationId]
    );
    const variant = (rows as any[])[0];
    if (!variant) return res.status(404).json({ error: 'Variant not found' });
    res.json(variant);
  } catch (error) {
    console.error('Error fetching variant:', error);
    res.status(500).json({ error: 'Failed to fetch variant' });
  }
});

// POST /api/supermercado/variants  — crear variante
router.post('/variants', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const {
      product_id,
      name,
      brand = null,
      barcode = null,
      pack_size = null,
      pack_size_unit = null,
      pack_size_base_value = null,
      pack_size_base_unit = null,
      max_price = null,
      preferred_store = null,
      active = 1,
    } = req.body;

    if (!product_id || !name?.trim()) {
      return res.status(400).json({ error: 'product_id and name are required' });
    }

    // Verify the parent product belongs to this org before attaching a variant to it.
    const [productRows] = await pool.execute(
      `SELECT id FROM supermercado_products WHERE id = ? AND organization_id = ?`,
      [product_id, organizationId]
    );
    if ((productRows as any[]).length === 0) {
      return res.status(400).json({ error: 'Invalid product_id' });
    }

    const [result] = await pool.execute(
      `INSERT INTO supermercado_product_variants
        (product_id, name, brand, barcode, pack_size, pack_size_unit, pack_size_base_value, pack_size_base_unit, max_price, preferred_store, active, organization_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        product_id,
        name.trim(),
        brand?.trim() || null,
        barcode?.trim() || null,
        pack_size ?? null,
        pack_size_unit?.trim() || null,
        pack_size_base_value ?? null,
        pack_size_base_unit?.trim() || null,
        max_price ?? null,
        preferred_store?.trim() || null,
        active ? 1 : 0,
        organizationId,
      ]
    ) as any[];

    const [rows] = await pool.execute(
      `SELECT spv.*, sp.name AS product_name FROM supermercado_product_variants spv
       JOIN supermercado_products sp ON sp.id = spv.product_id WHERE spv.id = ? AND spv.organization_id = ?`,
      [result.insertId, organizationId]
    );
    res.status(201).json((rows as any[])[0]);
  } catch (error) {
    console.error('Error creating variant:', error);
    res.status(500).json({ error: 'Failed to create variant' });
  }
});

// PUT /api/supermercado/variants/:id  — actualizar variante
router.put('/variants/:id', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid variant id' });

    const {
      name,
      brand,
      barcode,
      pack_size,
      pack_size_unit,
      pack_size_base_value,
      pack_size_base_unit,
      max_price,
      preferred_store,
      active,
    } = req.body;

    const sets: string[] = [];
    const vals: any[] = [];

    if (name !== undefined)                 { sets.push('name = ?');                  vals.push(name.trim()); }
    if (brand !== undefined)                { sets.push('brand = ?');                 vals.push(brand?.trim() || null); }
    if (barcode !== undefined)              { sets.push('barcode = ?');               vals.push(barcode?.trim() || null); }
    if (pack_size !== undefined)            { sets.push('pack_size = ?');             vals.push(pack_size ?? null); }
    if (pack_size_unit !== undefined)       { sets.push('pack_size_unit = ?');        vals.push(pack_size_unit?.trim() || null); }
    if (pack_size_base_value !== undefined) { sets.push('pack_size_base_value = ?');  vals.push(pack_size_base_value ?? null); }
    if (pack_size_base_unit !== undefined)  { sets.push('pack_size_base_unit = ?');   vals.push(pack_size_base_unit?.trim() || null); }
    if (max_price !== undefined)            { sets.push('max_price = ?');             vals.push(max_price ?? null); }
    if (preferred_store !== undefined)      { sets.push('preferred_store = ?');       vals.push(preferred_store?.trim() || null); }
    if (active !== undefined)               { sets.push('active = ?');                vals.push(active ? 1 : 0); }

    if (sets.length === 0) return res.status(400).json({ error: 'No fields to update' });

    vals.push(id, organizationId);
    await pool.execute(`UPDATE supermercado_product_variants SET ${sets.join(', ')} WHERE id = ? AND organization_id = ?`, vals);

    const [rows] = await pool.execute(
      `SELECT spv.*, sp.name AS product_name FROM supermercado_product_variants spv
       JOIN supermercado_products sp ON sp.id = spv.product_id WHERE spv.id = ? AND spv.organization_id = ?`,
      [id, organizationId]
    );
    const updated = (rows as any[])[0];
    if (!updated) return res.status(404).json({ error: 'Variant not found' });
    res.json(updated);
  } catch (error) {
    console.error('Error updating variant:', error);
    res.status(500).json({ error: 'Failed to update variant' });
  }
});

// DELETE /api/supermercado/variants/:id  — desactivar variante (soft-delete)
router.delete('/variants/:id', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid variant id' });

    await pool.execute(`UPDATE supermercado_product_variants SET active = 0 WHERE id = ? AND organization_id = ?`, [id, organizationId]);
    res.json({ ok: true });
  } catch (error) {
    console.error('Error deleting variant:', error);
    res.status(500).json({ error: 'Failed to delete variant' });
  }
});

export default router;
