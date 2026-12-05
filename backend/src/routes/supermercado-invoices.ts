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
import { logger } from '../utils/logger.js';
import { parsePdfInvoice } from '../services/pdfParser.js';
import { toBaseValue } from '../services/units.js';
import { findOrCreateVariant, importInvoiceItems, type DbInvoice, type DbInvoiceItem } from '../services/supermercado-invoices.service.js';
import { batchToCamelCase, toCamelCase } from '../utils/mappers.js';
import { validateBody, validateParams } from '../middleware/validation.js';
import {
  invoiceIdParam,
  invoiceImport,
  invoiceItemParams,
  invoiceItemUpdate,
  type InvoiceItemUpdate,
} from '../schemas/supermercado.js';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';


/** Borra un archivo subido; ENOENT se ignora, cualquier otro error se registra sin interrumpir la petición. */
async function unlinkQuietly(filePath: string): Promise<void> {
  try {
    await fs.unlink(filePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.error(`No se pudo borrar el archivo ${filePath}:`, err);
    }
  }
}

// ─── Types ────────────────────────────────────────────────────────────────────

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
    const parsed = await parsePdfInvoice(buffer, organizationId);

    // Dedupe por proveedor + número de factura (si se pudo parsear)
    if (parsed.vendor && parsed.invoice_number) {
      const [dupRows] = await pool.execute(
        `SELECT id FROM supermercado_invoices
         WHERE organization_id = ? AND vendor = ? AND invoice_number = ? LIMIT 1`,
        [organizationId, parsed.vendor, parsed.invoice_number]
      );
      const dup = (dupRows as RowDataPacket[])[0];
      if (dup) {
        await unlinkQuietly(filePath);
        res.status(409).json({ error: 'Esta factura ya fue subida', existingInvoiceId: dup.id });
        return;
      }
    }

    // Factura + ítems en una sola transacción
    const conn = await pool.getConnection();
    let invoiceId: number;
    try {
    await conn.beginTransaction();
    const [invoiceResult] = await conn.execute(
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

    invoiceId = (invoiceResult as ResultSetHeader).insertId;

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

      await conn.execute(
        `INSERT INTO supermercado_invoice_items
           (invoice_id, product_id, variant_id, raw_description, matched_name, quantity,
            pack_size, pack_size_unit, pack_size_base_value, pack_size_base_unit,
            unit_price, total_price, barcode, item_code, match_status, match_score)
         VALUES ${placeholders}`,
        values
      );
    }
    await conn.commit();
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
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
      invoice: toCamelCase(allInvoices[0]),
      items: batchToCamelCase(itemRows as RowDataPacket[]),
    });
  } catch (err) {
    // Limpiar archivo si algo falló
    await unlinkQuietly(filePath);
    const error = err as Error;
    logger.error('[invoices/upload] error:', error);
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
    res.json(batchToCamelCase(rows as RowDataPacket[]));
  } catch (err) {
    logger.error('[invoices/list] error:', err);
    res.status(500).json({ error: 'Error al obtener facturas' });
  }
});

// ─── GET /:id — detalle con ítems ─────────────────────────────────────────────

router.get('/:id', validateParams(invoiceIdParam), async (req: Request, res: Response): Promise<void> => {
  const organizationId = req.organizationId!;
  const invoiceId = Number(req.params.id);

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

    res.json({
      invoice: toCamelCase(foundInvoices[0]),
      items: batchToCamelCase(itemRows as RowDataPacket[]),
    });
  } catch (err) {
    logger.error('[invoices/get] error:', err);
    res.status(500).json({ error: 'Error al obtener factura' });
  }
});

// ─── PUT /:id/items/:itemId — actualizar match manual ────────────────────────

