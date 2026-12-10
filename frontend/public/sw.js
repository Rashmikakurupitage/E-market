// Service worker: keeps the app opening on weak signal or with no connection.
// - Public pages (Home, Store, Help...) are network first, with the last copy kept for offline use.
//   Personal pages (account, dashboard, admin, login) are never stored.
// - The app's own files are cached for speed; product photos are kept (up to a limit) so saved products show their pictures.
// - API calls always go to the network. The Store keeps its own saved product list (src/lib/offlineCatalog.js).
const VERSION = 'v3';
const STATIC_CACHE = `lw-static-${VERSION}`;
const PAGE_CACHE = `lw-pages-${VERSION}`;
const IMAGE_CACHE = `lw-images-${VERSION}`;
const OFFLINE_URL = '/offline.html';
const MAX_PAGES = 30;
const MAX_IMAGES = 80;

// Pages that are the same for everyone, so they are safe to keep on the phone
const PUBLIC_PAGES = /^\/(store|about|support|faq|e-learning|public-services|privacy|terms)?\/?$/;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      await cache.addAll([OFFLINE_URL, '/logo.png', '/icons/icon-192.png']);
      // Home and Store open offline even before they have been visited (best effort)
      const pages = await caches.open(PAGE_CACHE);
      await Promise.all(['/', '/store'].map((url) => fetch(url).then((res) => res.ok && pages.put(url, res)).catch(() => {})));
    })()
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const keep = [STATIC_CACHE, PAGE_CACHE, IMAGE_CACHE];
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => !keep.includes(key)).map((key) => caches.delete(key)))).then(() => self.clients.claim())
  );
});

// Keep a cache from growing without end: drop the oldest entries
async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i += 1) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Page visits: network first. Public pages are saved for next time; with no connection the saved copy or the offline page is shown.
  if (request.mode === 'navigate') {
    const publicPage = url.origin === self.location.origin && PUBLIC_PAGES.test(url.pathname);
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (publicPage && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(PAGE_CACHE).then((cache) => cache.put(url.pathname, copy)).then(() => trim(PAGE_CACHE, MAX_PAGES));
          }
          return response;
        })
        .catch(async () => (publicPage && (await caches.match(url.pathname, { cacheName: PAGE_CACHE }))) || caches.match(OFFLINE_URL))
    );
    return;
  }

  // Product photos (also from the API server): saved copy first, refreshed in the background
  if (request.destination === 'image' && (url.origin === self.location.origin || url.pathname.startsWith('/api/products/images/'))) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const fresh = fetch(request)
          .then((response) => {
            if (response.ok || response.type === 'opaque') {
              cache.put(request, response.clone()).then(() => trim(IMAGE_CACHE, MAX_IMAGES));
            }
            return response;
          })
          .catch(() => cached);
        return cached || fresh;
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return; // other API calls and external sites go straight to the network

  // Built files and icons: cached copy first, refreshed in the background
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/') || /\.(png|jpe?g|svg|webp|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fresh = fetch(request)
          .then((response) => {
            if (response.ok) caches.open(STATIC_CACHE).then((cache) => cache.put(request, response.clone()));
            return response;
          })
          .catch(() => cached);
        return cached || fresh;
      })
    );
  }
});
