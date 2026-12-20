import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { computeFitScale, type TimelineFitMode } from '../utils/timelineFit';

/** Cambios de escala menores que esto no se aplican (evita rebotes por redondeo). */
const SCALE_EPSILON = 0.001;
/** Reajustes seguidos con el mismo tamaño de iframe antes de darse por convergido (evita bucles por saltos de línea). */
const MAX_REFITS_PER_SIZE = 8;
/** Con el dedo/rueda en uso, un cambio de contenido no recentra: solo un cambio de tamaño o de escala. */
const INTERACTION_GRACE_MS = 1500;
/** Si la lista tarda en estar lista, el embed se muestra igual pasado este tiempo. */
const REVEAL_FALLBACK_MS = 2000;
const INTERACTION_EVENTS = ['pointerdown', 'touchstart', 'wheel', 'keydown'] as const;

export interface TimelineGroupSpan {
  /** Parte de arriba de la primera fila, px sin escalar dentro del contenido del scroll. */
  top: number;
  /** Parte de abajo de la última fila. */
  bottom: number;
}

interface UseTimelineFitOptions {
  /** Modo de ajuste; null = sin escalar (solo se recentra si `rows` está activo). */
  fit: TimelineFitMode | null;
  /** Hay recentrado por `rows`: aunque no haya `fit`, hay que reaccionar a cambios de tamaño. */
  recenterOnResize: boolean;
  /** Ancho natural del carril (tarjetas + padding lateral). */
  laneWidth: number;
  /** La lista ya está pintada (tareas y horario cargados). */
  ready: boolean;
  /** Mide el grupo de filas destino; cambia de identidad cuando cambia el destino o `rows`. */
  measureGroup: () => TimelineGroupSpan | null;
  /** Contenedor con scroll (se observa su tamaño y el de su contenido). */
  containerRef: RefObject<HTMLElement | null>;
  /** Recentra el grupo ya medido, sin animación. */
  onRecenter: () => void;
}

interface UseTimelineFit {
  /** Marco del tamaño del iframe (solo con `fit`). */
  frameRef: RefObject<HTMLDivElement | null>;
  /** Raíz de la UI: recibe el ancho, alto y `scale` calculados (solo con `fit`). */
  rootRef: RefObject<HTMLDivElement | null>;
  /** Fila fija de la barra de monedas, para medir su alto. */
  barRef: RefObject<HTMLDivElement | null>;
}

/**
 * Hace que el timeline embebido se adapte solo al espacio del iframe: escala TODA la UI con un `transform: scale`
 * (la raíz se dimensiona a viewport/escala para que ocupe exactamente el marco) y recentra el grupo de filas
 * destino. Las medidas son `offsetTop`/`offsetHeight` (sin escalar) y el estilo se aplica directo al DOM en el
 * mismo frame del ResizeObserver, así no hay parpadeos ni renders extra.
 */
export function useTimelineFit({
  fit,
  recenterOnResize,
  laneWidth,
  ready,
  measureGroup,
  containerRef,
  onRecenter,
}: UseTimelineFitOptions): UseTimelineFit {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const scaleRef = useRef(1);
  const sizeKeyRef = useRef('');
  const refitsRef = useRef(0);
  const lastInteractionRef = useRef(0);

  // Siempre la última versión, sin re-suscribir el ResizeObserver.
  const measureRef = useRef(measureGroup);
  const recenterRef = useRef(onRecenter);
  measureRef.current = measureGroup;
  recenterRef.current = onRecenter;

  /** Recalcula la escala con las medidas actuales; devuelve true si cambió. */
  const refit = useCallback((): boolean => {
    const frame = frameRef.current;
    const root = rootRef.current;
    if (!fit || !frame || !root) return false;
    const frameWidth = frame.clientWidth;
    const frameHeight = frame.clientHeight;
    if (!frameWidth || !frameHeight) return false;

    const sizeKey = `${frameWidth}x${frameHeight}`;
    if (sizeKey !== sizeKeyRef.current) {
      sizeKeyRef.current = sizeKey;
      refitsRef.current = 0;
    }
    if (refitsRef.current >= MAX_REFITS_PER_SIZE) return false;

    const span = fit === 'width' ? null : measureRef.current();
    const next = computeFitScale({
      fit,
      frameWidth,
      frameHeight,
      laneWidth,
      barHeight: barRef.current?.offsetHeight ?? 0,
      rowsHeight: span ? span.bottom - span.top : 0,
    });
    if (Math.abs(next - scaleRef.current) < SCALE_EPSILON && root.style.transform) return false;

    refitsRef.current += 1;
    scaleRef.current = next;
    root.style.width = `${frameWidth / next}px`;
    root.style.height = `${frameHeight / next}px`;
    root.style.transform = `scale(${next})`;
    return true;
  }, [fit, laneWidth]);

  const reveal = useCallback(() => {
    if (frameRef.current) frameRef.current.style.visibility = 'visible';
  }, []);

  // Cambio de destino, de `rows` o de carga: reajustar antes de pintar y mostrar el embed ya ajustado.
  useLayoutEffect(() => {
    if (!fit || !ready) return;
    if (refit()) recenterRef.current();
    reveal();
  }, [fit, ready, measureGroup, refit, reveal]);

  useEffect(() => {
    if (!fit) return;
    const timer = setTimeout(reveal, REVEAL_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [fit, reveal]);

  // Cambios de tamaño del iframe o del contenido (tarjetas que cargan, lista que cambia).
  useEffect(() => {
    if ((!fit && !recenterOnResize) || !ready) return;
    const container = containerRef.current;
    const frame = frameRef.current;
    const targets = [frame, container, container?.firstElementChild].filter((el): el is Element => !!el);

    const markInteraction = () => { lastInteractionRef.current = Date.now(); };
    INTERACTION_EVENTS.forEach(name => window.addEventListener(name, markInteraction, { passive: true }));

    const observer = new ResizeObserver(() => {
      const changed = refit();
      const interacting = Date.now() - lastInteractionRef.current < INTERACTION_GRACE_MS;
      if (changed || !interacting) recenterRef.current();
    });
    targets.forEach(el => observer.observe(el));

    return () => {
      observer.disconnect();
      INTERACTION_EVENTS.forEach(name => window.removeEventListener(name, markInteraction));
    };
  }, [fit, recenterOnResize, ready, containerRef, refit]);

  return { frameRef, rootRef, barRef };
}
