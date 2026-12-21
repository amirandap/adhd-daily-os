/**
 * `returnTo`: a qué URL de la app volver tras iniciar sesión. Solo rutas INTERNAS: un `returnTo`
 * llega por la URL (/login?returnTo=…), o sea que lo controla quien arme el enlace, y mandar al
 * usuario a otro origen tras el login sería un open-redirect.
 */
const FAKE_ORIGIN = 'http://returnto.invalid';
const MAX_LENGTH = 512;
/** Pantallas de acceso: volver a ellas dejaría al usuario en un bucle. */
const AUTH_PATHS = new Set(['/login', '/signup']);

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** Devuelve `ruta?query#hash` si `raw` es una ruta interna segura; `null` en cualquier otro caso. */
export function safeReturnTo(raw: string | null | undefined): string | null {
  if (!raw || raw.length > MAX_LENGTH) return null;
  // Debe ser una ruta absoluta de ESTE origen: `//host`, `/\host` y esquemas (`https:`, `javascript:`) quedan fuera.
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null;
  // Tab/salto de línea: el parser de URLs los descarta, y `/\t/evil.com` se volvería `//evil.com`.
  if (hasControlChars(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw, FAKE_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== FAKE_ORIGIN) return null;
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (AUTH_PATHS.has(path)) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** `/login?returnTo=…` (+ `familySlug` para que el login de PIN liste los niños de esa familia). */
export function loginPathWithReturn(returnTo: string, familySlug?: string): string {
  const params = new URLSearchParams({ returnTo });
  if (familySlug) params.set('familySlug', familySlug);
  return `/login?${params.toString()}`;
}
