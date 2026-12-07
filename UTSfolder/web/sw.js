const CACHE_NAME = 'uts-store-observability-v5';

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(['index.html', 'manifest.json']))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(Promise.all([
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => (key === 'uts-store' || key.startsWith('uts-store-')) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    )),
    self.clients.claim()
  ]));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(e.request);
      if (response.ok) {
        await cache.put(e.request, response.clone()).catch((error) => {
          console.warn('Could not update the offline cache:', error);
        });
      }
      return response;
    } catch (error) {
      const cachedResponse = await cache.match(e.request);
      const pageFallback = e.request.mode === 'navigate'
        ? await cache.match(new URL('index.html', self.location).href)
        : null;
      if (cachedResponse || pageFallback) return cachedResponse || pageFallback;
      throw error;
    }
  })());
});