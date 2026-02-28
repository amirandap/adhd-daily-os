/**
 * parsers/sirena.ts
 * Parser para facturas de La Sirena / Grupo Ramos (República Dominicana).
 *
 * Formato columnar (una línea de ítem):
 *   [E ][SECCIÓN ]NOMBRE_PRODUCTO  CANT (Uni|Lib|Und)  PRECIO  DCTO  ITBIS  TOTAL
 *
 * - Prefijo "E" = producto exento de ITBIS (se elimina del nombre limpio)
 * - Cantidades usan coma como separador decimal: "3,15 Lib" → 3.15 lb
 * - Los nombres de producto pueden ocupar 2–3 líneas cuando se cortan por página
 * - DCTO es el descuento de línea; fórmula esperada: TOTAL = qty×precio − dcto
 */

import type { InvoiceParser, InvoiceMeta, RawItem, QCResult } from './types.js';
import { normalizeUnit, toBaseValue } from '../units.js';

// ─── Detección ────────────────────────────────────────────────────────────────

const DETECT_RE = /grupo\s+ramos|la\s+sirena|la\s+colmena/i;

// ─── Secciones de producto ────────────────────────────────────────────────────
// Aparecen en la misma línea que el primer ítem de esa sección.
// Orden importa: "FRUTAS Y VEGETALES" debe ir antes de "FRUTAS".

const GR_SECTION_RE = new RegExp(
  '^(' + [
    'FRUTAS Y VEGETALES', 'CUIDADO PERSONAL', 'OTROS CARGOS',
    'ABARROTES', 'FRESCOS', 'CARNES', 'BEBIDAS',
    'PANADERÍA', 'PANADERIA', 'LÁCTEOS', 'LACTEOS',
    'LIMPIEZA', 'CONGELADOS', 'DELI', 'OTROS',
  ].join('|') + ')\\s+',
  'i',
);

function stripSectionPrefix(line: string): string {
  return line.replace(GR_SECTION_RE, '');
}

// ─── Regexes ──────────────────────────────────────────────────────────────────

/**
 * Línea de ítem completa (tras join de líneas partidas y strip de sección/E).
 * Grupos:
 *   1 = prefijo exento "E "  (opcional)
 *   2 = nombre del producto   (lazy, captura hasta que aparece la columna qty)
 *   3 = cantidad
 *   4 = unidad (Uni | Lib | Und)
 *   5 = precio unitario
 *   6 = descuento de línea
 *   7 = ITBIS
 *   8 = total de línea
 */
