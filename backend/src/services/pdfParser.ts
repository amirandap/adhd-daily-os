/**
 * pdfParser.ts
 * Dispatcher de parsers de factura PDF.
 *
 * Flujo:
 *  1. pdf-parse extrae el texto crudo del PDF.
 *  2. Se elige el primer InvoiceParser cuyo canParse() devuelva true.
 *  3. El parser extrae metadatos e ítems.
 *  4. Fuzzy-match contra los productos existentes en DB.
 *
 * Para agregar un nuevo proveedor crea parsers/<vendor>.ts implementando
 * InvoiceParser y añádelo a PARSERS[] antes de GenericParser.
 */

// pdf-parse v2 — ESM named export: new PDFParse({ data }) then .getText()
import { PDFParse } from 'pdf-parse';

import { pool }          from './mysql.js';
import { SirenaParser }  from './parsers/sirena.js';
import { GenericParser } from './parsers/generic.js';
import type { InvoiceParser, RawItem } from './parsers/types.js';

import { logger } from '../utils/logger.js';
// ─── Tipos públicos ───────────────────────────────────────────────────────────

export interface ParsedInvoiceItem {
  raw_description: string;
  matched_name:    string | null;
  product_id:      number | null;  // Generic product ID (for backward compatibility)
  variant_id:      number | null;  // Specific variant ID (new)
  quantity:        number;
  /** Package size per unit (e.g. 425 for a 425 GR item, or 1 for 'unidad'). */
  pack_size:            number | null;
  /** Normalized unit for pack_size (convert-units key: 'g', 'oz', 'ml', 'l', 'gal', 'unidad'…). */
  pack_size_unit:       string | null;
  /** Pack size converted to canonical base unit (g for mass, ml for volume). Null for 'unidad'. */
  pack_size_base_value: number | null;
  /** Canonical base unit: 'g' for mass, 'ml' for volume. Null for 'unidad'. */
  pack_size_base_unit:  string | null;
  unit_price:           number | null;
  total_price:     number | null;
  barcode:         string | null;
  item_code:       string | null;
  match_status:    'UNMATCHED' | 'AUTO_MATCHED' | 'NEW_PRODUCT';
  match_score:     number | null;
  sort_order:      number;
}

export interface ParsedInvoice {
  vendor:         string | null;
  invoice_number: string | null;
  invoice_date:   string | null; // ISO date YYYY-MM-DD
  total_amount:   number | null;
  currency:       string;
  raw_text:       string;
  items:          ParsedInvoiceItem[];
  parse_status:   'PARSED' | 'PARTIAL' | 'ERROR';
  parse_error:    string | null;
  parser_used:    string;        // nombre del parser que procesó el PDF
  /** QC warnings produced by parser.validate() — empty array means clean. */
  qc_warnings:    string[];
}

// ─── Registro de parsers ──────────────────────────────────────────────────────
// El dispatcher itera en orden y usa el primero cuyo canParse() devuelva true.
// GenericParser SIEMPRE devuelve true → debe ir al final.

const PARSERS: InvoiceParser[] = [
  SirenaParser,
  // ↑ Agregar nuevos parsers aquí, antes de GenericParser
  GenericParser,
];

// ─── Fuzzy match (Dice coefficient) ──────────────────────────────────────────

function bigrams(s: string): Set<string> {
  const set = new Set<string>();
  const clean = s.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
  for (let i = 0; i < clean.length - 1; i++) {
    set.add(clean.slice(i, i + 2));
  }
  return set;
}

