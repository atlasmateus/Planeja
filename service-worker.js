const CACHE = 'planeja-v16';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './dexie.mjs',
  './js/main.js',
  './js/db.js',
  './js/i18n.js',
  './js/i18n-extra.js',
  './js/currency.js',
  './js/ui.js',
  './js/state.js',
  './js/config.js',
  './js/prefs.js',
  './js/trash.js',
  './js/fab.js',
  './js/icons.js',
  './js/alerts.js',
  './js/trips.js',
  './js/planning.js',
  './js/goals.js',
  './js/expenses.js',
  './js/settings.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await Promise.all(
        ASSETS.map(async (url) => {
          try { await cache.add(new Request(url, { cache: 'reload' })); } catch { /* arquivo opcional ausente */ }
        })
      );
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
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
          if (url.origin === self.location.origin) cache.put(event.request, resp.clone());
        }
        return resp;
      })
      .catch(() => cached);

    return cached || network;
  })());
});
