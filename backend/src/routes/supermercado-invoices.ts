/**
 * supermercado-invoices.ts
 * Rutas para importar facturas/pedidos en PDF al historial del supermercado.
 *
 * Endpoints:
 *  POST   /api/supermercado/invoices/upload          — subir PDF y parsear
 *  GET    /api/supermercado/invoices                 — listar facturas
 *  GET    /api/supermercado/invoices/:id             — detalle con ítems
 *  PUT    /api/supermercado/invoices/:id/items/:itemId — actualizar match manual
 *  POST   /api/supermercado/invoices/:id/import      — confirmar e importar al historial
 *  DELETE /api/supermercado/invoices/:id             — eliminar factura
 *
 * La lógica de negocio densa (heurística de secciones, matching/creación de
 * variantes y el import al historial) vive en services/supermercado-invoices.service.ts.
 */

import { Router, Request, Response } from 'express';
import multer, { Multer } from 'multer';
import path from 'path';
import fs from 'fs/promises';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../services/mysql.js';
import { parsePdfInvoice } from '../services/pdfParser.js';
import { toBaseValue } from '../services/units.js';
import { findOrCreateVariant, importInvoiceItems } from '../services/supermercado-invoices.service.js';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';

// ─── Types ────────────────────────────────────────────────────────────────────

interface DbInvoice extends RowDataPacket {
  id: number;
  original_name: string;
  stored_filename: string;
  vendor: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  total_amount: number | null;
  currency: string;
  parse_status: string;
  parse_error: string | null;
  items_total: number;
  items_matched: number;
  items_created: number | null;
  uploaded_at: string;
  imported_at: string | null;
  cycle_id: number | null;
}

interface DbInvoiceItem extends RowDataPacket {
  id: number;
  barcode: string | null;
  raw_description: string;
  product_id: number | null;
  variant_id: number | null;
  matched_name: string | null;
  quantity: number;
  pack_size: number | null;
  pack_size_unit: string | null;
  pack_size_base_value: number | null;
  pack_size_base_unit: string | null;
  match_status: string | null;
}

interface DbInvoiceFile extends RowDataPacket {
  stored_filename: string;
  original_name: string;
}

interface DbStoredFile extends RowDataPacket {
  stored_filename: string;
}

const router = Router();

// ─── Multer config ────────────────────────────────────────────────────────────

const UPLOAD_DIR = new URL('../../uploads/invoices/', import.meta.url).pathname;

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.pdf';
    cb(null, `${uuidv4()}${ext}`);
  },
});

const upload: Multer = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB máx
  fileFilter: (_req, file, cb) => {
    const allowed = ['.pdf'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext) || file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Solo se permiten archivos PDF'));
    }
  },
});

// ─── POST /upload ─────────────────────────────────────────────────────────────

