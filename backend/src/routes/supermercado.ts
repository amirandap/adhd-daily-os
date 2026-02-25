/**
 * Supermercado Routes
 * Módulo de gestión de lista de compras con ciclos por estado.
 *
 * Estados: DRAFT → PENDING_ORDER → RECEIVING → CLOSED (→ nuevo DRAFT)
 */
import { Router, Request, Response } from 'express';
import { pool } from '../services/mysql.js';
import { notifyStateChange, notifyPendingItems, notifySnooze } from '../services/waliChat.js';

const router = Router();

// ─────────────────────────────────────────────
// SQL helpers
// ─────────────────────────────────────────────

/** Shared SELECT fragment: JOIN stages so every result has `status` (stage name) + `stage_display_name` */
const CYCLE_SELECT = `SELECT c.*, st.name AS status, st.display_name AS stage_display_name
  FROM supermercado_cycles c
  JOIN supermercado_stages st ON c.stage_id = st.id`;

async function getActiveCycle(): Promise<any | null> {
  const [rows] = await pool.execute(
    `${CYCLE_SELECT} WHERE st.name != 'CLOSED' ORDER BY c.id DESC LIMIT 1`
  );
  const list = rows as any[];
  return list.length > 0 ? list[0] : null;
}

async function getPendingProductIds(): Promise<number[]> {
  const [rows] = await pool.execute(
    `SELECT id FROM supermercado_products WHERE pending = 1 AND active = 1`
  );
  return (rows as any[]).map(r => r.id);
}

async function createDraftCycle(): Promise<any> {
  const [result] = await pool.execute(
    `INSERT INTO supermercado_cycles (stage_id, status_changed_at)
     VALUES ((SELECT id FROM supermercado_stages WHERE name = 'DRAFT' LIMIT 1), UTC_TIMESTAMP())`
  ) as any[];
  const cycleId: number = result.insertId;

  // Pre-populate items for all active products
  const [products] = await pool.execute(
    `SELECT id, default_quantity FROM supermercado_products WHERE active = 1`
  );
  const productList = products as any[];

  // Get pending product ids
  const pendingIds = await getPendingProductIds();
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

  const [rows] = await pool.execute(`${CYCLE_SELECT} WHERE c.id = ?`, [cycleId]);
  return (rows as any[])[0];
}

