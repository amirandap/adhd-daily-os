/* Service worker — network-first with offline fallback */
const CACHE_NAME = 'chichi-app-shell-v3';
const OFFLINE_URL = '/offline.html';

// Match Vite's hashed output: /assets/<name>-<hash>.<ext>
const HASHED_ASSET_RE = /\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/i;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      // Never let a failed precache abort install — a missing offline.html
      // would otherwise leave the SW permanently uninstalled.
      .then(cache => cache.addAll([OFFLINE_URL]).catch(() => {}))
  );
  self.skipWaiting();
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
 * "Failed to convert value to 'Response'" — which surfaced as a hard network
 * error on /signup whenever the network failed and offline.html wasn't cached.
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

self.addEventListener('fetch', event => {
  const { request } = event;

  // Skip non-HTTP(S) schemes (chrome-extension://, data:, etc.)
  if (!request.url.startsWith('http')) return;
  // Cache API does not support non-GET methods — skip POST/PUT/DELETE
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Bypass SW entirely for API calls — they must always be fresh.
  if (url.pathname.startsWith('/api/')) return;

  // Navigation requests: network-first, offline fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() => cacheOrOffline(OFFLINE_URL))
    );
    return;
  }

  // All other requests: network-first, cache fallback
  event.respondWith(
    fetch(request).then(response => {
      // Cache a copy of successful responses for offline use
      if (response.ok) {
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
      }
      return response;
    }).catch(() => cacheOrOffline(event.request))
  );
});
