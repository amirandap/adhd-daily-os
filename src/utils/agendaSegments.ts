/** Rango ocupado de la agenda, en minutos desde la medianoche. */
export interface BusyRange {
  start: number;
  end: number;
}

export type AgendaPiece =
  /** Tramo con actividades (o un hueco expandido por la persona): se dibuja como calendario. */
  | { type: 'segment'; from: number; to: number }
  /** Hueco vacío colapsado: se dibuja como una barra con botón «Expandir». */
  | { type: 'gap'; from: number; to: number; key: string };

export interface AgendaLayout {
  pieces: AgendaPiece[];
  /** Huecos que la persona expandió y siguen vacíos: se pueden volver a ocultar. */
  expandedGaps: Array<{ from: number; to: number; key: string }>;
}

export interface AgendaLayoutOptions {
  dayStart?: number;
  dayEnd?: number;
  /** Aire (minutos) que se deja alrededor de cada actividad para poder moverla un poco. */
  padding?: number;
  /** Un hueco vacío de al menos esta duración (minutos) se colapsa. */
  minGap?: number;
  /** Cuadrícula del calendario (minutos): los límites se alinean a ella. */
  slot?: number;
  /** Claves de los huecos que la persona expandió. */
  expanded?: ReadonlySet<string>;
}

export const gapKey = (from: number, to: number): string => `${from}-${to}`;

/**
 * Parte el día en tramos con actividades y huecos vacíos colapsables. Sirve para cualquier día:
 * las horas sin nada (las del colegio, la madrugada, la noche…) quedan en una barra en vez de
 * ocupar pantalla, y se pueden expandir cuando se quiera usarlas.
 * Un día sin actividades se muestra completo (no hay nada que ocultar con criterio).
 */
export function planAgendaLayout(busy: BusyRange[], options: AgendaLayoutOptions = {}): AgendaLayout {
  const { dayStart = 300, dayEnd = 1380, padding = 30, minGap = 60, slot = 15, expanded = new Set<string>() } = options;
  const floorSlot = (value: number) => Math.floor(value / slot) * slot;
  const ceilSlot = (value: number) => Math.ceil(value / slot) * slot;

  if (busy.length === 0) return { pieces: [{ type: 'segment', from: dayStart, to: dayEnd }], expandedGaps: [] };

  // Rangos con aire, recortados al día y fusionados cuando se tocan o se pisan.
  const padded = busy
    .map(range => ({ start: floorSlot(Math.max(dayStart, range.start - padding)), end: ceilSlot(Math.min(dayEnd, range.end + padding)) }))
    .sort((a, b) => a.start - b.start);
  const merged: BusyRange[] = [];
  for (const range of padded) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }

  // Alternan: hueco, ocupado, hueco, ocupado… (los huecos de largo 0 no cuentan).
  const raw: Array<{ busy: boolean; from: number; to: number }> = [];
  let cursor = dayStart;
  for (const range of merged) {
    if (range.start > cursor) raw.push({ busy: false, from: cursor, to: range.start });
    raw.push({ busy: true, from: range.start, to: range.end });
    cursor = range.end;
  }
  if (cursor < dayEnd) raw.push({ busy: false, from: cursor, to: dayEnd });

  const pieces: AgendaPiece[] = [];
  const expandedGaps: AgendaLayout['expandedGaps'] = [];
  for (const part of raw) {
    const key = gapKey(part.from, part.to);
    const collapsible = !part.busy && part.to - part.from >= minGap;
    if (collapsible && !expanded.has(key)) {
      pieces.push({ type: 'gap', from: part.from, to: part.to, key });
      continue;
    }
    if (collapsible) expandedGaps.push({ from: part.from, to: part.to, key });
    const last = pieces[pieces.length - 1];
    if (last?.type === 'segment') last.to = part.to;
    else pieces.push({ type: 'segment', from: part.from, to: part.to });
  }
  return { pieces, expandedGaps };
}