// ─────────────────────────────────────────────
// GET /api/supermercado/cycle  — ciclo activo (o crear DRAFT)
// ─────────────────────────────────────────────
router.get('/cycle', async (_req: Request, res: Response) => {
  try {
    let cycle = await getActiveCycle();
    if (!cycle) {
      cycle = await createDraftCycle();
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
router.get('/products', async (_req: Request, res: Response) => {
  try {
    const [rows] = await pool.execute(
      `SELECT p.*, s.name AS section_name, s.sort_order AS section_sort_order
       FROM supermercado_products p
       JOIN supermercado_sections s ON p.section_id = s.id
       WHERE p.active = 1
       ORDER BY s.sort_order, p.sort_order`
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
    const cycleId = parseInt(req.params.id, 10);
    if (isNaN(cycleId)) return res.status(400).json({ error: 'Invalid cycle id' });

    const [rows] = await pool.execute(
      `SELECT ci.*, p.name AS product_name, p.default_quantity,
              p.preferred_store, p.max_price,
              s.name AS section_name, s.sort_order AS section_sort_order, p.sort_order AS product_sort_order
       FROM supermercado_cycle_items ci
       JOIN supermercado_products p ON ci.product_id = p.id
       JOIN supermercado_sections s ON p.section_id = s.id
       WHERE ci.cycle_id = ?
       ORDER BY s.sort_order, p.sort_order`,
      [cycleId]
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
    const cycleId = parseInt(req.params.id, 10);
    if (isNaN(cycleId)) return res.status(400).json({ error: 'Invalid cycle id' });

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
    const cycleId = parseInt(req.params.id, 10);
    if (isNaN(cycleId)) return res.status(400).json({ error: 'Invalid cycle id' });

    const { action, items } = req.body as {
      action: string;
      items?: Array<{ product_id: number; received_quantity: number }>;
    };

    const [cycleRows] = await pool.execute(
      `${CYCLE_SELECT} WHERE c.id = ?`,
      [cycleId]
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
         SET stage_id = (SELECT id FROM supermercado_stages WHERE name = ? LIMIT 1),
             status_changed_at = UTC_TIMESTAMP(), last_reminder_at = NULL
         WHERE id = ?`,
        [to, cycleId]
      );
      const [updated] = await pool.execute(`${CYCLE_SELECT} WHERE c.id = ?`, [cycleId]);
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
         SET stage_id = (SELECT id FROM supermercado_stages WHERE name = 'CLOSED' LIMIT 1),
             closed_at = UTC_TIMESTAMP(), status_changed_at = UTC_TIMESTAMP(), last_reminder_at = NULL
         WHERE id = ?`,
        [cycleId]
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
        const newPending = item.received_quantity === 0 ? 1 : 0;
        await pool.execute(
          `UPDATE supermercado_products SET pending = ? WHERE id = ?`,
          [newPending, item.product_id]
        );

        // Collect names of items not received
        if (item.received_quantity === 0) {
          const [pRows] = await pool.execute(
            `SELECT name FROM supermercado_products WHERE id = ?`,
            [item.product_id]
          );
          const pName = (pRows as Array<{ name: string }>)[0]?.name;
          if (pName) pendingNames.push(pName);
        }
      }

      // 4. Create new DRAFT cycle
      const newCycle = await createDraftCycle();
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
router.get('/cycles', async (_req: Request, res: Response) => {
  try {
    const [rows] = await pool.execute(
      `${CYCLE_SELECT} ORDER BY c.id DESC LIMIT 50`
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
    const cycleId = parseInt(req.params.id, 10);
    if (isNaN(cycleId)) return res.status(400).json({ error: 'Invalid cycle id' });

    const { minutes } = req.body as { minutes?: number };
    if (minutes === undefined || typeof minutes !== 'number' || minutes < 0) {
      return res.status(400).json({ error: 'Body must include minutes (number >= 0)' });
    }

    // Fetch cycle to get current status
    const [cycleRows] = await pool.execute(
      `${CYCLE_SELECT} WHERE c.id = ?`,
      [cycleId]
    );
    const cycle = (cycleRows as any[])[0];
    if (!cycle) return res.status(404).json({ error: 'Cycle not found' });

    if (minutes === 0) {
      // Clear snooze
      await pool.execute(
        `UPDATE supermercado_cycles SET snoozed_until = NULL WHERE id = ?`,
        [cycleId]
      );
    } else {
      await pool.execute(
        `UPDATE supermercado_cycles SET snoozed_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE) WHERE id = ?`,
        [minutes, cycleId]
      );
      // Notify the WhatsApp group (non-blocking)
      const snoozedUntil = new Date(Date.now() + minutes * 60_000);
      notifySnooze(cycle.status, cycleId, snoozedUntil)
        .catch(err => console.error('[Snooze] notify error:', err));
    }

    const [rows] = await pool.execute(`${CYCLE_SELECT} WHERE c.id = ?`, [cycleId]);
    res.json((rows as any[])[0]);
  } catch (error) {
    console.error('Error snoozing cycle:', error);
    res.status(500).json({ error: 'Failed to snooze cycle' });
  }
});

// ─────────────────────────────────────────────
// GET /api/supermercado/sections  — todas las secciones
// ─────────────────────────────────────────────
router.get('/sections', async (_req: Request, res: Response) => {
  try {
    const [rows] = await pool.execute(
      `SELECT * FROM supermercado_sections ORDER BY sort_order`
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
    const code = req.params.code?.trim();
    if (!code) return res.status(400).json({ error: 'code is required' });

    // JSON_CONTAINS busca {"code":"..."}  dentro del array barcodes
    const [rows] = await pool.execute(
      `SELECT p.*, s.name AS section_name
       FROM supermercado_products p
       JOIN supermercado_sections s ON p.section_id = s.id
       WHERE JSON_CONTAINS(p.barcodes, JSON_OBJECT('code', ?), '$')
       LIMIT 1`,
      [code]
    );
    const product = (rows as any[])[0];
    if (!product) return res.status(404).json({ found: false });
    // Parsear barcodes si viene como string
    if (typeof product.barcodes === 'string') {
      try { product.barcodes = JSON.parse(product.barcodes); } catch { product.barcodes = []; }
    }
    res.json({ found: true, product });
  } catch (error) {
    console.error('Error lookup by barcode:', error);
    res.status(500).json({ error: 'Failed to lookup barcode' });
  }
});

// GET /api/supermercado/products/all  — todos los productos (incl. inactivos)
// ─────────────────────────────────────────────
router.get('/products/all', async (_req: Request, res: Response) => {
  try {
    const [rows] = await pool.execute(
      `SELECT p.*, s.name AS section_name, s.sort_order AS section_sort_order
       FROM supermercado_products p
       JOIN supermercado_sections s ON p.section_id = s.id       WHERE p.active = 1       ORDER BY s.sort_order, p.sort_order, p.name`
    );
    res.json(rows);
  } catch (error) {
    console.error('Error fetching all products:', error);
    res.status(500).json({ error: 'Failed to fetch products' });
  }
});

// ─────────────────────────────────────────────
// POST /api/supermercado/products  — crear producto
// ─────────────────────────────────────────────
router.post('/products', async (req: Request, res: Response) => {
  try {
    const {
      section_id,
      name,
      alias = null,
      active = 1,
      sort_order = 0,
      default_quantity = 1,
      frequency_days = null,
      pending = 0,
      preferred_store = null,
      max_price = null,
      barcodes = null,
    } = req.body;

    if (!section_id || !name?.trim()) {
      return res.status(400).json({ error: 'section_id and name are required' });
    }

    const barcodesJson = barcodes ? JSON.stringify(barcodes) : null;

    const [result] = await pool.execute(
      `INSERT INTO supermercado_products
        (section_id, name, alias, active, sort_order, default_quantity, frequency_days, pending, preferred_store, max_price, barcodes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [section_id, name.trim(), alias?.trim() || null, active ? 1 : 0, sort_order, default_quantity,
       frequency_days ?? null, pending ? 1 : 0, preferred_store?.trim() || null, max_price ?? null, barcodesJson]
    ) as any[];

    const [rows] = await pool.execute(
      `SELECT p.*, s.name AS section_name FROM supermercado_products p
       JOIN supermercado_sections s ON p.section_id = s.id WHERE p.id = ?`,
      [result.insertId]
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
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid product id' });

    const {
      section_id,
      name,
      alias,
      active,
      sort_order,
      default_quantity,
      frequency_days,
      pending,
      preferred_store,
      max_price,
    } = req.body;

    const sets: string[] = [];
    const vals: any[] = [];

    if (section_id !== undefined)      { sets.push('section_id = ?');      vals.push(section_id); }
    if (name !== undefined)            { sets.push('name = ?');             vals.push(name.trim()); }
    if (alias !== undefined)           { sets.push('alias = ?');            vals.push(alias?.trim() || null); }
    if (active !== undefined)          { sets.push('active = ?');           vals.push(active ? 1 : 0); }
    if (sort_order !== undefined)      { sets.push('sort_order = ?');       vals.push(sort_order); }
    if (default_quantity !== undefined){ sets.push('default_quantity = ?'); vals.push(default_quantity); }
    if (frequency_days !== undefined)  { sets.push('frequency_days = ?');   vals.push(frequency_days ?? null); }
    if (pending !== undefined)         { sets.push('pending = ?');          vals.push(pending ? 1 : 0); }
    if (preferred_store !== undefined) { sets.push('preferred_store = ?');  vals.push(preferred_store?.trim() || null); }
    if (max_price !== undefined)       { sets.push('max_price = ?');        vals.push(max_price ?? null); }
    if (req.body.barcodes !== undefined) {
      sets.push('barcodes = ?');
      vals.push(req.body.barcodes ? JSON.stringify(req.body.barcodes) : null);
    }

    if (sets.length === 0) return res.status(400).json({ error: 'No fields to update' });

    vals.push(id);
    await pool.execute(`UPDATE supermercado_products SET ${sets.join(', ')} WHERE id = ?`, vals);

    const [rows] = await pool.execute(
      `SELECT p.*, s.name AS section_name FROM supermercado_products p
       JOIN supermercado_sections s ON p.section_id = s.id WHERE p.id = ?`,
      [id]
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
// DELETE /api/supermercado/products/:id  — desactivar producto (soft-delete)
// ─────────────────────────────────────────────
router.delete('/products/:id', async (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid product id' });

    await pool.execute(`UPDATE supermercado_products SET active = 0 WHERE id = ?`, [id]);
    res.json({ ok: true });
  } catch (error) {
    console.error('Error deleting product:', error);
    res.status(500).json({ error: 'Failed to delete product' });
  }
});

export default router;

