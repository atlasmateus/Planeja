const CACHE = 'viagem-v6';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './db.js',
  './dexie.mjs',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await Promise.all(
        ASSETS.map(async (url) => {
          try {
            await cache.add(url);
          } catch {
            /* arquivo opcional ausente; não bloqueia a instalação */
          }
        })
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(event.request);

    const network = fetch(event.request)
      .then((resp) => {
        if (resp && resp.ok) {
          const url = new URL(event.request.url);
          if (url.origin === self.location.origin) {
            cache.put(event.request, resp.clone());
          }
        }
        return resp;
      })
      .catch(() => cached);

    return cached || network;
  })());
});
