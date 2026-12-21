import { createContext, useContext } from 'react';

/**
 * Alcance del token de embed, tal como lo informa `GET /api/embed/status`:
 *  - `read`        → solo ver (círculos, tienda e incentivos deshabilitados).
 *  - `interactive` → Chichi puede completar tareas, canjear premios y completar incentivos.
 * `null` = no es una sesión embed (la app normal) o el alcance aún no se conoce.
 */
export type EmbedScope = 'read' | 'interactive';

export const EmbedScopeContext = createContext<EmbedScope | null>(null);

export const useEmbedScope = (): EmbedScope | null => useContext(EmbedScopeContext);

/** Normaliza lo que devuelve el servidor: cualquier valor desconocido cae en el alcance menor. */
export const parseEmbedScope = (value: unknown): EmbedScope => (value === 'interactive' ? 'interactive' : 'read');

/**
 * ¿La UI debe ser de solo lectura? Falla cerrado: en una sesión embed solo el alcance
 * `interactive` habilita acciones. Fuera de embed (la app normal) nunca es de solo lectura.
 */
export const isEmbedReadOnly = (inEmbedSession: boolean, scope: EmbedScope | null): boolean =>
  inEmbedSession && scope !== 'interactive';

const EMBED_BASE = '/embed';

export interface TimelineRoutes {
  timeline: string;
  shop: string;
  incentives: string;
}

/**
 * Rutas del camino diario. En una sesión embed TODO vive bajo `/embed/`: es el único prefijo
 * enmarcable desde Home Assistant (nginx), así que tienda e incentivos no pueden sacar al iframe.
 * `base`: prefijo de la pantalla del niño (`/miranda/chichi`); vacío en las rutas de siempre.
 */
export const timelineRoutes = (inEmbedSession: boolean, base = ''): TimelineRoutes =>
  inEmbedSession
    ? { timeline: `${EMBED_BASE}/timeline`, shop: `${EMBED_BASE}/tienda`, incentives: `${EMBED_BASE}/incentivos` }
    : { timeline: `${base}/timeline`, shop: `${base}/timeline/tienda`, incentives: `${base}/timeline/incentivos` };
