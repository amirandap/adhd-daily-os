// ─── Types ────────────────────────────────────────────────────
export interface ProductStat {
  id: number;
  name: string;
  alias: string | null;
  sectionName: string;
  sectionSortOrder: number;
  active: number;
  pending: number;
  frequencyDays: number | null;
  defaultQuantity: number;
  preferredStore: string | null;
  maxPrice: number | null;
  orderCount: number;
  totalRequested: number;
  totalReceived: number;
  avgRequested: number;
  avgReceived: number;
  fulfillmentRate: number | null;
  lastOrderDate: string | null;
  firstOrderDate: string | null;
  avgGapDays: number | null;
}

export interface CycleStat {
  id: number;
  createdAt: string;
  closedAt: string;
  durationHours: number;
  itemsCount: number;
  totalRequested: number;
  totalReceived: number;
  fulfillmentRate: number | null;
  missingItems: number;
}

export interface Summary {
  closedCycles: number;
  avgFulfillmentRate: number | null;
  avgDurationHours: number | null;
}

export type SortKey = 'demand' | 'fulfillment_asc' | 'fulfillment_desc' | 'last_order' | 'urgency' | 'name';
export type TabKey = 'products' | 'cycles';

// ─── Sort direction per key ─────────────────────────────────
export const SORT_DIRS: Record<SortKey, 'asc' | 'desc'> = {
  demand: 'desc',
  urgency: 'asc',
  fulfillment_asc: 'asc',
  fulfillment_desc: 'desc',
  last_order: 'desc',
  name: 'asc',
};
