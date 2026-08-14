const CACHE = 'studyflow-shell-v5';
const SHELL = ['./', './index.html', './css/styles.css', './css/themes.css', './js/utils.js', './js/storage.js', './js/sync.js', './js/parser.js', './js/search.js', './js/scroll.js', './js/tools.js', './js/zoom.js', './js/ui.js', './js/main.js', './manifest.webmanifest', './assets/icons/studyflow-icon.svg'];

self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(caches.match(event.request).then(cached => {
    const network = fetch(event.request).then(response => {
      if (response && (response.ok || response.type === 'opaque')) caches.open(CACHE).then(cache => cache.put(event.request, response.clone()));
      return response;
    }).catch(() => cached);
    return cached || network;
  }));
});