const GR_ITEM_RE =
  /^(E\s+)?([\w\s\(\)\/\.,\-\%\#'"áéíóúüñÁÉÍÓÚÜÑ]{4,}?)\s+(\d+[,.]?\d*)\s+(Uni|Lib|Und)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s*$/;

/** Líneas a ignorar: encabezados, totales, metadatos */
const SKIP_RE = new RegExp(
  [
    '^(E?\\s*Producto|Cant\\.|Precio|Desc\\.|ITBIS|Total\\s|Subtotal|Descuento)',
    '^(Fecha|NCF:|RNC:|Cliente:|Pedido|Método|Página|--\\s*\\d)',
    '^(Av\\.|Código|Firma|FACTURA|FISCAL|GRUPO\\s+RAMOS|NOVO|ELECTRÓNICA)',
    '^(Domingo|PROMP|Comentarios|Forma\\s+Pago)',
    '^\\$|^[\\d,\\.\\s]+$|^\\d{2}-\\d{2}-\\d{4}',
    '\\bseguridad\\b|Tarjeta\\s+de|Firma\\s+Digital',
    '^\\s*$',
  ].join('|'),
  'i',
);

/** Línea que termina con un decimal (precio/total) */
const NUMERIC_TAIL = /\d+[,.]\d+\s*$/;

/** Línea que tiene columna de unidad */
const HAS_UNIT = /\b(Uni|Lib|Und)\b/;

/**
 * Extrae el tamaño del envase del nombre del producto:
 *   "MAIZ LATA 425 GR" → { size: 425, unit: 'gr' }
 *   "ACEITE 64 OZ"     → { size: 64,  unit: 'oz' }
 *   "ZERCA 1/2 GL"     → { size: 0.5, unit: 'gl' }
 */
const PACK_FRAC_RE = /\b(\d+)\/(\d+)\s*(GR|KG|G|OZ|LB|L|LT|ML|GL|CC)\b/i;
const PACK_SIZE_RE = /\b(\d+(?:[.,]\d+)?)\s*(GR|KG|G|OZ|LB|L|LT|ML|GL|CC)\b/i;

function parsePackSize(name: string): { size: number; unit: string } | null {
  const frac = name.match(PACK_FRAC_RE);
  if (frac) return { size: parseInt(frac[1]) / parseInt(frac[2]), unit: frac[3].toLowerCase() };
  const m = name.match(PACK_SIZE_RE);
  if (m) return { size: parseFloat(m[1].replace(',', '.')), unit: m[2].toLowerCase() };
  return null;
}

// ─── Helpers numéricos ────────────────────────────────────────────────────────

/** "3,15" → 3.15  |  "3" → 3 */
function parseQty(s: string): number {
  return parseFloat(s.replace(',', '.'));
}

/** "1,428.68" → 1428.68 */
function parsePrice(s: string): number {
  return parseFloat(s.replace(/,/g, ''));
}

// ─── Quality-control helpers ──────────────────────────────────────────────────

/** Tolerance for math checks: 2% of amount or 1 monetary unit, whichever is larger. */
function mathTolerance(amount: number): number {
  return Math.max(1.0, Math.abs(amount) * 0.02);
}

/**
 * Validates one item's numeric columns.
 * Returns an array of human-readable warning strings (empty = clean).
 *
 * @param qty       quantity
 * @param price     unit_price (precio column)
 * @param disc      discount (dcto column) — already the LINE total discount
 * @param total     total_price column
 * @param rawDesc   product name (for error messages)
 */
function validateItemMath(
  qty: number, price: number, disc: number, total: number,
): string[] {
  const warnings: string[] = [];

  if (isNaN(qty)   || qty   <= 0) warnings.push(`qty inválido: ${qty}`);
  if (isNaN(price) || price <= 0) warnings.push(`precio inválido: ${price}`);
  if (isNaN(total) || total <= 0) warnings.push(`total inválido: ${total}`);
  if (isNaN(disc)  || disc  <  0) warnings.push(`descuento inválido: ${disc}`);

  if (warnings.length === 0) {
    // Expected: qty × price − disc ≈ total
    const expected = +(qty * price - disc).toFixed(2);
    const delta    = Math.abs(expected - total);
    if (delta > mathTolerance(total)) {
      warnings.push(
        `discrepancia matemática: ${qty}×${price}−${disc}=${expected} ≠ total=${total} (Δ${delta.toFixed(2)})`
      );
    }
  }

  return warnings;
}

// ─── Metadatos ────────────────────────────────────────────────────────────────

const DR_MONTH: Record<string, string> = {
  ene:'01', feb:'02', mar:'03', abr:'04', may:'05', jun:'06',
  jul:'07', ago:'08', sep:'09', oct:'10', nov:'11', dic:'12',
};

function extractInvoiceNumber(text: string): string | null {
  const patterns = [
    /NCF:\s*([A-Z]\d{11,15})/i,
    /Pedido\s+No\.?:?\s*([\w\-]+)/i,
    /(?:order|orden|invoice|factura)\s*[#n°:]*\s*([A-Z0-9\-]{4,30})/i,
    /[#n°]\s*([A-Z0-9\-]{4,30})/,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[1].trim();
  }
  return null;
}

function extractInvoiceDate(text: string): string | null {
  const patterns: Array<{ re: RegExp; parse: (m: RegExpMatchArray) => string | null }> = [
    {
      re: /Fecha\s+emisi[oó]n:\s*(\d{1,2})-([A-Z]{3})\.?-(\d{4})/i,
      parse: m => {
        const mo = DR_MONTH[m[2].toLowerCase().slice(0, 3)];
        return mo ? `${m[3]}-${mo}-${m[1].padStart(2, '0')}` : null;
      },
    },
    {
      re: /Fecha\s+emisi[oó]n:\s*(\d{2})-(\d{2})-(\d{4})/i,
      parse: m => `${m[3]}-${m[2]}-${m[1]}`,
    },
    { re: /(\d{4})-(\d{2})-(\d{2})/, parse: m => m[0] },
    {
      re: /(\d{1,2})\/(\d{1,2})\/(\d{4})/,
      parse: m => `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`,
    },
    {
      re: /(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+(?:de\s+)?(\d{4})/i,
      parse: m => {
        const months: Record<string, string> = {
          enero:'01', febrero:'02', marzo:'03', abril:'04', mayo:'05', junio:'06',
          julio:'07', agosto:'08', septiembre:'09', octubre:'10', noviembre:'11', diciembre:'12',
        };
        return `${m[3]}-${months[m[2].toLowerCase()]}-${m[1].padStart(2, '0')}`;
      },
    },
  ];
  for (const { re, parse } of patterns) {
    const m = text.match(re);
    if (m) { const r = parse(m); if (r) return r; }
  }
  return null;
}

function extractTotal(text: string): { amount: number | null; currency: string } {
  // Formato Grupo Ramos: "Total Factura $:\n11,428.68" o inline
  const grMatch = text.match(/Total\s+Factura\s+\$:\s*([\d,]+\.\d{2})/i);
  if (grMatch) return { amount: parsePrice(grMatch[1]), currency: 'DOP' };

  const patterns = [
    /(?:grand\s+total|total\s+amount|importe\s+total|total\s+general|total\s+factura)[:\s$]*\s*([\d,]+\.\d{2})/i,
    /TOTAL[:\s$]*\s*([\d,]+\.\d{2})/,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      const amount = parsePrice(m[1]);
      if (!isNaN(amount)) return { amount, currency: 'DOP' };
    }
  }
  return { amount: null, currency: 'DOP' };
}

// ─── Extracción de ítems ──────────────────────────────────────────────────────

function extractItems(text: string): RawItem[] {
  const rawLines = text.split('\n').map(l => l.trim());
  const items: RawItem[] = [];

  /**
   * Avanza pasando líneas en blanco y líneas de SKIP_RE.
   * Permite saltar encabezados de página que intercalan líneas entre
   * las partes de un producto cortado ("GALLETAS\n9 UDS.\n1 Uni ...").
   */
  function nextNonSkip(from: number): number {
    let j = from;
    while (j < rawLines.length && (!rawLines[j] || SKIP_RE.test(rawLines[j]))) j++;
    return j;
  }

  // ── Fase 1: join de líneas partidas ─────────────────────────────────────
  // Grupo Ramos corta nombres largos en 2–3 líneas en el PDF.
  // Estrategia: si una línea no tiene Uni/Lib ni cola decimal (→ incompleta),
  // la fusionamos con las siguientes hasta completar una línea con cola decimal.
  const joined: string[] = [];
  let i = 0;
  while (i < rawLines.length) {
    const line = rawLines[i];
    if (!line || SKIP_RE.test(line)) { i++; continue; }

    // Línea ya completa: tiene unidad Y cola decimal → no necesita join
    if (NUMERIC_TAIL.test(line) && HAS_UNIT.test(line)) {
      joined.push(line);
      i++;
      continue;
    }

    const j = nextNonSkip(i + 1);
    if (j >= rawLines.length) { joined.push(line); i++; continue; }

    const next = rawLines[j];
    if (NUMERIC_TAIL.test(next)) {
      // 2 partes: "NOMBRE PARTIDO" + "QTY Uni precio ..."
      joined.push(line + ' ' + next);
      i = j + 1;
    } else {
      // 3 partes: "NOMBRE" + "N UDS." + "QTY Uni precio ..."
      const k = nextNonSkip(j + 1);
      if (k < rawLines.length && NUMERIC_TAIL.test(rawLines[k])) {
        joined.push(line + ' ' + next + ' ' + rawLines[k]);
        i = k + 1;
      } else {
        joined.push(line);
        i++;
      }
    }
  }

  // ── Fase 2: match, extracción y QC por ítem ──────────────────────────────
  for (const line of joined) {
    if (SKIP_RE.test(line)) continue;

    // Retirar prefijo de sección antes de intentar el match
    const stripped = stripSectionPrefix(line);
    const m = stripped.match(GR_ITEM_RE) ?? line.match(GR_ITEM_RE);
    if (!m) continue;

    // m[1]=exempt  m[2]=name  m[3]=qty  m[4]=unit_column (ignorada)
    // m[5]=price   m[6]=disc  m[7]=itbis  m[8]=total
    const rawName = m[2].trim();
    // Eliminar "E " residual (ocurre cuando la sección fue DELI/OTROS + "E PRODUCTO")
    const name = rawName.startsWith('E ') ? rawName.slice(2).trim() : rawName;

    const qty   = parseQty(m[3]);
    const price = parsePrice(m[5]);
    const disc  = parsePrice(m[6]);
    const total = parsePrice(m[8]);

    const qc_warnings = validateItemMath(qty, price, disc, total);
    
    // Extraer pack size del nombre (ej: "MAIZ LATA 425 GR")
    const packSize = parsePackSize(name);
    const normalizedPackUnit = packSize ? normalizeUnit(packSize.unit) : 'unidad';
    const baseVal = packSize && normalizedPackUnit && normalizedPackUnit !== 'unidad'
      ? toBaseValue(packSize.size, packSize.unit)
      : null;

    items.push({
      raw_description:     name,        // ← clean name, not the raw line with numbers
      barcode:             null,
      item_code:           null,
      quantity:            qty,
      pack_size:           packSize?.size ?? 1,           // Si no se detecta, es 1 unidad
      pack_size_unit:      normalizedPackUnit ?? 'unidad', // Default a "unidad"
      pack_size_base_value: baseVal?.value ?? null,
      pack_size_base_unit:  baseVal?.unit  ?? null,
      unit_price:          price,
      total_price:         total,
      qc_warnings,
    });
  }

  return items;
}

// ─── Invoice-level QC ─────────────────────────────────────────────────────────

function validate(items: RawItem[], meta: InvoiceMeta): QCResult {
  const itemsWithWarnings = items.filter(it => it.qc_warnings.length > 0).length;
  const invoice_issues: string[] = [];

  if (meta.total_amount !== null && meta.total_amount > 0) {
    const sum = items.reduce((acc, it) => acc + (it.total_price ?? 0), 0);
    const delta = Math.abs(sum - meta.total_amount);
    // Allow 2% tolerance (delivery fees, rounding, page-break totals)
    const tolerance = Math.max(5.0, meta.total_amount * 0.02);
    if (delta > tolerance) {
      invoice_issues.push(
        `suma de ítems (${sum.toFixed(2)}) ≠ total factura (${meta.total_amount.toFixed(2)}): Δ${delta.toFixed(2)}`
      );
    }
  }

  return {
    passed:              itemsWithWarnings === 0 && invoice_issues.length === 0,
    invoice_issues,
    items_with_warnings: itemsWithWarnings,
  };
}

// ─── Implementación de InvoiceParser ─────────────────────────────────────────

export const SirenaParser: InvoiceParser = {
  name: 'La Sirena / Grupo Ramos',

  canParse(text: string): boolean {
    return DETECT_RE.test(text);
  },

  extractMeta(text: string): InvoiceMeta {
    const { amount, currency } = extractTotal(text);
    return {
      vendor:         'Grupo Ramos',
      invoice_number: extractInvoiceNumber(text),
      invoice_date:   extractInvoiceDate(text),
      total_amount:   amount,
      currency,
    };
  },

  extractItems,
  validate,
};
