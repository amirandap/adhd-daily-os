/**
 * Supermercado Product Variants Routes
 *
 * CRUD for supermercado_product_variants. Mounted at /api/supermercado/variants
 * so the full paths remain identical to the original router (which defined
 * these under /variants*). Extracted from routes/supermercado.ts to keep that
 * file under the size budget.
 */
import { Router, Request, Response } from 'express';
import { pool } from '../services/mysql.js';

const router = Router();

// GET /api/supermercado/variants  — todas las variantes activas con info del producto
router.get('/', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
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
router.get('/by-product/:product_id', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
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
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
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
router.post('/', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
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
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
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
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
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
