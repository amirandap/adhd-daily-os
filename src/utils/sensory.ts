/**
 * Perfil sensorial ("control sensorial"): cuánta estimulación tiene la app.
 * El padre elige un nivel (calmo / normal / festivo) y apaga piezas sueltas;
 * `resolveSensory` lo convierte en banderas efectivas. `prefers-reduced-motion`
 * del SO SIEMPRE gana hacia lo más calmado.
 *
 * Los reproductores (sonidos, confetti) no son componentes React, así que el
 * perfil vigente vive en un store de módulo; <SensorySync/> lo alimenta desde
 * React Query y los componentes se suscriben con useSensoryFlags().
 */
import { useSyncExternalStore } from 'react';

export type SensoryLevel = 'calmo' | 'normal' | 'festivo';

export interface SensoryProfile {
  level: SensoryLevel;
  sounds: boolean;
  confetti: boolean;
  celebrations: boolean;
  haptics: boolean;
  largeText: boolean;
}

export interface EffectiveSensory {
  sounds: boolean;
  confetti: boolean;
  /** 'compact' = check estático + frase corta, sin animación. */
  celebration: 'full' | 'compact';
  haptics: boolean;
  /** Animaciones perpetuas (float/wiggle) y la pista de la ruleta. Solo en festivo. */
  loops: boolean;
  largeText: boolean;
}

export const DEFAULT_SENSORY_PROFILE: SensoryProfile = {
  level: 'normal',
  sounds: true,
  confetti: true,
  celebrations: true,
  haptics: true,
  largeText: false,
};

export const SENSORY_LEVELS: readonly SensoryLevel[] = ['calmo', 'normal', 'festivo'];

export function sanitizeSensoryProfile(raw: unknown): SensoryProfile {
  const out: SensoryProfile = { ...DEFAULT_SENSORY_PROFILE };
  if (!raw || typeof raw !== 'object') return out;
  const o = raw as Record<string, unknown>;
  if (typeof o.level === 'string' && (SENSORY_LEVELS as readonly string[]).includes(o.level)) {
    out.level = o.level as SensoryLevel;
  }
  for (const k of ['sounds', 'confetti', 'celebrations', 'haptics', 'largeText'] as const) {
    if (typeof o[k] === 'boolean') out[k] = o[k];
  }
  return out;
}

/** Nivel + interruptores + movimiento reducido -> banderas efectivas. */
export function resolveSensory(profile: SensoryProfile, reducedMotion = false): EffectiveSensory {
  const calm = profile.level === 'calmo';
  const festive = profile.level === 'festivo';
  return {
    sounds: !calm && profile.sounds,
    confetti: !calm && !reducedMotion && profile.confetti,
    celebration: calm || reducedMotion || !profile.celebrations ? 'compact' : 'full',
    haptics: !calm && !reducedMotion && profile.haptics,
    loops: festive && !reducedMotion,
    largeText: profile.largeText,
  };
}

function osReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// ---- Store de módulo -------------------------------------------------------

const STORAGE_KEY = 'chichi:sensory';
type Listener = () => void;
const listeners = new Set<Listener>();
let saved: SensoryProfile | null = null;
let preview: SensoryProfile | null = null;
let cached: EffectiveSensory | null = null;

function loadStored(): SensoryProfile {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    return raw ? sanitizeSensoryProfile(JSON.parse(raw)) : { ...DEFAULT_SENSORY_PROFILE };
  } catch {
    return { ...DEFAULT_SENSORY_PROFILE };
  }
}

function emit() {
  cached = null;
  listeners.forEach((l) => l());
}

/** Perfil guardado por el padre (también se recuerda para cuando no hay red). */
export function setSensoryProfile(profile: SensoryProfile): void {
  saved = profile;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(profile)); } catch { /* sin storage */ }
  emit();
}

/** Perfil provisional para la vista previa del panel de padres (null = quitar). */
export function setSensoryPreview(profile: SensoryProfile | null): void {
  preview = profile;
  emit();
}

export function getStoredSensoryProfile(): SensoryProfile {
  return saved ?? (saved = loadStored());
}

export function getEffectiveSensory(): EffectiveSensory {
  if (!cached) cached = resolveSensory(preview ?? getStoredSensoryProfile(), osReducedMotion());
  return cached;
}

function subscribe(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useSensoryFlags(): EffectiveSensory {
  return useSyncExternalStore(subscribe, getEffectiveSensory, getEffectiveSensory);
}

/** Vibración corta, solo si el perfil la permite. */
export function vibrate(pattern: number | number[]): void {
  if (!getEffectiveSensory().haptics) return;
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try { navigator.vibrate(pattern); } catch { /* no soportado */ }
  }
}

/** Clases de <html> según las banderas (texto grande, animaciones perpetuas). */
export function applySensoryToDocument(flags: EffectiveSensory, root: HTMLElement = document.documentElement): void {
  root.classList.toggle('sensory-large-text', flags.largeText);
  root.classList.toggle('sensory-loops', flags.loops);
  root.classList.toggle('sensory-quiet', flags.celebration === 'compact');
}
