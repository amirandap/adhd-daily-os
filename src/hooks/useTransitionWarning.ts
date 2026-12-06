import { useCallback, useEffect, useRef, useState } from 'react';
import { dueWarning, warningMessage } from '../utils/timerMath';

interface Options {
  blockId?: string;
  start?: Date;
  end?: Date;
  now: Date;
  /** Solo avisar mientras el paso está en curso. */
  isCurrent: boolean;
  enabled: boolean;
  nextTitle?: string;
  /** Mensaje visible durante estos milisegundos. */
  visibleMs?: number;
}

const STORE_KEY = 'chichi:transition-warnings';

interface Store { date: string; fired: Record<string, number[]> }

function load(date: string): Store {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || 'null') as Store | null;
    if (parsed && parsed.date === date && parsed.fired) return parsed;
  } catch { /* ignorar */ }
  return { date, fired: {} };
}

/**
 * Aviso suave antes de que termine el paso (T-5 y T-1 min), una sola vez por umbral,
 * bloque y día (persistido para que recargar no repita). No roba foco ni abre modales.
 */
export function useTransitionWarning({ blockId, start, end, now, isCurrent, enabled, nextTitle, visibleMs = 25_000 }: Options) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setMessage(null);
  }, []);

  const startMs = start?.getTime();
  const endMs = end?.getTime();
  const nowMs = now.getTime();

  // Al cambiar de paso se retira el aviso anterior.
  useEffect(() => clear, [blockId, clear]);

  useEffect(() => {
    if (!blockId || !isCurrent || startMs === undefined || endMs === undefined) return;
    const date = new Date(startMs).toISOString().slice(0, 10);
    const store = load(date);
    const fired = store.fired[blockId] ?? [];
    const due = dueWarning(endMs - nowMs, endMs - startMs, fired, enabled);
    if (due === null) return;
    // Marcar también los umbrales mayores: no tiene sentido avisar "5" después de "1".
    store.fired[blockId] = [...new Set([...fired, due, ...(due === 1 ? [5] : [])])];
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* ignorar */ }
    setMessage(warningMessage(due, nextTitle));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(clear, visibleMs);
  }, [blockId, isCurrent, startMs, endMs, nowMs, enabled, nextTitle, visibleMs, clear]);

  return { message, dismiss: clear };
}
