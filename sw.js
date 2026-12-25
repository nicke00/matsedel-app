// Service worker: gör appen användbar offline (cache-first för appens egna filer).
const CACHE = 'matsedel-v56';
const ASSETS = [
  './', 'index.html', 'styles.css', 'app.js', 'storage.js', 'ingredients.js', 'importer.js', 'nutrition.js', 'sync.js', 'images.js', 'share.js', 'lists.js', 'shared.js', 'symbols.js', 'community.js', 'tidy.js', 'moderation.js', 'seasonal.js', 'julafton.js', 'config.js',
  'manifest.webmanifest', 'manifest-samsung.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Nätet först (så att nya versioner syns direkt), cachen som reserv offline.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Supabase, proxyer m.m. går direkt till nätet
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 4000);
      const res = await fetch(e.request, { signal: ctrl.signal, cache: 'no-cache' });
      clearTimeout(t);
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    } catch {
      return (await cache.match(e.request, { ignoreSearch: true })) || (await cache.match('index.html')) || Response.error();
    }
  })());
});
