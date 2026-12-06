/* Service worker — assets cache-first, navegaciones network-first con offline.html.
 * __BUILD_ID__ lo reemplaza el plugin `sw-build-id` de vite.config.ts al compilar:
 * cada build tiene su propio caché y el anterior se borra en `activate`. */
const BUILD_ID = '__BUILD_ID__';
const CACHE_NAME = `chichi-app-shell-${BUILD_ID}`;
const OFFLINE_URL = '/offline.html';

// Match Vite's hashed output: /assets/<name>-<hash>.<ext> (inmutables)
const HASHED_ASSET_RE = /\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/i;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      // Never let a failed precache abort install — a missing offline.html
      // would otherwise leave the SW permanently uninstalled.
      .then(cache => cache.addAll([OFFLINE_URL]).catch(() => {}))
  );
  // Sin skipWaiting automático: una versión nueva espera a que el usuario
  // toque "Actualizar" en el aviso (ver src/pwa/). Mensaje SKIP_WAITING abajo.
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  // Delete old caches so stale assets don't stick around
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

/**
 * Always resolves to a real Response. `caches.match()` resolves to `undefined`
 * on a miss, and passing that to respondWith() throws
 * "Failed to convert value to 'Response'".
 */
function cacheOrOffline(request) {
  return caches.match(request)
    .then(hit => hit || caches.match(OFFLINE_URL))
    .then(hit => hit || new Response('Sin conexión', {
      status: 503,
      statusText: 'Service Unavailable',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    }));
}

function putInCache(request, response) {
  const clone = response.clone();
  caches.open(CACHE_NAME).then(cache => cache.put(request, clone)).catch(() => {});
}

self.addEventListener('fetch', event => {
  const { request } = event;

  // Skip non-HTTP(S) schemes (chrome-extension://, data:, etc.)
  if (!request.url.startsWith('http')) return;
  // Cache API does not support non-GET methods — skip POST/PUT/DELETE
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Solo mismo origen: una API en otro origen (VITE_API_URL) lleva auth y
  // jamás debe pasar por el caché; tampoco fuentes/CDN de terceros.
  if (url.origin !== self.location.origin) return;
  // Bypass SW entirely for API calls — they must always be fresh.
  if (url.pathname.startsWith('/api/')) return;
  // Respuestas con credenciales no se cachean nunca.
  if (request.headers.has('Authorization')) return;

  // Navigation requests: network-first, offline fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match(OFFLINE_URL).then(hit => hit || cacheOrOffline(request)))
    );
    return;
  }

  // Assets con hash: cache-first (el contenido nunca cambia bajo la misma URL)
  if (HASHED_ASSET_RE.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(hit => hit || fetch(request).then(response => {
        if (response.ok) putInCache(request, response);
        return response;
      }))
    );
    return;
  }

  // Resto (iconos, manifest...): network-first, caché como respaldo
  event.respondWith(
    fetch(request).then(response => {
      if (response.ok) putInCache(request, response);
      return response;
    }).catch(() => cacheOrOffline(request))
  );
});
