import type { ProductStat } from './analyticsTypes';

// ─── Helpers ─────────────────────────────────────────────────
export function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso + (iso.endsWith('Z') ? '' : 'Z')).toLocaleDateString('es-AR', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

export function fmtDateShort(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso + (iso.endsWith('Z') ? '' : 'Z')).toLocaleDateString('es-AR', {
    day: '2-digit', month: 'short',
  });
}

export function daysFromNow(iso: string | null): number | null {
  if (!iso) return null;
  const ms = new Date(iso + (iso.endsWith('Z') ? '' : 'Z')).getTime() - Date.now();
  return Math.round(ms / 86400000);
}

export function predictedNext(p: ProductStat): Date | null {
  if (!p.lastOrderDate) return null;
  const gap = p.avgGapDays ?? p.frequencyDays;
  if (!gap) return null;
  const base = new Date(p.lastOrderDate + (p.lastOrderDate.endsWith('Z') ? '' : 'Z'));
  return new Date(base.getTime() + gap * 86400000);
}

export function urgencyDays(p: ProductStat): number | null {
  const next = predictedNext(p);
  if (!next) return null;
  return Math.round((next.getTime() - Date.now()) / 86400000);
}

export function fulfillmentColor(rate: number | null): string {
  if (rate === null) return 'bg-gray-200';
  if (rate >= 90) return 'bg-green-400';
  if (rate >= 60) return 'bg-yellow-400';
  return 'bg-red-400';
}

export function fulfillmentTextColor(rate: number | null): string {
  if (rate === null) return 'text-gray-400';
  if (rate >= 90) return 'text-green-700';
  if (rate >= 60) return 'text-yellow-700';
  return 'text-red-600';
}