function diceScore(a: string, b: string): number {
  const sa = bigrams(a);
  const sb = bigrams(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let intersection = 0;
  for (const g of sa) { if (sb.has(g)) intersection++; }
  return (2 * intersection) / (sa.size + sb.size);
}

/** Normaliza una descripción para mejorar el matching */
function normalizeDesc(s: string): string {
  return s
    .toLowerCase()
    .replace(/\d+(\.\d+)?\s*(lb|oz|kg|g|ml|l|un|pk|ct|ea)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ─── Fuzzy match contra variantes de productos existentes ─────────────────────

interface DbProductVariant {
  id: number;                // variant_id
  product_id: number;        // producto genérico
  product_name: string;      // nombre del producto genérico ("Leche evaporada")
  variant_name: string | null; // nombre de la variante ("Carnation 410ml")
  brand: string | null;      // marca ("Carnation")
  barcode: string | null;    // un solo barcode por variante
}

async function loadProducts(organizationId: string): Promise<DbProductVariant[]> {
  const [rows] = await pool.execute(
    `SELECT
       spv.id,
       spv.product_id,
       sp.name AS product_name,
       spv.name AS variant_name,
       spv.brand,
       spv.barcode
     FROM supermercado_product_variants spv
     INNER JOIN supermercado_products sp ON sp.id = spv.product_id AND sp.organization_id = spv.organization_id
     WHERE spv.active = 1 AND sp.active = 1 AND spv.organization_id = ?`,
    [organizationId]
  );
  return (rows as unknown[]).map(r => {
    const row = r as Record<string, unknown>;
    return {
      id:           row.id as number,
      product_id:   row.product_id as number,
      product_name: row.product_name as string,
      variant_name: (row.variant_name as string) || null,
      brand:        (row.brand as string) || null,
      barcode:      (row.barcode as string) || null,
    };
  });
}

const MIN_MATCH_SCORE = 0.45;

function matchProduct(
  rawDesc: string,
  barcode: string | null,
  products: DbProductVariant[]
): { product: DbProductVariant | null; score: number } {
  // 1. Exact barcode match (highest priority)
  if (barcode) {
    const exactMatch = products.find(p => p.barcode === barcode);
    if (exactMatch) return { product: exactMatch, score: 1 };
  }

  // 2. Fuzzy match against variant name, product name, and brand
  const normalized = normalizeDesc(rawDesc);
  let best: DbProductVariant | null = null;
  let bestScore = 0;

  for (const p of products) {
    // Try matching against:
    // - product_name (generic)
    // - variant_name (specific, if exists)
    // - brand (if exists)
    const scores = [
      diceScore(normalized, p.product_name),
      p.variant_name ? diceScore(normalized, p.variant_name) : 0,
      p.brand ? diceScore(normalized, p.brand) : 0,
    ];
    const score = Math.max(...scores);
    if (score > bestScore) { bestScore = score; best = p; }
  }

  return bestScore >= MIN_MATCH_SCORE
    ? { product: best, score: bestScore }
    : { product: null, score: bestScore };
}

// ─── Función principal (dispatcher) ──────────────────────────────────────────

export async function parsePdfInvoice(buffer: Buffer, organizationId: string): Promise<ParsedInvoice> {
  let rawText = '';

  // 1. Extraer texto crudo del PDF
  try {
    const pdfParser = new PDFParse({ data: buffer, verbosity: 0 });
    const result = await pdfParser.getText();
    rawText = result.text;
    await pdfParser.destroy();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      vendor: null, invoice_number: null, invoice_date: null,
      total_amount: null, currency: 'USD', raw_text: '',
      items: [], parse_status: 'ERROR',
      parse_error: `pdf-parse error: ${msg}`,
      parser_used: 'none',
      qc_warnings: [],
    };
  }

  // 2. Elegir parser
  const parser = PARSERS.find(p => p.canParse(rawText)) ?? GenericParser;
  logger.info(`[pdfParser] usando parser: ${parser.name}`);

  // 3. Extraer metadatos e ítems
  const meta     = parser.extractMeta(rawText);
  const rawItems = parser.extractItems(rawText);

  if (rawItems.length === 0) {
    return {
      ...meta,
      raw_text: rawText,
      items: [],
      parse_status: 'PARTIAL',
      parse_error: 'No se encontraron ítems de línea en el PDF. Puede requerir matching manual.',
      parser_used: parser.name,
      qc_warnings: [],
    };
  }

  // 4. Fuzzy-match contra productos existentes
  const products = await loadProducts(organizationId);

  const items: ParsedInvoiceItem[] = rawItems.map((raw: RawItem, idx: number) => {
    const { product, score } = matchProduct(raw.raw_description, raw.barcode, products);
    const match_status: ParsedInvoiceItem['match_status'] = product ? 'AUTO_MATCHED' : 'UNMATCHED';

    // Build matched_name: prefer variant_name, then product_name, include brand if available
    let matched_name: string | null = null;
    if (product) {
      const name = product.variant_name || product.product_name;
      matched_name = product.brand ? `${name} - ${product.brand}` : name;
    }

    return {
      ...raw,
      variant_id:   product?.id ?? null,           // Specific variant ID
      product_id:   product?.product_id ?? null,   // Generic product ID
      matched_name,
      match_status,
      match_score:  score > 0 ? Math.round(score * 100) : null,
      sort_order:   idx,
    };
  });

  // ── QC validation ────────────────────────────────────────────────────────
  const qcWarnings: string[] = [];

  if (parser.validate) {
    const qc = parser.validate(rawItems, meta);

    // Collect per-item warnings
    const itemWarnings = rawItems
      .flatMap((it, idx) =>
        it.qc_warnings.map(w => `[#${idx + 1} "${it.raw_description.slice(0, 30)}"] ${w}`)
      );

    // Collect invoice-level warnings
    const allWarnings = [...qc.invoice_issues, ...itemWarnings];
    qcWarnings.push(...allWarnings);

    if (allWarnings.length > 0) {
      console.warn(
        `[pdfParser/${parser.name}] QC: ${qc.items_with_warnings} ítem(s) con avisos, ` +
        `${qc.invoice_issues.length} avisos de factura:\n` +
        allWarnings.map(w => `  ⚠ ${w}`).join('\n')
      );
    } else {
      logger.info(`[pdfParser/${parser.name}] QC: ✓ sin avisos`);
    }
  }

  return {
    ...meta,
    raw_text:     rawText,
    items,
    parse_status: 'PARSED',
    parse_error:  null,
    parser_used:  parser.name,
    qc_warnings:  qcWarnings,
  };
}
