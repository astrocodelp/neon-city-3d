// Neon City service worker: installable PWA + offline shell and runtime asset cache.
// Bump CACHE_VERSION when changing the shell or caching strategy, AND when replacing any binary
// asset (models, textures, city tiles, films): those are served from the cache without refetching,
// and most have no ?v= query, so ASSET_VERSION alone does not reach them.
const CACHE_VERSION = 'v6';
const CACHE = `neon-city-${CACHE_VERSION}`;
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './game.css',
  './fx.css',
  './casino.css',
  './phone.css',
  './storefront.css',
  './ai-media.css',
  './jobs.css',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function networkFirst(request, fallbackUrl) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response && response.status === 200 && response.type === 'basic') {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const cached = await cache.match(request, { ignoreSearch: true })
      || await cache.match(fallbackUrl);
    if (cached) return cached;
    return new Response('Offline', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
}

// Same set vercel.json serves as immutable.
const IMMUTABLE = /\/assets\/.*\.(glb|gltf|bin|png|jpe?g|webp|ktx2|mp4|webm)$/;

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  // Refetching a cached binary would download the whole game again on every visit.
  if (cached && IMMUTABLE.test(new URL(request.url).pathname)) return cached;
  // Always ask the server, so an earlier bad/404 response cannot poison a fresh visit: a cached
  // file is revalidated (304 when unchanged), a missing one is fetched in full.
  const update = fetch(request, { cache: cached ? 'no-cache' : 'reload' }).then(response => {
    if (response && response.status === 200 && response.type === 'basic') {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  });
  if (cached) {
    update.catch(() => {});
    return cached;
  }
  try {
    return await update;
  } catch {
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.headers.has('range')) return;
  if (url.pathname.endsWith('/sw.js')) return;
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, './index.html'));
    return;
  }
  event.respondWith(staleWhileRevalidate(request));
});
