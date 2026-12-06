import manifestData from '../data/pictograms.json';

export type PictogramManifest = Record<string, string>;

/** Normaliza: minúsculas, sin tildes, espacios colapsados. */
export function normalizePictogramKey(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Busca un pictograma local (ruta bajo /pictograms/) por nombre de tarea o emoji.
 * Solo acepta rutas locales (nunca http/https): el kid app no hace llamadas externas.
 * Con el manifiesto vacío (por defecto) devuelve siempre null.
 */
export function findPictogram(
  keys: Array<string | null | undefined>,
  manifest: PictogramManifest = manifestData as PictogramManifest,
): string | null {
  const normalized: PictogramManifest = {};
  for (const [k, v] of Object.entries(manifest)) normalized[normalizePictogramKey(k)] = v;
  for (const key of keys) {
    if (!key) continue;
    const url = normalized[normalizePictogramKey(key)];
    if (url && url.startsWith('/pictograms/') && !url.includes('..')) return url;
  }
  return null;
}
