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
 */

import { Router, Request, Response } from 'express';
import multer, { Multer } from 'multer';
import path from 'path';
import fs from 'fs/promises';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../services/mysql.js';
import { parsePdfInvoice } from '../services/pdfParser.js';
import { toBaseValue } from '../services/units.js';
import { DEFAULT_ORGANIZATION_ID } from '../services/database.js';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import type { PoolConnection } from 'mysql2/promise';

// ─── Types ────────────────────────────────────────────────────────────────────

interface DbVariant extends RowDataPacket {
  id: number;
}

interface DbProduct extends RowDataPacket {
  name: string;
  preferred_variant_id: number | null;
}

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

interface DbSection extends RowDataPacket {
  id: number;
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

// ─── Helper: detectar sección para producto nuevo ─────────────────────────────

const SECTION_KEYWORDS: Array<{ keywords: RegExp; section_id: number }> = [
  { keywords: /leche|yogur|queso|mantequilla|crema|huevo|jamón|jamon|pollo fresco|tomate|brocoli|brócoli|cilantro|zana|cebolla|guineo|muslo/i, section_id: 1 },
  { keywords: /pollo|carne|cerdo|pescado|camarón|camaron|filete|helado|congelad/i, section_id: 2 },
  { keywords: /arroz|frijol|pasta|salsa|aceite|vinagre|azúcar|azucar|harina|atún|atun|avena|café|cafe|cereal/i, section_id: 3 },
  { keywords: /detergente|jabón|jabon|shampoo|papel|servilleta|bolsa|cloro|suavizante|colgate|pañal|panal/i, section_id: 4 },
  { keywords: /agua|jugo|refresco|soda|gaseosa|cerveza|vino|leche.*uht|batido/i, section_id: 5 },
  { keywords: /pan|galleta|snack|tortilla|cereal|granola|palomita/i, section_id: 6 },
];

function guessSectionId(name: string): number {
  for (const { keywords, section_id } of SECTION_KEYWORDS) {
    if (keywords.test(name)) return section_id;
  }
  return 3; // Default: Despensa
}

/**
 * guessSectionId() returns a hardcoded numeric id from the section seed data
 * (ids 1-6), which only matches the section rows of the default organization.
 * For any other organization those ids either don't exist or (worse) point at
 * a completely different org's section row, since supermercado_sections.id is
 * a single global auto-increment shared by every org. Resolve the guess
 * against this org's own sections and fall back to any section belonging to
 * this org if the guessed id isn't one of theirs, so we never insert a
 * product whose section_id crosses organization boundaries.
 */
async function resolveSectionId(
  conn: PoolConnection,
  productName: string,
  organizationId: string
): Promise<number> {
  const guessedId = guessSectionId(productName);
  const [ownRows] = await conn.execute<DbSection[]>(
    `SELECT id FROM supermercado_sections WHERE id = ? AND organization_id = ?`,
    [guessedId, organizationId]
  );
  if (ownRows.length > 0) return ownRows[0].id;

  const [fallbackRows] = await conn.execute<DbSection[]>(
    `SELECT id FROM supermercado_sections WHERE organization_id = ? ORDER BY sort_order LIMIT 1`,
    [organizationId]
  );
  if (fallbackRows.length > 0) return fallbackRows[0].id;

  // Should not happen in practice (every org gets seeded sections), but avoid
  // inserting a cross-org section_id as a last resort.
  throw new Error(`No supermercado_sections found for organization ${organizationId}`);
}

// ─── POST /upload ─────────────────────────────────────────────────────────────

router.post('/upload', upload.single('pdf'), async (req: Request, res: Response): Promise<void> => {
  if (!req.file) {
    res.status(400).json({ error: 'No se recibió ningún archivo PDF' });
    return;
  }

  const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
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
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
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
    const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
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
  const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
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

/**
 * Helper: Encuentra o crea una variant para un producto genérico basándose en los datos del invoice item
 */
async function findOrCreateVariant(
  productId: number,
  barcode: string | null,
  packSize: number | null,
  packSizeUnit: string | null,
  packSizeBaseValue: number | null,
  packSizeBaseUnit: string | null,
  _rawDescription: string,
  organizationId: string
): Promise<number> {
  // 1. Si hay barcode, buscar variant con ese barcode
  if (barcode) {
    const [rows] = await pool.execute(
      `SELECT id FROM supermercado_product_variants
       WHERE product_id = ? AND barcode = ? AND active = 1 AND organization_id = ? LIMIT 1`,
      [productId, barcode, organizationId]
    );
    const variants = rows as DbVariant[];
    if (variants.length > 0) {
      console.warn(`[findOrCreateVariant] Found existing variant by barcode: ${variants[0].id}`);
      return variants[0].id;
    }
  }

  // 2. Si hay pack_size, buscar variant con tamaño similar (exacto)
  if (packSize && packSizeUnit) {
    const [rows] = await pool.execute(
      `SELECT id FROM supermercado_product_variants
       WHERE product_id = ?
         AND pack_size = ?
         AND pack_size_unit = ?
         AND active = 1
         AND organization_id = ?
       LIMIT 1`,
      [productId, packSize, packSizeUnit, organizationId]
    );
    const variants = rows as DbVariant[];
    if (variants.length > 0) {
      console.warn(`[findOrCreateVariant] Found existing variant by pack_size: ${variants[0].id}`);
      return variants[0].id;
    }
  }

  // 3. Buscar la variant preferida del producto
  const [preferredRows] = await pool.execute(
    `SELECT preferred_variant_id FROM supermercado_products WHERE id = ? AND organization_id = ?`,
    [productId, organizationId]
  );
  const products = preferredRows as DbProduct[];
  const preferredVariantId = products[0]?.preferred_variant_id;
  if (preferredVariantId) {
    console.warn(`[findOrCreateVariant] Using preferred variant: ${preferredVariantId}`);
    return preferredVariantId;
  }

  // 4. Si no encuentra nada, crear nueva variant
  console.warn(`[findOrCreateVariant] Creating new variant for product ${productId}`);

  // Obtener nombre del producto para usar como base
  const [productRows] = await pool.execute(
    `SELECT name FROM supermercado_products WHERE id = ? AND organization_id = ?`,
    [productId, organizationId]
  );
  const products2 = productRows as DbProduct[];
  const productName = products2[0]?.name || 'Unknown';

  // Construir nombre de variant basado en tamaño (si existe)
  let variantName = productName;
  if (packSize && packSizeUnit) {
    variantName = `${productName} ${packSize}${packSizeUnit}`;
  }

  const [insertResult] = await pool.execute(
    `INSERT INTO supermercado_product_variants
      (product_id, name, barcode, pack_size, pack_size_unit, pack_size_base_value, pack_size_base_unit, active, organization_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    [productId, variantName, barcode, packSize, packSizeUnit, packSizeBaseValue, packSizeBaseUnit, organizationId]
  );

  const newVariantId = (insertResult as ResultSetHeader).insertId;
  console.warn(`[findOrCreateVariant] Created new variant: ${newVariantId}`);

  // Si el producto no tiene preferred_variant_id, establecer esta como preferida
  if (!preferredVariantId) {
    await pool.execute(
      `UPDATE supermercado_products SET preferred_variant_id = ? WHERE id = ? AND organization_id = ?`,
      [newVariantId, productId, organizationId]
    );
    console.warn(`[findOrCreateVariant] Set as preferred variant for product ${productId}`);
  }

  return newVariantId;
}

router.put('/:id/items/:itemId', async (req: Request, res: Response): Promise<void> => {
  const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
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
/**
 * Este endpoint:
 *  1. Crea productos nuevos para ítems marcados como NEW_PRODUCT.
 *  2. Crea un cycle CLOSED (o usa uno existente indicado en body.cycle_id).
 *  3. Crea un receipt vinculado al cycle con la fecha de la factura.
 *  4. Crea receipt_items para cada ítem matcheado/nuevo.
 *  5. Actualiza la factura (imported_at, cycle_id, items_created).
 */
router.post('/:id/import', async (req: Request, res: Response): Promise<void> => {
  const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
  const invoiceId = parseInt(req.params.id);
  if (isNaN(invoiceId)) { res.status(400).json({ error: 'ID inválido' }); return; }

  const { cycle_id: existingCycleId } = req.body;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Cargar factura
    const [[invoice]] = await conn.execute(
      `SELECT * FROM supermercado_invoices WHERE id = ? AND organization_id = ?`, [invoiceId, organizationId]
    ) as unknown as [DbInvoice[], ResultSetHeader];

    if (!invoice) {
      await conn.rollback();
      res.status(404).json({ error: 'Factura no encontrada' });
      return;
    }
    if (invoice.imported_at) {
      await conn.rollback();
      res.status(409).json({ error: 'Esta factura ya fue importada' });
      return;
    }

    // Si el body indica un cycle_id existente, verificar que pertenezca a este org
    // antes de vincular el receipt de esta factura a él.
    if (existingCycleId) {
      const [[ownedCycle]] = await conn.execute(
        `SELECT id FROM supermercado_cycles WHERE id = ? AND organization_id = ?`,
        [existingCycleId, organizationId]
      ) as unknown as [RowDataPacket[], ResultSetHeader];
      if (!ownedCycle) {
        await conn.rollback();
        res.status(400).json({ error: 'Invalid cycle_id' });
        return;
      }
    }

    // Cargar ítems que se van a importar (no SKIPPED, y con matched_name o product_id)
    const [rawItems] = await conn.execute(
      `SELECT * FROM supermercado_invoice_items
       WHERE invoice_id = ? AND match_status != 'SKIPPED'
       ORDER BY sort_order`,
      [invoiceId]
    ) as unknown as [DbInvoiceItem[], ResultSetHeader];

    // 1. Crear productos nuevos (NEW_PRODUCT) + variantes automáticas
    let itemsCreated = 0;
    for (const item of rawItems) {
      if (item.match_status === 'NEW_PRODUCT' && !item.product_id) {
        // matched_name = nombre limpio que escribió el usuario (o la descripción parseada)
        const productName = (item.matched_name || item.raw_description).slice(0, 150);
        const sectionId   = await resolveSectionId(conn, productName, organizationId);

        // Crear producto genérico
        const [insertResult] = await conn.execute(
          `INSERT INTO supermercado_products
             (section_id, name, active, sort_order, default_quantity, organization_id)
           VALUES (?, ?, 1, 999, 1, ?)`,
          [sectionId, productName, organizationId]
        ) as unknown as [ResultSetHeader, unknown];

        const newProductId: number = (insertResult as ResultSetHeader).insertId;
        itemsCreated++;

        // Crear variante por defecto con los datos del invoice item
        const variantName = productName; // Mismo nombre inicial, usuario puede editar después
        const [variantResult] = await conn.execute(
          `INSERT INTO supermercado_product_variants
             (product_id, name, barcode, pack_size, pack_size_unit, pack_size_base_value, pack_size_base_unit, active, organization_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
          [
            newProductId,
            variantName,
            item.barcode?.slice(0, 50) || null,
            item.pack_size ?? null,
            item.pack_size_unit?.slice(0, 20) || null,
            item.pack_size_base_value ?? null,
            item.pack_size_base_unit?.slice(0, 5) || null,
            organizationId,
          ]
        ) as unknown as [ResultSetHeader, unknown];

        const newVariantId: number = (variantResult as ResultSetHeader).insertId;

        // Establecer esta variante como preferida para el producto
        await conn.execute(
          `UPDATE supermercado_products SET preferred_variant_id = ? WHERE id = ? AND organization_id = ?`,
          [newVariantId, newProductId, organizationId]
        );

        // Actualizar el ítem con product_id y variant_id
        await conn.execute(
          `UPDATE supermercado_invoice_items SET product_id = ?, variant_id = ? WHERE id = ?`,
          [newProductId, newVariantId, item.id]
        );
        item.product_id = newProductId;
        item.variant_id = newVariantId;
      }
    }

    // 2. Crear o reutilizar ciclo (existingCycleId ya fue verificado arriba)
    let cycleId: number = existingCycleId;
    if (!cycleId) {
      const [cycleResult] = await conn.execute(
        `INSERT INTO supermercado_cycles
           (stage_id, status_changed_at, closed_at, organization_id)
         VALUES (
           (SELECT id FROM supermercado_stages WHERE name = 'CLOSED' AND organization_id = ? LIMIT 1),
           COALESCE(?, UTC_TIMESTAMP()),
           COALESCE(?, UTC_TIMESTAMP()),
           ?
         )`,
        [organizationId, invoice.invoice_date, invoice.invoice_date, organizationId]
      ) as unknown as [ResultSetHeader, unknown];
      cycleId = (cycleResult as ResultSetHeader).insertId;
    }

    // 3. Crear receipt
    const receiptDate = invoice.invoice_date
      ? `${invoice.invoice_date} 12:00:00`
      : null;

    const [receiptResult] = await conn.execute(
      `INSERT INTO supermercado_receipts (cycle_id, received_at)
       VALUES (?, COALESCE(?, UTC_TIMESTAMP()))`,
      [cycleId, receiptDate]
    ) as unknown as [ResultSetHeader, unknown];
    const receiptId: number = (receiptResult as ResultSetHeader).insertId;

    // 4. Crear receipt_items solo para ítems con product_id válido
    const validItems = rawItems.filter((i: DbInvoiceItem) => i.product_id);
    if (validItems.length > 0) {
      const ph = validItems.map(() => '(?, ?, ?, ?, ?)').join(', ');
      const vals: (number | null)[] = [];
      for (const i of validItems) {
        vals.push(
          receiptId,
          i.product_id,
          i.variant_id ?? null,
          Math.round(i.quantity),
          Math.round(i.quantity)
        );
      }
      await conn.execute(
        `INSERT INTO supermercado_receipt_items
           (receipt_id, product_id, variant_id, requested_quantity, received_quantity)
         VALUES ${ph}`,
        vals
      );
    }

    // 5. Actualizar la factura
    const matchedCount = rawItems.filter((i: DbInvoiceItem) =>
      ['AUTO_MATCHED','MANUAL_MATCHED','NEW_PRODUCT'].includes(i.match_status ?? '') && i.product_id
    ).length;

    await conn.execute(
      `UPDATE supermercado_invoices
       SET imported_at    = UTC_TIMESTAMP(),
           cycle_id       = ?,
           items_matched  = ?,
           items_created  = ?
       WHERE id = ? AND organization_id = ?`,
      [cycleId, matchedCount, itemsCreated, invoiceId, organizationId]
    );

    await conn.commit();

    res.json({
      success: true,
      cycle_id:      cycleId,
      receipt_id:    receiptId,
      items_created: itemsCreated,
      items_imported: validItems.length,
    });
  } catch (err) {
    await conn.rollback();
    const error = err as Error;
    console.error('[invoices/import] error:', error);
    res.status(500).json({ error: error?.message ?? 'Error al importar factura' });
  } finally {
    conn.release();
  }
});

// ─── GET /:id/pdf — servir archivo PDF ───────────────────────────────────────

router.get('/:id/pdf', async (req: Request, res: Response): Promise<void> => {
  const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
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
  const organizationId = req.organizationId ?? DEFAULT_ORGANIZATION_ID;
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
