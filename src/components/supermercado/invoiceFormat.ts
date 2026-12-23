import { APP_TIME_ZONE } from '../../core/config/timezone';
// ─── Helpers ─────────────────────────────────────────────────────────────────

export function fmtDate(val: string | null): string {
  if (!val) return '—';
  const d = new Date(val.includes('T') ? val : val + 'T12:00:00Z');
  return d.toLocaleDateString('es-DO', {
    day: '2-digit', month: 'short', year: 'numeric',
    timeZone: APP_TIME_ZONE,
  });
}

export function fmtMoney(val: number | null, currency = 'DOP'): string {
  if (val == null) return '—';
  return new Intl.NumberFormat('es-DO', { style: 'currency', currency }).format(val);
}

export function fmtNum(val: number | null | undefined): string {
  if (val == null) return '';
  const n = Number(val);
  if (isNaN(n)) return '';
  return n % 1 === 0 ? String(n) : n.toFixed(2);
}
