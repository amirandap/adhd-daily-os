/**
 * Setup de tests DOM (se carga en todos los archivos, pero solo actúa bajo
 * jsdom: los tests de node no tienen `window`). Se opta por archivo con
 * `// @vitest-environment jsdom`.
 */
import { afterEach, vi } from 'vitest';

if (typeof window !== 'undefined') {
  const { cleanup } = await import('@testing-library/react');
  await import('@testing-library/jest-dom/vitest');

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  const globals = globalThis as Record<string, unknown>;
  globals.IntersectionObserver ??= NoopObserver;
  globals.ResizeObserver ??= NoopObserver;

  // matchMedia por defecto: sin movimiento reducido. Los tests lo pisan con
  // `setReducedMotion(true)` de tests/dom/helpers.ts.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;

  window.scrollTo ??= (() => {}) as typeof window.scrollTo;
  // jsdom no implementa canvas: react-confetti lo necesita.
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
}
