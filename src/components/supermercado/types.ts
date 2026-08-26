// ─── Shared types ────────────────────────────────────────────────────────────

export interface CycleItem {
  id: number;
  cycleId: number;
  productId: number;
  toBuy: number;
  requestedQuantity: number;
  productName: string;
  defaultQuantity: number;
  sectionName: string;
  sectionSortOrder: number;
  productSortOrder: number;
  preferredStore: string | null;
  maxPrice: number | null;
}

// ─── Utility: group by section ───────────────────────────────────────────────

export function groupBySection<T extends { sectionName: string; sectionSortOrder: number }>(
  items: T[]
): Array<{ section: string; items: T[] }> {
  const map = new Map<string, { order: number; items: T[] }>();
  for (const item of items) {
    if (!map.has(item.sectionName)) {
      map.set(item.sectionName, { order: item.sectionSortOrder, items: [] });
    }
    map.get(item.sectionName)!.items.push(item);
  }
  return Array.from(map.entries())
    .sort((a, b) => a[1].order - b[1].order)
    .map(([section, { items }]) => ({ section, items }));
}

// ─── Utility: group by preferred store ──────────────────────────────────────

export const NO_STORE_LABEL = 'Sin tienda asignada';

export function groupByStore(items: CycleItem[]): Array<{ store: string; items: CycleItem[] }> {
  const map = new Map<string, CycleItem[]>();
  for (const item of items) {
    const key = item.preferredStore?.trim() || NO_STORE_LABEL;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(item);
  }
  // Named stores first, then fallback group last
  const entries = Array.from(map.entries());
  entries.sort((a, b) => {
    if (a[0] === NO_STORE_LABEL) return 1;
    if (b[0] === NO_STORE_LABEL) return -1;
    return a[0].localeCompare(b[0]);
  });
  return entries.map(([store, items]) => ({ store, items }));
}

// ─── Product-management types (from SupermercadoProductsView) ────────────────

export interface Section {
  id: number;
  name: string;
  sortOrder: number;
}

export interface BarcodeEntry {
  code: string;
  brand: string;
}

export interface Product {
  id: number;
  sectionId: number;
  sectionName: string;
  name: string;
  alias: string | null;
  active: number;
  sortOrder: number;
  defaultQuantity: number;
  frequencyDays: number | null;
  pending: number;
  preferredStore: string | null;
  maxPrice: number | null;
  barcodes: BarcodeEntry[] | null;
}

export type ProductDraft = Omit<Product, 'id' | 'sectionName'>;

export const EMPTY_DRAFT: ProductDraft = {
  sectionId: 0,
  name: '',
  alias: null,
  active: 1,
  sortOrder: 0,
  defaultQuantity: 1,
  frequencyDays: null,
  pending: 0,
  preferredStore: null,
  maxPrice: null,
  barcodes: null,
};

// ─── Invoice types (from SupermercadoInvoicesView) ───────────────────────────

export type MatchStatus = 'UNMATCHED' | 'AUTO_MATCHED' | 'MANUAL_MATCHED' | 'NEW_PRODUCT' | 'SKIPPED';
export type ParseStatus = 'PENDING' | 'PARSED' | 'PARTIAL' | 'ERROR';

export interface InvoiceProductOption {
  id:          number;  // productId genérico
  name:        string;  // "Sal", "Leche evaporada"
  sectionName: string | null;
}

export interface Invoice {
  id: number;
  originalName: string;
  storedFilename: string;
  vendor: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  totalAmount: number | null;
  currency: string;
  parseStatus: ParseStatus;
  parseError: string | null;
  itemsTotal: number;
  itemsMatched: number;
  itemsCreated: number | null;
  uploadedAt: string;
  importedAt: string | null;
  cycleId: number | null;
}

export interface InvoiceItem {
  id: number;
  invoiceId: number;
  productId: number | null;
  rawDescription: string;
  matchedName: string | null;
  quantity: number;
  packSize: number | null;
  packSizeUnit: string | null;
  packSizeBaseValue: number | null;
  packSizeBaseUnit: string | null;
  unitPrice: number | null;
  totalPrice: number | null;
  matchStatus: MatchStatus;
  matchScore: number | null;
  productName?: string;
  sectionName?: string;
}

export interface InvoiceEditDraft {
  matchedName: string;
  quantity:    string;
  unitPrice:   string;
  // totalPrice is auto-computed as qty × unitPrice on save
}
