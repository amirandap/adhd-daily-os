/**
 * parsers/generic.ts
 * Parser de último recurso para PDFs de proveedores desconocidos.
 * Usa heurísticas simples para extraer ítems cuando no existe un parser específico.
 */

import type { InvoiceParser, InvoiceMeta, RawItem } from './types.js';

// ─── Metadatos genéricos ──────────────────────────────────────────────────────

function extractInvoiceNumber(text: string): string | null {
  const patterns = [
    /NCF:\s*([A-Z]\d{11,15})/i,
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
  // ISO YYYY-MM-DD
  const iso = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return iso[0];

  // DD/MM/YYYY
  const dmy = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2,'0')}-${dmy[1].padStart(2,'0')}`;

  return null;
}

function extractTotal(text: string): { amount: number | null; currency: string } {
  const patterns = [
    /(?:grand\s+total|total\s+amount|importe\s+total|total\s+general|total\s+factura)[:\s$]*\s*([\d,]+\.\d{2})/i,
    /TOTAL[:\s$]*\s*([\d,]+\.\d{2})/,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      const amount = parseFloat(m[1].replace(/,/g, ''));
      if (!isNaN(amount)) return { amount, currency: 'USD' };
    }
  }
  return { amount: null, currency: 'USD' };
}

function detectVendor(text: string): string | null {
  const VENDOR_PATTERNS: Array<{ pattern: RegExp; name: string }> = [
    { pattern: /pricesmart/i,      name: 'PriceSmart' },
    { pattern: /costco/i,          name: 'Costco' },
    { pattern: /walmart/i,         name: 'Walmart' },
    { pattern: /amazon/i,          name: 'Amazon' },
    { pattern: /makro/i,           name: 'Makro' },
    { pattern: /automercado/i,     name: 'AutoMercado' },
    { pattern: /perimercados/i,    name: 'Perimercados' },
    { pattern: /mas\s*x\s*menos/i, name: 'Más x Menos' },
  ];
  for (const { pattern, name } of VENDOR_PATTERNS) {
    if (pattern.test(text)) return name;
  }
  return null;
}

// ─── Extracción de ítems (heurística) ────────────────────────────────────────

const SKIP_RE = /^\s*$|^(subtotal|total|tax|iva|itbis|descuento|discount|fecha|date|invoice|factura|página|page)\b/i;
const UNIT_RE = /(\d+(?:\.\d+)?)\s*(lb|oz|kg|g\b|ml|l\b|ltr|lts|un\b|pk\b|ct\b|ea\b)/i;

function extractItems(text: string): RawItem[] {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l);
  const items: RawItem[] = [];

  // Pattern B: DESC  QTY  PRICE
  const GENERIC_B = /^(.{5,80}?)\s{2,}(\d+(?:\.\d+)?)\s+([\d,]+\.\d{2})\s*$/;
  // Pattern C: DESC  PRICE  (sin qty explícito)
  const GENERIC_C = /^(.{5,80}?)\s{3,}([\d,]+\.\d{2})\s*$/;

  for (const line of lines) {
    if (SKIP_RE.test(line)) continue;

    const mB = line.match(GENERIC_B);
    if (mB) {
      const desc = mB[1].trim();
      if (desc.length >= 4 && !/^[\d\s.,]+$/.test(desc)) {
        items.push({
          raw_description: line,
          barcode: null, item_code: null,
          quantity:   parseFloat(mB[2]),
          pack_size:            1,
          pack_size_unit:       'unidad',
          pack_size_base_value: null,
          pack_size_base_unit:  null,
          unit_price: parseFloat(mB[3].replace(/,/g, '')),
          total_price: null,
          qc_warnings: [],
        });
        continue;
      }
    }

    const mC = line.match(GENERIC_C);
    if (mC) {
      const desc = mC[1].trim();
      if (desc.length >= 4 && !/^[\d\s.,]+$/.test(desc)) {
        items.push({
          raw_description: line,
          barcode: null, item_code: null,
          quantity: 1,
          pack_size:            1,
          pack_size_unit:       'unidad',
          pack_size_base_value: null,
          pack_size_base_unit:  null,
          unit_price: null,
          total_price: parseFloat(mC[2].replace(/,/g, '')),
          qc_warnings: [],
        });
      }
    }
  }

  return items;
}

// ─── Implementación de InvoiceParser ─────────────────────────────────────────

export const GenericParser: InvoiceParser = {
  name: 'Generic (fallback)',

  /** El parser genérico siempre acepta — es el último en la cadena. */
  canParse(_text: string): boolean {
    return true;
  },

  extractMeta(text: string): InvoiceMeta {
    const { amount, currency } = extractTotal(text);
    return {
      vendor:         detectVendor(text),
      invoice_number: extractInvoiceNumber(text),
      invoice_date:   extractInvoiceDate(text),
      total_amount:   amount,
      currency,
    };
  },

  extractItems,
};
