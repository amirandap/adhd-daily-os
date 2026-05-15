/* Service worker — strategies per request type:
 *   - Hashed static assets (Vite output `/assets/*-[hash].(js|css|woff2|...)`)
 *     → cache-first. Filenames are immutable, so this gives INSTANT repeat
 *       visits with zero network round-trip (industry standard for Vite/CRA).
 *   - Navigations (HTML)               → network-first, offline fallback.
 *   - Same-origin API (`/api/*`)       → bypass SW (always fresh, no cache).
 *   - Everything else                  → network-first, cache fallback.
 */
const CACHE_NAME = 'chichi-app-shell-v3';
const OFFLINE_URL = '/offline.html';

// Match Vite's hashed output: /assets/<name>-<hash>.<ext>
const HASHED_ASSET_RE = /\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/i;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll([OFFLINE_URL]))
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
      fetch(request).catch(() => caches.match(OFFLINE_URL))
    );
    return;
  }

  // Hashed immutable assets: cache-first → instant repeat loads.
  if (url.origin === self.location.origin && HASHED_ASSET_RE.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(cached => {
        if (cached) return cached;
        return fetch(request).then(response => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
          }
          return response;
        });
      })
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
    }).catch(() => caches.match(request))
  );
});
