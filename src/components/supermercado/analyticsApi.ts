import { environment } from '../../core/config/environment';
import type { CycleStat, ProductStat } from './analyticsTypes';

// ─── API helpers ─────────────────────────────────────────────
const API_BASE = `${environment.apiUrl}/api/supermercado`;
const apiKey = import.meta.env.VITE_API_KEY || '';

export async function apiFetch(path: string) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', 'X-API-Key': apiKey },
  });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

// MySQL sometimes returns numeric columns as strings — coerce everything.
export function num(v: unknown): number { return v == null ? 0 : Number(v); }
export function numOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return isNaN(n) ? null : n;
}

export function normalizeProduct(p: Record<string, unknown>): ProductStat {
  return {
    ...(p as unknown as ProductStat),
    orderCount: num(p.orderCount),
    totalRequested: num(p.totalRequested),
    totalReceived: num(p.totalReceived),
    avgRequested: num(p.avgRequested),
    avgReceived: num(p.avgReceived),
    fulfillmentRate: numOrNull(p.fulfillmentRate),
    avgGapDays: numOrNull(p.avgGapDays),
    defaultQuantity: num(p.defaultQuantity),
    sectionSortOrder: num(p.sectionSortOrder),
  };
}

export function normalizeCycle(c: Record<string, unknown>): CycleStat {
  return {
    ...(c as unknown as CycleStat),
    durationHours: num(c.durationHours),
    itemsCount: num(c.itemsCount),
    totalRequested: num(c.totalRequested),
    totalReceived: num(c.totalReceived),
    fulfillmentRate: numOrNull(c.fulfillmentRate),
    missingItems: num(c.missingItems),
  };
}