router.put(
  '/:id/items/:itemId',
  validateParams(invoiceItemParams),
  validateBody(invoiceItemUpdate),
  async (req: Request, res: Response): Promise<void> => {
  const organizationId = req.organizationId!;
  const invoiceId = Number(req.params.id);
  const itemId    = Number(req.params.itemId);

  const {
    productId,
    matchedName,
    matchStatus,
    quantity,
    packSize,
    packSizeUnit,
    unitPrice,
    totalPrice,
  } = req.body as InvoiceItemUpdate;

  // Auto-compute canonical base values when the client updates pack size
  const baseVal = (packSize !== undefined && packSize !== null && packSizeUnit)
    ? toBaseValue(Number(packSize), packSizeUnit)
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
    // that product belongs to this org too — productId is client-supplied.
    if (productId) {
      const [productRows] = await pool.execute(
        `SELECT id FROM supermercado_products WHERE id = ? AND organization_id = ?`,
        [productId, organizationId]
      );
      if ((productRows as any[]).length === 0) {
        res.status(400).json({ error: 'Invalid productId' });
        return;
      }
    }

    // Si se está actualizando productId, buscar o crear variant correspondiente
    let variantId: number | null = null;
    if (productId) {
      // Obtener datos actuales del item para tener barcode y raw_description
      const [currentItem] = await pool.execute(
        `SELECT barcode, raw_description FROM supermercado_invoice_items WHERE id = ? AND invoice_id = ?`,
        [itemId, invoiceId]
      );
      const items = currentItem as DbInvoiceItem[];
      const current = items[0];

      variantId = await findOrCreateVariant(
        productId,
        current?.barcode || null,
        packSize ?? null,
        packSizeUnit ?? null,
        computedBaseValue,
        computedBaseUnit,
        current?.raw_description || matchedName || '',
        organizationId
      );
      logger.warn(`[update-item] Associated variant ${variantId} with invoice item ${itemId}`);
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
        productId ?? null,
        variantId ?? null,
        matchedName ?? null,
        matchStatus ?? 'MANUAL_MATCHED',
        quantity     !== undefined ? quantity     : null,
        packSize     !== undefined ? packSize     : null,
        packSizeUnit !== undefined ? packSizeUnit : null,
        computedBaseValue,
        computedBaseUnit,
        unitPrice    !== undefined ? unitPrice    : null,
        totalPrice   !== undefined ? totalPrice   : null,
        itemId,
        invoiceId,
      ]
    );

    const [updated] = await pool.execute(
      `SELECT * FROM supermercado_invoice_items WHERE id = ? AND invoice_id = ?`, [itemId, invoiceId]
    );
    const updatedItems = updated as RowDataPacket[];
    if (!updatedItems[0]) {
      res.status(404).json({ error: 'Ítem no encontrado' });
      return;
    }
    res.json(toCamelCase(updatedItems[0]));
  } catch (err) {
    logger.error('[invoices/update-item] error:', err);
    res.status(500).json({ error: 'Error al actualizar ítem' });
  }
});

// ─── POST /:id/import — confirmar importación al historial ───────────────────
// La lógica pesada (creación de productos/variantes, cycle, receipt, receipt_items
// y actualización de la factura, todo transaccional) vive en el servicio.

router.post(
  '/:id/import',
  validateParams(invoiceIdParam),
  validateBody(invoiceImport),
  async (req: Request, res: Response): Promise<void> => {
    const organizationId = req.organizationId!;
    const invoiceId = Number(req.params.id);
    const { cycleId: existingCycleId } = req.body as { cycleId?: number };

    const result = await importInvoiceItems(invoiceId, organizationId, existingCycleId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json({
      cycleId:       result.cycleId,
      receiptId:     result.receiptId,
      itemsCreated:  result.itemsCreated,
      itemsImported: result.itemsImported,
    });
  }
);

// ─── GET /:id/pdf — servir archivo PDF ───────────────────────────────────────

router.get('/:id/pdf', validateParams(invoiceIdParam), async (req: Request, res: Response): Promise<void> => {
  const organizationId = req.organizationId!;
  const invoiceId = Number(req.params.id);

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
        logger.error('[invoices/pdf] sendFile error:', err);
        res.status(500).json({ error: 'Error al servir el PDF' });
      }
    });
  } catch (err) {
    logger.error('[invoices/pdf] error:', err);
    res.status(500).json({ error: 'Error al servir el PDF' });
  }
});

// ─── DELETE /:id — eliminar factura ─────────────────────────────────────────

router.delete('/:id', validateParams(invoiceIdParam), async (req: Request, res: Response): Promise<void> => {
  const organizationId = req.organizationId!;
  const invoiceId = Number(req.params.id);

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
    await unlinkQuietly(path.join(UPLOAD_DIR, row.stored_filename));

    res.status(204).end();
  } catch (err) {
    logger.error('[invoices/delete] error:', err);
    res.status(500).json({ error: 'Error al eliminar factura' });
  }
});

export default router;
