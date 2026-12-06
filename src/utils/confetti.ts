import { createElement } from 'react';
import type { ComponentProps, ReactElement } from 'react';
import ReactConfetti from 'react-confetti';
import { getEffectiveSensory } from './sensory';

/** true si el usuario/SO pidió reducir el movimiento. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Confetti compartido: igual a <Confetti/> de react-confetti pero no renderiza
 * nada (no-op) con movimiento reducido. Uso: `{show && renderConfetti({ ... })}`.
 */
export function renderConfetti(props: ComponentProps<typeof ReactConfetti> = {}): ReactElement | null {
  if (prefersReducedMotion() || !getEffectiveSensory().confetti) return null;
  return createElement(ReactConfetti, { recycle: false, ...props });
}
