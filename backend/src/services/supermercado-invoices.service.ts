/**
 * supermercado-invoices.service.ts
 * Capa de negocio de facturas del supermercado, extraída de
 * routes/supermercado-invoices.ts para dejar las rutas delgadas.
 *
 * Contiene:
 *  - guessSectionId / resolveSectionId — heurística de sección para productos nuevos
 *  - findOrCreateVariant             — matching/creación de variantes de producto
 *  - importInvoiceItems              — persistencia + creación de variantes al importar
 *
 * El comportamiento es idéntico al de los helpers inline originales.
 */

import { pool } from './mysql.js';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import type { PoolConnection } from 'mysql2/promise';

import { logger } from '../utils/logger.js';
// ─── Types ────────────────────────────────────────────────────────────────────

interface DbVariant extends RowDataPacket {
  id: number;
}

interface DbProduct extends RowDataPacket {
  name: string;
  preferred_variant_id: number | null;
}

interface DbSection extends RowDataPacket {
  id: number;
}

export interface DbInvoice extends RowDataPacket {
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

export interface DbInvoiceItem extends RowDataPacket {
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

// ─── Helper: detectar sección para producto nuevo ─────────────────────────────

const SECTION_KEYWORDS: Array<{ keywords: RegExp; section_id: number }> = [
  { keywords: /leche|yogur|queso|mantequilla|crema|huevo|jamón|jamon|pollo fresco|tomate|brocoli|brócoli|cilantro|zana|cebolla|guineo|muslo/i, section_id: 1 },
  { keywords: /pollo|carne|cerdo|pescado|camarón|camaron|filete|helado|congelad/i, section_id: 2 },
  { keywords: /arroz|frijol|pasta|salsa|aceite|vinagre|azúcar|azucar|harina|atún|atun|avena|café|cafe|cereal/i, section_id: 3 },
  { keywords: /detergente|jabón|jabon|shampoo|papel|servilleta|bolsa|cloro|suavizante|colgate|pañal|panal/i, section_id: 4 },
  { keywords: /agua|jugo|refresco|soda|gaseosa|cerveza|vino|leche.*uht|batido/i, section_id: 5 },
  { keywords: /pan|galleta|snack|tortilla|cereal|granola|palomita/i, section_id: 6 },
];

export function guessSectionId(name: string): number {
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
export async function resolveSectionId(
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

// ─── findOrCreateVariant ──────────────────────────────────────────────────────

/**
 * Helper: Encuentra o crea una variant para un producto genérico basándose en los datos del invoice item
 */
export async function findOrCreateVariant(
  productId: number,
  barcode: string | null,
  packSize: number | null,
  packSizeUnit: string | null,
  packSizeBaseValue: number | null,
  packSizeBaseUnit: string | null,
  _rawDescription: string,
  organizationId: string
): Promise<number> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Lock de la fila del producto: serializa find-or-create concurrentes del mismo producto.
    const [productRows] = await conn.execute(
      `SELECT name, preferred_variant_id FROM supermercado_products WHERE id = ? AND organization_id = ? FOR UPDATE`,
      [productId, organizationId]
    );
    const product = (productRows as DbProduct[])[0];

    // 1. Si hay barcode, buscar variant con ese barcode
    if (barcode) {
      const [rows] = await conn.execute(
        `SELECT id FROM supermercado_product_variants
         WHERE product_id = ? AND barcode = ? AND active = 1 AND organization_id = ? LIMIT 1`,
        [productId, barcode, organizationId]
      );
      const variants = rows as DbVariant[];
      if (variants.length > 0) {
        await conn.commit();
        return variants[0].id;
      }
    }

    // 2. Si hay pack_size, buscar variant con tamaño exacto
    if (packSize && packSizeUnit) {
      const [rows] = await conn.execute(
        `SELECT id FROM supermercado_product_variants
         WHERE product_id = ? AND pack_size = ? AND pack_size_unit = ? AND active = 1 AND organization_id = ?
         LIMIT 1`,
        [productId, packSize, packSizeUnit, organizationId]
      );
      const variants = rows as DbVariant[];
      if (variants.length > 0) {
        await conn.commit();
        return variants[0].id;
      }
    }

    // 3. Variant preferida del producto
    const preferredVariantId = product?.preferred_variant_id;
    if (preferredVariantId) {
      await conn.commit();
      return preferredVariantId;
    }

    // 4. Crear nueva variant
    const productName = product?.name || 'Unknown';
    const variantName = packSize && packSizeUnit ? `${productName} ${packSize}${packSizeUnit}` : productName;

    let insertResult: ResultSetHeader;
    try {
      [insertResult] = await conn.execute<ResultSetHeader>(
        `INSERT INTO supermercado_product_variants
          (product_id, name, barcode, pack_size, pack_size_unit, pack_size_base_value, pack_size_base_unit, active, organization_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [productId, variantName, barcode, packSize, packSizeUnit, packSizeBaseValue, packSizeBaseUnit, organizationId]
      );
    } catch (err) {
      // Con la migración 020 (UNIQUE product_id+barcode) un duplicado, p. ej. una
      // variante INACTIVA con ese barcode que el SELECT de arriba no ve, lanza
      // ER_DUP_ENTRY: se reutiliza esa fila. Sin la migración nunca ocurre.
      if (barcode && (err as { code?: string })?.code === 'ER_DUP_ENTRY') {
        const [dupRows] = await conn.execute(
          `SELECT id FROM supermercado_product_variants
           WHERE product_id = ? AND barcode = ? AND organization_id = ? ORDER BY active DESC, id ASC LIMIT 1`,
          [productId, barcode, organizationId]
        );
        const dup = (dupRows as DbVariant[])[0];
        if (dup) {
          await conn.commit();
          return dup.id;
        }
      }
      throw err;
    }
    const newVariantId = insertResult.insertId;

    // El producto no tenía preferred_variant_id: esta pasa a ser la preferida
    await conn.execute(
      `UPDATE supermercado_products SET preferred_variant_id = ? WHERE id = ? AND organization_id = ?`,
      [newVariantId, productId, organizationId]
    );

    await conn.commit();
    logger.info(`[findOrCreateVariant] Created variant ${newVariantId} for product ${productId}`);
    return newVariantId;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// ─── importInvoiceItems ───────────────────────────────────────────────────────

/**
 * Resultado del import: o un error con status HTTP a devolver, o el payload de éxito.
 * La ruta traduce esto a la respuesta HTTP, preservando los códigos originales
 * (404 no encontrada, 409 ya importada, 400 cycle_id inválido, 500 error interno).
 */
export type ImportInvoiceResult =
  | { ok: false; status: number; error: string }
  | {
      ok: true;
      cycleId: number;
      receiptId: number;
      itemsCreated: number;
      itemsImported: number;
    };

/**
 * Importa los ítems de una factura al historial del supermercado:
 *  1. Crea productos nuevos para ítems marcados como NEW_PRODUCT.
 *  2. Crea un cycle CLOSED (o usa uno existente indicado en existingCycleId).
 *  3. Crea un receipt vinculado al cycle con la fecha de la factura.
 *  4. Crea receipt_items para cada ítem matcheado/nuevo.
 *  5. Actualiza la factura (imported_at, cycle_id, items_created).
 *
 * Maneja la transacción por completo (begin/commit/rollback/release).
 */
export async function importInvoiceItems(
  invoiceId: number,
  organizationId: string,
  existingCycleId: number | undefined
): Promise<ImportInvoiceResult> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Cargar factura
    const [[invoice]] = await conn.execute(
      `SELECT * FROM supermercado_invoices WHERE id = ? AND organization_id = ? FOR UPDATE`, [invoiceId, organizationId]
    ) as unknown as [DbInvoice[], ResultSetHeader];

    if (!invoice) {
      await conn.rollback();
      return { ok: false, status: 404, error: 'Factura no encontrada' };
    }
    if (invoice.imported_at) {
      await conn.rollback();
      return { ok: false, status: 409, error: 'Esta factura ya fue importada' };
    }

    // Claim atómico: solo una importación concurrente gana este UPDATE; la otra
    // espera el lock de fila y luego ve imported_at != NULL (affectedRows = 0).
    const [claim] = await conn.execute(
      `UPDATE supermercado_invoices SET imported_at = UTC_TIMESTAMP()
       WHERE id = ? AND organization_id = ? AND imported_at IS NULL`,
      [invoiceId, organizationId]
    );
    if ((claim as ResultSetHeader).affectedRows === 0) {
      await conn.rollback();
      return { ok: false, status: 409, error: 'Esta factura ya fue importada' };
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
        return { ok: false, status: 400, error: 'Invalid cycle_id' };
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
    let cycleId: number = existingCycleId as number;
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

    return {
      ok: true,
      cycleId,
      receiptId,
      itemsCreated,
      itemsImported: validItems.length,
    };
  } catch (err) {
    await conn.rollback();
    const error = err as Error;
    logger.error('[invoices/import] error:', error);
    return { ok: false, status: 500, error: error?.message ?? 'Error al importar factura' };
  } finally {
    conn.release();
  }
}
