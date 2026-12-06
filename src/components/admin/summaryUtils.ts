/** Tipos y utilidades puras del Resumen semanal (sin React). */

export interface SummaryDay { date: string; completed: number; scheduled: number; isFuture: boolean }
export interface SummaryTaskCount { taskId: string | null; name: string; emoji: string; count: number }
export interface SummaryReward { name: string; count: number; coins: number }

export interface WeeklySummaryData {
  weekStart: string;
  weekEnd: string;
  days: SummaryDay[];
  totals: { completed: number; scheduled: number; completionRate: number | null; coinsEarned: number; coinsSpent: number };
  mostSkipped: SummaryTaskCount[];
  hardest: SummaryTaskCount[];
  rewardsRedeemed: SummaryReward[];
  streak: { current: number; best: number };
}

const DAY_NAMES = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function shiftWeek(date: string, weeks: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + weeks * 7);
  return d.toISOString().slice(0, 10);
}

export function dayName(date: string): string {
  return DAY_NAMES[new Date(`${date}T12:00:00Z`).getUTCDay()];
}

export function shortDate(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

export function formatRange(start: string, end: string): string {
  return `${shortDate(start)} – ${shortDate(end)}`;
}

export function formatPercent(rate: number | null): string {
  return rate === null ? '—' : `${Math.round(rate * 100)}%`;
}

/** Alto (0..100) de la barra de un día respecto al máximo de la semana; barra mínima visible si hay algo. */
export function barHeight(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0;
  return Math.max(6, Math.round((value / max) * 100));
}
