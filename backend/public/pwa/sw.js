/* Livocal PWA service worker: cached public shell + network-first pages. */
const CACHE_NAME = 'livocal-shell-v2';
const SHELL_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/site/brand.css',
  '/site/landing.css',
  '/site/landing.js',
  '/site/pwa-register.js',
  '/site/logo.svg',
  '/site/favicon.svg',
  '/static/icon-192.png',
  '/static/icon-512.png',
];

// Never cache authenticated, tokenised or API responses.
const NO_CACHE_PREFIXES = [
  '/api/',
  '/admin',
  '/buyer',
  '/i/',
  '/pr/',
  '/room/',
  '/call/',
  '/join/',
  '/add/',
  '/ws/',
];

function isCacheablePath(pathname) {
  return !NO_CACHE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix)
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          SHELL_ASSETS.map((url) =>
            cache.add(url).catch(() => {
              /* one missing optional shell asset must not abort install */
            })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!isCacheablePath(url.pathname)) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then((cached) => {
          if (cached) return cached;
          if (request.mode === 'navigate') {
            return caches.match('/').then((shell) => shell || Response.error());
          }
          return Response.error();
        })
      )
  );
});
