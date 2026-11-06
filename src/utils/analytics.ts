/**
 * Umami self-hosted (analytics.example.com), solo para la landing pública.
 *
 * - Se carga únicamente desde LandingView: la app de los niños no se mide.
 * - Apagado si falta VITE_UMAMI_WEBSITE_ID (cada sitio en Umami tiene su propio ID).
 * - `data-domains` evita contaminar métricas desde localhost y previews.
 * - Los clics se miden con atributos `data-umami-event` (ver `ev`), sin JS extra.
 */

const UMAMI_SRC = import.meta.env.VITE_UMAMI_SRC ?? 'https://analytics.example.com/script.js';
const UMAMI_WEBSITE_ID = import.meta.env.VITE_UMAMI_WEBSITE_ID as string | undefined;
const UMAMI_DOMAINS = import.meta.env.VITE_UMAMI_DOMAINS ?? 'app.example.com';
const SCRIPT_ID = 'umami-analytics';

/** Inyecta el tracker una sola vez. No hace nada si no hay website ID. */
export function loadUmami(): void {
  if (!UMAMI_WEBSITE_ID || document.getElementById(SCRIPT_ID)) return;
  const script = document.createElement('script');
  script.id = SCRIPT_ID;
  script.defer = true;
  script.src = UMAMI_SRC;
  script.dataset.websiteId = UMAMI_WEBSITE_ID;
  script.dataset.domains = UMAMI_DOMAINS;
  document.head.appendChild(script);
}

/** Atributos de evento Umami para un elemento clicable. */
export function ev(name: string, props: Record<string, string> = {}): Record<string, string> {
  return {
    'data-umami-event': name,
    ...Object.fromEntries(Object.entries(props).map(([k, v]) => [`data-umami-event-${k}`, v])),
  };
}
