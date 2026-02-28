/**
 * parsers/types.ts
 * Tipos compartidos e interfaz InvoiceParser que deben implementar todos los parsers.
 */

// ─── Raw item (antes del fuzzy-match) ─────────────────────────────────────────

export interface RawItem {
  raw_description: string;   // Clean product name (no raw numbers/columns)
  barcode:         string | null;
  item_code:       string | null;
  quantity:        number;
  /** Package size encoded in the product name (e.g. 425 from "MAIZ LATA 425 GR"). */
  pack_size:            number | null;
  /** Normalized unit of pack_size (convert-units key: 'g', 'kg', 'oz', 'lb', 'ml', 'l', 'gal', 'unidad'…). */
  pack_size_unit:       string | null;
  /** Pack size converted to canonical base unit (g for mass, ml for volume). Null for 'unidad'. */
  pack_size_base_value: number | null;
  /** Canonical base unit: 'g' for mass, 'ml' for volume. Null for 'unidad'. */
  pack_size_base_unit:  string | null;
  unit_price:           number | null;
  total_price:     number | null;
  /** Per-item QC warnings collected during parsing. Empty = clean. */
  qc_warnings:     string[];
}

// ─── Metadatos extraídos de la factura ───────────────────────────────────────

export interface InvoiceMeta {
  vendor:         string | null;
  invoice_number: string | null;
  invoice_date:   string | null; // ISO YYYY-MM-DD
  total_amount:   number | null;
  currency:       string;
}

// ─── Quality-control result ───────────────────────────────────────────────────

export interface QCResult {
  /** True when no item or invoice issues were found. */
  passed: boolean;
  /** Invoice-level issues (e.g. items sum ≠ declared total). */
  invoice_issues: string[];
  /** Number of items that carry at least one warning. */
  items_with_warnings: number;
}

// ─── Interfaz que todo parser debe implementar ───────────────────────────────

export interface InvoiceParser {
  /** Identificador legible, usado en logs y errores. */
  readonly name: string;

  /**
   * Devuelve true si este parser reconoce el texto crudo del PDF.
   * Se llama ANTES de elegir el parser; el primero que devuelva true "gana".
   */
  canParse(text: string): boolean;

  /** Extrae los metadatos de la factura (proveedor, fecha, total, etc.). */
  extractMeta(text: string): InvoiceMeta;

  /**
   * Extrae los ítems de línea del texto crudo.
   * Cada RawItem ya lleva qc_warnings con alertas de validación matemática.
   */
  extractItems(text: string): RawItem[];

  /**
   * Ejecuta controles de calidad a nivel de factura (suma de totales, etc.).
   * Opcional — implementar sólo cuando el parser conoce el formato esperado.
   */
  validate?(items: RawItem[], meta: InvoiceMeta): QCResult;
}
