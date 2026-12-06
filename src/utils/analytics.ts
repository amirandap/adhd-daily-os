/**
 * Umami self-hosted, solo para la landing pública.
 *
 * - La landing carga el script; la app solo envía los 5 eventos agregados de
 *   `trackEvent` (sin nombres, ids ni texto libre) y respeta Do Not Track.
 * - Apagado si falta VITE_UMAMI_WEBSITE_ID (cada sitio en Umami tiene su propio ID).
 * - `data-domains` evita contaminar métricas desde localhost y previews.
 * - Los clics se miden con atributos `data-umami-event` (ver `ev`), sin JS extra.
 */

const UMAMI_SRC = import.meta.env.VITE_UMAMI_SRC ?? 'https://analytics.example.com/script.js';
const UMAMI_WEBSITE_ID = import.meta.env.VITE_UMAMI_WEBSITE_ID as string | undefined;
const UMAMI_DOMAINS = import.meta.env.VITE_UMAMI_DOMAINS ?? window.location.hostname;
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

declare global {
  interface Window {
    umami?: { track: (name: string, data?: Record<string, string>) => void };
  }
}

const TRACK_RETRY_MS = 250;
const TRACK_MAX_RETRIES = 20; // ~5 s esperando al script de Umami (carga con defer)

/** Evento por JS. Si el tracker aún no cargó, reintenta unos segundos y desiste sin error. */
export function track(name: string, data?: Record<string, string>): void {
  if (!UMAMI_WEBSITE_ID) return;
  if (window.umami) {
    window.umami.track(name, data);
    return;
  }
  let tries = 0;
  const id = window.setInterval(() => {
    tries += 1;
    if (window.umami) {
      window.clearInterval(id);
      window.umami.track(name, data);
    } else if (tries >= TRACK_MAX_RETRIES) {
      window.clearInterval(id);
    }
  }, TRACK_RETRY_MS);
}

// ─── Métricas de uso de la app (sin datos personales) ────────────────────────

/** Únicos eventos permitidos. Payloads: solo números/enums, nunca nombres, ids ni texto libre. */
export type UsageEvent =
  | { name: 'task_completed'; props: { kind: 'rutina' | 'incentivo'; offline: boolean } }
  | { name: 'reward_redeemed'; props?: Record<string, never> }
  | { name: 'modal_abandoned'; props: { modal: 'difficulty' } }
  | { name: 'first_action_of_day_ms'; props: { ms: number } }
  | { name: 'offline_queue_replayed'; props: { count: number } };

/** Do Not Track activo (navegador o legado de IE/Safari). */
export function isDoNotTrack(nav: Pick<Navigator, 'doNotTrack'> & { msDoNotTrack?: string } = navigator): boolean {
  const v = nav.doNotTrack ?? (window as unknown as { doNotTrack?: string }).doNotTrack ?? nav.msDoNotTrack;
  return v === '1' || v === 'yes';
}

/** Envía un evento de uso. No hace nada sin VITE_UMAMI_WEBSITE_ID o con Do Not Track. */
export function trackEvent(event: UsageEvent): void {
  if (!UMAMI_WEBSITE_ID || isDoNotTrack()) return;
  loadUmami();
  const data = event.props
    ? Object.fromEntries(Object.entries(event.props).map(([k, v]) => [k, String(v)]))
    : undefined;
  track(event.name, data);
}

const FIRST_OPEN_KEY = 'chichi:firstOpen';

function localDay(): string {
  return new Date().toLocaleDateString('en-CA');
}

/** Registra la primera apertura de la app del día (para first_action_of_day_ms). */
export function noteAppOpened(): void {
  try {
    const raw = localStorage.getItem(FIRST_OPEN_KEY);
    const rec = raw ? (JSON.parse(raw) as { day?: string }) : null;
    if (rec?.day === localDay()) return;
    localStorage.setItem(FIRST_OPEN_KEY, JSON.stringify({ day: localDay(), openedAt: Date.now(), reported: false }));
  } catch { /* storage bloqueado: sin métrica */ }
}

/** Llamar en cada acción de tarea: emite una sola vez al día los ms desde la primera apertura. */
export function noteFirstActionOfDay(): void {
  try {
    const raw = localStorage.getItem(FIRST_OPEN_KEY);
    const rec = raw ? (JSON.parse(raw) as { day?: string; openedAt?: number; reported?: boolean }) : null;
    if (!rec || rec.day !== localDay() || rec.reported || typeof rec.openedAt !== 'number') return;
    localStorage.setItem(FIRST_OPEN_KEY, JSON.stringify({ ...rec, reported: true }));
    trackEvent({ name: 'first_action_of_day_ms', props: { ms: Math.max(0, Date.now() - rec.openedAt) } });
  } catch { /* ignore */ }
}
