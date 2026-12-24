/*
 * Tested Mind Cards: service worker for offline use.
 * It only stores the app's own files. It never sees or sends your cards.
 * Strategy: answer from the cache at once, then refresh the cache in the
 * background, so a new version appears on the next visit.
 */
var CACHE = 'tested-mind-cards-v5';
var FILES = [
  './',
  'index.html',
  'css/style.css',
  'js/core.js',
  'js/app.js',
  'manifest.webmanifest',
  'art/ground.webp',
  'art/field-teal.webp',
  'art/field-ember.webp',
  'icons/favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) { 
      // 'reload' skips the browser's own cache, so a new version is never mixed with old files.
      return cache.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
    })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(req, { ignoreSearch: true }).then(function (cached) {
      var network = fetch(req).then(function (res) {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(function () { return cached; });
      if (cached) {
        event.waitUntil(network.catch(function () {}));
        return cached;
      }
      return network;
    });
  }));
});
