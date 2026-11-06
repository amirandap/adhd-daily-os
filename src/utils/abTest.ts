import { useState } from 'react';

/**
 * Pruebas A/B en el cliente para la landing. Sin dependencias.
 *
 * - La variante se sortea una vez por navegador y se guarda en localStorage.
 * - Para revisar una variante a mano: `?ab_<test>=A` o `?ab_<test>=B` (queda guardada).
 * - La exposición y los clics se envían a Umami con la variante como propiedad
 *   (ver `analytics.track` y `analytics.ev`), así el embudo se puede segmentar.
 */

export type Variant = 'A' | 'B';

const STORAGE_PREFIX = 'ab:';
const VARIANTS: readonly Variant[] = ['A', 'B'];

function isVariant(value: string | null): value is Variant {
  return value === 'A' || value === 'B';
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null; // modo privado o storage bloqueado: la variante dura solo esta carga
  }
}

/** Devuelve la variante de una prueba: URL > guardada > sorteo (50/50). */
export function pickVariant(test: string): Variant {
  const fromUrl = new URLSearchParams(window.location.search).get(`ab_${test}`)?.toUpperCase() ?? null;
  const storage = safeStorage();
  const key = `${STORAGE_PREFIX}${test}`;

  if (isVariant(fromUrl)) {
    storage?.setItem(key, fromUrl);
    return fromUrl;
  }
  const stored = storage?.getItem(key) ?? null;
  if (isVariant(stored)) return stored;

  const chosen = VARIANTS[Math.floor(Math.random() * VARIANTS.length)];
  storage?.setItem(key, chosen);
  return chosen;
}

export function useVariant(test: string): Variant {
  const [variant] = useState<Variant>(() => pickVariant(test));
  return variant;
}
