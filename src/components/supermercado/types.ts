// ─── Shared types ────────────────────────────────────────────────────────────

export interface CycleItem {
  id: number;
  cycle_id: number;
  product_id: number;
  to_buy: number;
  requested_quantity: number;
  product_name: string;
  default_quantity: number;
  section_name: string;
  section_sort_order: number;
  product_sort_order: number;
  preferred_store: string | null;
  max_price: number | null;
}

// ─── Utility: group by section ───────────────────────────────────────────────

export function groupBySection<T extends { section_name: string; section_sort_order: number }>(
  items: T[]
): Array<{ section: string; items: T[] }> {
  const map = new Map<string, { order: number; items: T[] }>();
  for (const item of items) {
    if (!map.has(item.section_name)) {
      map.set(item.section_name, { order: item.section_sort_order, items: [] });
    }
    map.get(item.section_name)!.items.push(item);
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
    const key = item.preferred_store?.trim() || NO_STORE_LABEL;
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
  sort_order: number;
}

export interface BarcodeEntry {
  code: string;
  brand: string;
}

export interface Product {
  id: number;
  section_id: number;
  section_name: string;
  name: string;
  alias: string | null;
  active: number;
  sort_order: number;
  default_quantity: number;
  frequency_days: number | null;
  pending: number;
  preferred_store: string | null;
  max_price: number | null;
  barcodes: BarcodeEntry[] | null;
}

export type ProductDraft = Omit<Product, 'id' | 'section_name'>;

export const EMPTY_DRAFT: ProductDraft = {
  section_id: 0,
  name: '',
  alias: null,
  active: 1,
  sort_order: 0,
  default_quantity: 1,
  frequency_days: null,
  pending: 0,
  preferred_store: null,
  max_price: null,
  barcodes: null,
};
