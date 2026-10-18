import type { UnlockWindow } from '../../models/interfaces';

const DAY_NAMES = ['', 'L', 'M', 'X', 'J', 'V', 'S', 'D'];

/** Resumen corto para el modo vista, ej. "D L M X J · hasta 20:00". */
export function summarizeWindow(w: UnlockWindow): string {
  const days = w.days?.length ? w.days.map(d => DAY_NAMES[d]).join(' ') : 'todos los días';
  const range = [w.from && `desde ${w.from}`, w.until && `hasta ${w.until}`].filter(Boolean).join(' ');
  return `${days} · ${range}`;
}
