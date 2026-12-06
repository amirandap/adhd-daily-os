import { useCallback, useSyncExternalStore } from 'react';

/**
 * Ajustes del temporizador visual y avisos de transición.
 * Provisional: viven en localStorage del dispositivo (por niño) hasta que exista un ajuste en backend.
 */
export interface TimerSettings {
  timerEnabled: boolean;
  warningsEnabled: boolean;
}

export const DEFAULT_TIMER_SETTINGS: TimerSettings = { timerEnabled: true, warningsEnabled: true };

const EVENT = 'chichi:timer-settings';
const keyFor = (childId?: string | number | null) => `chichi:timer-settings:${childId ?? 'default'}`;
const cache = new Map<string, { raw: string | null; value: TimerSettings }>();

export function readTimerSettings(childId?: string | number | null): TimerSettings {
  const key = keyFor(childId);
  let raw: string | null = null;
  try { raw = localStorage.getItem(key); } catch { /* almacenamiento no disponible */ }
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value; // referencia estable para useSyncExternalStore
  let value = DEFAULT_TIMER_SETTINGS;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<TimerSettings>;
      value = {
        timerEnabled: parsed.timerEnabled !== false,
        warningsEnabled: parsed.warningsEnabled !== false,
      };
    } catch { /* valores por defecto */ }
  }
  cache.set(key, { raw, value });
  return value;
}

export function writeTimerSettings(settings: TimerSettings, childId?: string | number | null) {
  try { localStorage.setItem(keyFor(childId), JSON.stringify(settings)); } catch { /* ignorar */ }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(listener: () => void) {
  window.addEventListener(EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

export function useTimerSettings(childId?: string | number | null) {
  const settings = useSyncExternalStore(
    subscribe,
    () => readTimerSettings(childId),
    () => DEFAULT_TIMER_SETTINGS,
  );
  const update = useCallback(
    (patch: Partial<TimerSettings>) => writeTimerSettings({ ...readTimerSettings(childId), ...patch }, childId),
    [childId],
  );
  return [settings, update] as const;
}
