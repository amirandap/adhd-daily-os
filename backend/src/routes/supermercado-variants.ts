/**
 * Supermercado Product Variants Routes
 *
 * Lectura de supermercado_product_variants. Montado en /api/supermercado/variants.
 * Las variantes se crean/actualizan desde el import de facturas
 * (findOrCreateVariant), no desde este router.
 */
import { Router, Request, Response } from 'express';
import { pool } from '../services/mysql.js';
import { batchToCamelCase } from '../utils/mappers.js';

import { logger } from '../utils/logger.js';
const router = Router();

// GET /api/supermercado/variants?productId=&barcode=&includeInactive=
router.get('/', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const { productId, barcode, includeInactive } = req.query as Record<string, string | undefined>;

    const where = ['spv.organization_id = ?'];
    const params: (string | number)[] = [organizationId];

    if (includeInactive !== 'true') {
      where.push('spv.active = 1 AND sp.active = 1');
    }

    if (productId !== undefined) {
      const parsedProductId = parseInt(productId, 10);
      if (isNaN(parsedProductId)) return res.status(400).json({ error: 'Invalid productId' });
      where.push('spv.product_id = ?');
      params.push(parsedProductId);
    }

    if (barcode !== undefined) {
      const trimmed = barcode.trim();
      if (!trimmed) return res.status(400).json({ error: 'Invalid barcode' });
      where.push('spv.barcode = ?');
      params.push(trimmed);
    }

    const [rows] = await pool.execute(
      `SELECT spv.*, sp.name AS product_name, sp.section_id, s.name AS section_name
       FROM supermercado_product_variants spv
       JOIN supermercado_products sp ON sp.id = spv.product_id AND sp.organization_id = spv.organization_id
       JOIN supermercado_sections s ON s.id = sp.section_id AND s.organization_id = sp.organization_id
       WHERE ${where.join(' AND ')}
       ORDER BY s.sort_order, sp.sort_order, spv.name`,
      params
    );
    res.json(batchToCamelCase(rows as Record<string, unknown>[]));
  } catch (error) {
    logger.error('Error fetching variants:', error);
    res.status(500).json({ error: 'Failed to fetch variants' });
  }
});

export default router;