router.post('/upload', upload.single('pdf'), async (req: Request, res: Response): Promise<void> => {
  if (!req.file) {
    res.status(400).json({ error: 'No se recibió ningún archivo PDF' });
    return;
  }

  const organizationId = req.organizationId!;
  const storedFilename = req.file.filename;
  const originalName   = req.file.originalname;
  const filePath       = req.file.path;

  try {
    // Lee el buffer del PDF guardado en disco
    const buffer = await fs.readFile(filePath);

    // Parsea el PDF
    const parsed = await parsePdfInvoice(buffer);

    // Guardar la factura en DB
    const [invoiceResult] = await pool.execute(
      `INSERT INTO supermercado_invoices
         (original_name, stored_filename, vendor, invoice_number, invoice_date,
          total_amount, currency, raw_text, parse_status, parse_error,
          items_total, items_matched, organization_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        originalName,
        storedFilename,
        parsed.vendor,
        parsed.invoice_number,
        parsed.invoice_date,
        parsed.total_amount,
        parsed.currency,
        parsed.raw_text.slice(0, 60000), // MEDIUMTEXT max safety
        parsed.parse_status,
        parsed.parse_error,
        parsed.items.length,
        parsed.items.filter(i => i.match_status === 'AUTO_MATCHED').length,
        organizationId,
      ]
    );

    const invoiceId: number = (invoiceResult as ResultSetHeader).insertId;

    // Guardar ítems parseados
    if (parsed.items.length > 0) {
      const placeholders = parsed.items.map(() =>
        '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).join(', ');

      const values: (string | number | null)[] = [];
      for (const item of parsed.items) {
        values.push(
          invoiceId,
          item.product_id,
          item.variant_id,
          item.raw_description.slice(0, 500),
          item.matched_name,
          item.quantity,
          item.pack_size            ?? null,
          item.pack_size_unit       ?? null,
          item.pack_size_base_value ?? null,
          item.pack_size_base_unit  ?? null,
          item.unit_price,
          item.total_price,
          item.barcode,
          item.item_code,
          item.match_status,
          item.match_score,
        );
      }

      await pool.execute(
        `INSERT INTO supermercado_invoice_items
           (invoice_id, product_id, variant_id, raw_description, matched_name, quantity,
            pack_size, pack_size_unit, pack_size_base_value, pack_size_base_unit,
            unit_price, total_price, barcode, item_code, match_status, match_score)
         VALUES ${placeholders}`,
        values
      );
    }

    // Devolver la factura con sus ítems
    const [invoiceRows] = await pool.execute(
      `SELECT * FROM supermercado_invoices WHERE id = ? AND organization_id = ?`, [invoiceId, organizationId]
    );
    const [itemRows] = await pool.execute(
      `SELECT ii.*, p.name AS product_name, p.section_id,
              s.name AS section_name
       FROM supermercado_invoice_items ii
       LEFT JOIN supermercado_products p ON p.id = ii.product_id AND p.organization_id = ?
       LEFT JOIN supermercado_sections  s ON s.id = p.section_id
       WHERE ii.invoice_id = ?
       ORDER BY ii.sort_order`,
      [organizationId, invoiceId]
    );

    const allInvoices = invoiceRows as DbInvoice[];
    res.status(201).json({
      invoice: allInvoices[0],
      items: itemRows,
    });
  } catch (err) {
    // Limpiar archivo si algo falló
    await fs.unlink(filePath).catch(() => {});
    const error = err as Error;
    console.error('[invoices/upload] error:', error);
    res.status(500).json({ error: error?.message ?? 'Error interno al procesar el PDF' });
  }
});

// ─── GET / — listar facturas ─────────────────────────────────────────────────

router.get('/', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const [rows] = await pool.execute(
      `SELECT id, original_name, vendor, invoice_number, invoice_date,
              total_amount, currency, parse_status, parse_error,
              items_total, items_matched, items_created,
              uploaded_at, imported_at, cycle_id
       FROM supermercado_invoices
       WHERE organization_id = ?
       ORDER BY uploaded_at DESC`,
      [organizationId]
    );
    res.json(rows);
  } catch (err) {
    console.error('[invoices/list] error:', err);
    res.status(500).json({ error: 'Error al obtener facturas' });
  }
});

// ─── GET /products — lista de productos para autocomplete ──────────────────────
// IMPORTANTE: este route debe ir ANTES de GET /:id para que 'products' no sea
// interpretado como un :id.

router.get('/products', async (req: Request, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const [rows] = await pool.execute(
      `SELECT id, name, alias, default_unit
       FROM supermercado_products
       WHERE active = 1 AND organization_id = ?
       ORDER BY name`,
      [organizationId]
    );
    res.json(rows);
  } catch (err) {
    console.error('[invoices/products] error:', err);
    res.status(500).json({ error: 'Error al obtener productos' });
  }
});

// ─── GET /:id — detalle con ítems ─────────────────────────────────────────────

router.get('/:id', async (req: Request, res: Response): Promise<void> => {
  const organizationId = req.organizationId!;
  const invoiceId = parseInt(req.params.id);
  if (isNaN(invoiceId)) { res.status(400).json({ error: 'ID inválido' }); return; }

  try {
    const [invoiceRows] = await pool.execute(
      `SELECT * FROM supermercado_invoices WHERE id = ? AND organization_id = ?`, [invoiceId, organizationId]
    );
    const foundInvoices = invoiceRows as DbInvoice[];
    if (foundInvoices.length === 0) {
      res.status(404).json({ error: 'Factura no encontrada' });
      return;
    }

    const [itemRows] = await pool.execute(
      `SELECT ii.*,
              p.name AS product_name, p.section_id,
              s.name AS section_name
       FROM supermercado_invoice_items ii
       LEFT JOIN supermercado_products p ON p.id = ii.product_id AND p.organization_id = ?
       LEFT JOIN supermercado_sections  s ON s.id = p.section_id
       WHERE ii.invoice_id = ?
       ORDER BY ii.sort_order`,
      [organizationId, invoiceId]
    );

    const foundInvoices2 = invoiceRows as DbInvoice[];
    res.json({
      invoice: foundInvoices2[0],
      items: itemRows,
    });
  } catch (err) {
    console.error('[invoices/get] error:', err);
    res.status(500).json({ error: 'Error al obtener factura' });
  }
});

// ─── PUT /:id/items/:itemId — actualizar match manual ────────────────────────

router.put('/:id/items/:itemId', async (req: Request, res: Response): Promise<void> => {
  const organizationId = req.organizationId!;
  const invoiceId = parseInt(req.params.id);
  const itemId    = parseInt(req.params.itemId);
  if (isNaN(invoiceId) || isNaN(itemId)) {
    res.status(400).json({ error: 'ID inválido' });
    return;
  }

  const { product_id, matched_name, match_status, quantity, pack_size, pack_size_unit, unit_price, total_price } = req.body;

  // Auto-compute canonical base values when the client updates pack size
  const baseVal = (pack_size !== undefined && pack_size !== null && pack_size_unit)
    ? toBaseValue(Number(pack_size), pack_size_unit)
    : null;
  const computedBaseValue = baseVal?.value ?? null;
  const computedBaseUnit  = baseVal?.unit  ?? null;

  try {
    // Verify the invoice belongs to this org before touching any of its items.
    const [invoiceRows] = await pool.execute(
      `SELECT id FROM supermercado_invoices WHERE id = ? AND organization_id = ?`,
      [invoiceId, organizationId]
    );
    if ((invoiceRows as any[]).length === 0) {
      res.status(404).json({ error: 'Factura no encontrada' });
      return;
    }

    // If the client is reassigning this item to a different product, verify
    // that product belongs to this org too — product_id is client-supplied.
    if (product_id) {
      const [productRows] = await pool.execute(
        `SELECT id FROM supermercado_products WHERE id = ? AND organization_id = ?`,
        [product_id, organizationId]
      );
      if ((productRows as any[]).length === 0) {
        res.status(400).json({ error: 'Invalid product_id' });
        return;
      }
    }

    // Si se está actualizando product_id, buscar o crear variant correspondiente
    let variantId: number | null = null;
    if (product_id) {
      // Obtener datos actuales del item para tener barcode y raw_description
      const [currentItem] = await pool.execute(
        `SELECT barcode, raw_description FROM supermercado_invoice_items WHERE id = ? AND invoice_id = ?`,
        [itemId, invoiceId]
      );
      const items = currentItem as DbInvoiceItem[];
      const current = items[0];

      variantId = await findOrCreateVariant(
        product_id,
        current?.barcode || null,
        pack_size ?? null,
        pack_size_unit ?? null,
        computedBaseValue,
        computedBaseUnit,
        current?.raw_description || matched_name || '',
        organizationId
      );
      console.warn(`[update-item] Associated variant ${variantId} with invoice item ${itemId}`);
    }

    await pool.execute(
      `UPDATE supermercado_invoice_items
       SET product_id             = ?,
           variant_id             = ?,
           matched_name           = ?,
           match_status           = ?,
           quantity               = COALESCE(?, quantity),
           pack_size              = COALESCE(?, pack_size),
           pack_size_unit         = COALESCE(?, pack_size_unit),
           pack_size_base_value   = COALESCE(?, pack_size_base_value),
           pack_size_base_unit    = COALESCE(?, pack_size_base_unit),
           unit_price             = COALESCE(?, unit_price),
           total_price            = COALESCE(?, total_price)
       WHERE id = ? AND invoice_id = ?`,
      [
        product_id ?? null,
        variantId ?? null,
        matched_name ?? null,
        match_status ?? 'MANUAL_MATCHED',
        quantity       !== undefined ? quantity       : null,
        pack_size      !== undefined ? pack_size      : null,
        pack_size_unit !== undefined ? pack_size_unit : null,
        computedBaseValue,
        computedBaseUnit,
        unit_price     !== undefined ? unit_price     : null,
        total_price    !== undefined ? total_price    : null,
        itemId,
        invoiceId,
      ]
    );

    const [updated] = await pool.execute(
      `SELECT * FROM supermercado_invoice_items WHERE id = ? AND invoice_id = ?`, [itemId, invoiceId]
    );
    const updatedItems = updated as RowDataPacket[];
    res.json(updatedItems[0]);
  } catch (err) {
    console.error('[invoices/update-item] error:', err);
    res.status(500).json({ error: 'Error al actualizar ítem' });
  }
});

// ─── POST /:id/import — confirmar importación al historial ───────────────────
// La lógica pesada (creación de productos/variantes, cycle, receipt, receipt_items
// y actualización de la factura, todo transaccional) vive en el servicio.

router.post('/:id/import', async (req: Request, res: Response): Promise<void> => {
  const organizationId = req.organizationId!;
  const invoiceId = parseInt(req.params.id);
  if (isNaN(invoiceId)) { res.status(400).json({ error: 'ID inválido' }); return; }

  const { cycle_id: existingCycleId } = req.body;

  const result = await importInvoiceItems(invoiceId, organizationId, existingCycleId);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }

  res.json({
    success: true,
    cycle_id:      result.cycle_id,
    receipt_id:    result.receipt_id,
    items_created: result.items_created,
    items_imported: result.items_imported,
  });
});

// ─── GET /:id/pdf — servir archivo PDF ───────────────────────────────────────

router.get('/:id/pdf', async (req: Request, res: Response): Promise<void> => {
  const organizationId = req.organizationId!;
  const invoiceId = parseInt(req.params.id);
  if (isNaN(invoiceId)) { res.status(400).json({ error: 'ID inválido' }); return; }

  try {
    const [rows] = await pool.execute(
      `SELECT stored_filename, original_name FROM supermercado_invoices WHERE id = ? AND organization_id = ?`,
      [invoiceId, organizationId]
    );
    const files = rows as DbInvoiceFile[];
    const row = files[0];
    if (!row) { res.status(404).json({ error: 'Factura no encontrada' }); return; }

    const filePath = path.join(UPLOAD_DIR, row.stored_filename);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${row.original_name}"`);
    res.sendFile(filePath, (err) => {
      if (err && !res.headersSent) {
        console.error('[invoices/pdf] sendFile error:', err);
        res.status(500).json({ error: 'Error al servir el PDF' });
      }
    });
  } catch (err) {
    console.error('[invoices/pdf] error:', err);
    res.status(500).json({ error: 'Error al servir el PDF' });
  }
});

// ─── DELETE /:id — eliminar factura ─────────────────────────────────────────

router.delete('/:id', async (req: Request, res: Response): Promise<void> => {
  const organizationId = req.organizationId!;
  const invoiceId = parseInt(req.params.id);
  if (isNaN(invoiceId)) { res.status(400).json({ error: 'ID inválido' }); return; }

  try {
    // Obtener nombre para borrar el archivo
    const [rows] = await pool.execute(
      `SELECT stored_filename FROM supermercado_invoices WHERE id = ? AND organization_id = ?`, [invoiceId, organizationId]
    );
    const files = rows as DbStoredFile[];
    const row = files[0];
    if (!row) { res.status(404).json({ error: 'Factura no encontrada' }); return; }

    // Items se borran en cascada (ON DELETE CASCADE)
    await pool.execute(`DELETE FROM supermercado_invoices WHERE id = ? AND organization_id = ?`, [invoiceId, organizationId]);

    // Borrar archivo del disco
    await fs.unlink(path.join(UPLOAD_DIR, row.stored_filename)).catch(() => {});

    res.json({ success: true });
  } catch (err) {
    console.error('[invoices/delete] error:', err);
    res.status(500).json({ error: 'Error al eliminar factura' });
  }
});

export default router;
