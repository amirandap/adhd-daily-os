/**
 * Lógica pura del ajuste automático del timeline al espacio donde se carga (iframe de HA u otra app).
 * Todo es opt-in por query param (`rows`, `fit`, `pad`); sin params el timeline se comporta como siempre.
 */

/** Ancho del carril de tarjetas (max-w-[25rem]) en px. */
export const TIMELINE_LANE_WIDTH = 400;
/** Padding lateral del carril en modo embed cuando no se pasa `?pad=`. */
export const EMBED_DEFAULT_SIDE_PADDING = 16;
const MAX_SIDE_PADDING = 48;
export const MAX_ROWS = 6;
/** Límites de la escala para que un viewport degenerado no deje la UI ilegible o gigante. */
export const MIN_FIT_SCALE = 0.25;
export const MAX_FIT_SCALE = 4;

export type TimelineFitMode = 'width' | 'height' | 'contain';

export interface TimelineEmbedParams {
  /** Filas consecutivas que se centran (y, con `fit`, las que llenan el alto). null = comportamiento clásico. */
  rows: number | null;
  /** Cómo se escala toda la UI al viewport; solo en modo embed. */
  fit: TimelineFitMode | null;
  /** Padding lateral del carril (px). */
  sidePadding: number;
}

const FIT_MODES: readonly TimelineFitMode[] = ['width', 'height', 'contain'];

/**
 * `rows`: entero 1..6. `fit` (solo embed): `width` funciona solo; `height`/`contain` necesitan `rows`
 * (sin él se ignoran). `pad` (solo embed): px 0..48 de padding lateral, 16 por defecto.
 */
export function parseTimelineEmbedParams(params: URLSearchParams, isEmbed: boolean): TimelineEmbedParams {
  const rawRows = params.get('rows');
  const rowsNumber = rawRows === null || rawRows.trim() === '' ? NaN : Number(rawRows);
  const rows = Number.isInteger(rowsNumber) && rowsNumber >= 1 && rowsNumber <= MAX_ROWS ? rowsNumber : null;

  const rawFit = params.get('fit');
  const requestedFit = FIT_MODES.find(mode => mode === rawFit) ?? null;
  const fit = isEmbed && requestedFit && (requestedFit === 'width' || rows !== null) ? requestedFit : null;

  const rawPad = params.get('pad');
  const padNumber = rawPad === null || rawPad.trim() === '' ? NaN : Number(rawPad);
  const sidePadding = isEmbed && Number.isFinite(padNumber) && padNumber >= 0
    ? Math.min(MAX_SIDE_PADDING, Math.round(padNumber))
    : EMBED_DEFAULT_SIDE_PADDING;

  return { rows, fit, sidePadding };
}

/**
 * Ids de las entradas que se centran en pantalla: `rows` consecutivas que incluyen el destino.
 * Sin `rows` (o con 2) es el par clásico [anterior, próxima]; con 3, [anterior, próxima, siguiente].
 * Cerca de los extremos de la lista la ventana se corre para conservar `rows` entradas.
 */
export function pickScrollGroup(entryIds: readonly string[], targetIndex: number, rows: number | null): string[] {
  if (targetIndex < 0 || targetIndex >= entryIds.length) return [];
  if (rows === null) {
    return targetIndex > 0 ? [entryIds[targetIndex - 1], entryIds[targetIndex]] : [entryIds[targetIndex]];
  }
  const count = Math.max(1, Math.min(rows, entryIds.length));
  const before = Math.ceil((count - 1) / 2);
  const start = Math.min(Math.max(0, targetIndex - before), entryIds.length - count);
  return entryIds.slice(start, start + count);
}

export interface FitScaleInput {
  fit: TimelineFitMode;
  /** Tamaño real (px de pantalla) del espacio donde vive el embed. */
  frameWidth: number;
  frameHeight: number;
  /** Ancho natural del carril (tarjetas + padding lateral), px sin escalar. */
  laneWidth: number;
  /** Alto natural de la barra de monedas, px sin escalar. */
  barHeight: number;
  /** Alto natural de las N filas (de la parte de arriba de la primera a la de abajo de la última). */
  rowsHeight: number;
}

const clampScale = (scale: number): number => Math.min(MAX_FIT_SCALE, Math.max(MIN_FIT_SCALE, scale));

/**
 * Factor con el que se escala toda la UI: `width` hace que el carril llene el ancho, `height` que la barra
 * de monedas + las N filas llenen el alto y `contain` el menor de los dos. Sin medidas válidas devuelve 1.
 */
export function computeFitScale({ fit, frameWidth, frameHeight, laneWidth, barHeight, rowsHeight }: FitScaleInput): number {
  if (!(frameWidth > 0) || !(frameHeight > 0) || !(laneWidth > 0)) return 1;
  const byWidth = frameWidth / laneWidth;
  const needed = barHeight + rowsHeight;
  const byHeight = rowsHeight > 0 && needed > 0 ? frameHeight / needed : byWidth;
  const raw = fit === 'width' ? byWidth : fit === 'height' ? byHeight : Math.min(byWidth, byHeight);
  return clampScale(Math.round(raw * 1000) / 1000);
}

/** scrollTop que deja el tramo [top, bottom] centrado en un área de scroll de `areaHeight` (nunca negativo). */
export function centeredScrollTop(top: number, bottom: number, areaHeight: number): number {
  return Math.max(0, (top + bottom) / 2 - areaHeight / 2);
}

/**
 * Posición vertical de `el` dentro del contenido de `ancestor` (que debe estar posicionado), en px sin escalar:
 * usa offsetTop, que no se ve afectado por transform (ni por el `scale` del ajuste ni por la animación de entrada).
 */
export function offsetTopWithin(el: HTMLElement, ancestor: HTMLElement): number {
  let top = 0;
  let node: HTMLElement | null = el;
  while (node && node !== ancestor) {
    top += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return top;
}
