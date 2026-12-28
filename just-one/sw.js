/* Service worker de Just One mobile : cache local pour jouer hors-ligne. */
const CACHE = 'just-one-v6';
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/words.js',
  './js/engine.js',
  './js/vendor/peerjs.min.js',
  './js/net.js',
  './js/app.js',
  './manifest.webmanifest',
  './icon.svg',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './fonts/fredoka.woff2',
  './fonts/caveat-brush.woff2'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  if (new URL(event.request.url).origin !== self.location.origin) return;
  // Réseau d'abord, cache en secours : les mises à jour sont vues tout de suite, et le jeu reste jouable hors-ligne.
  event.respondWith(
    fetch(event.request).then(function (resp) {
      if (resp && resp.ok) {
        const copy = resp.clone();
        caches.open(CACHE).then(function (c) { c.put(event.request, copy); });
      }
      return resp;
    }).catch(function () {
      return caches.match(event.request, { ignoreSearch: true });
    })
  );
});
