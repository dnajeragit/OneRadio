const CACHE_NAME = 'oneradio-shell-v3';
const APP_SHELL = [
  './',
  './index.html',
  './privacy.html',
  './manifest.webmanifest',
  './styles/app.css',
  './src/actions.js',
  './src/app.js',
  './src/back-navigation.js',
  './src/catalog.js',
  './src/config.js',
  './src/favorites.js',
  './src/listening.js',
  './src/player.js',
  './src/rankings.js',
  './src/schedules.js',
  './src/state.js',
  './icons/oneradio.svg',
  './icons/oneradio-placeholder.svg',
  './icons/oneradio-180.png',
  './icons/oneradio-192.png',
  './icons/oneradio-512.png',
  './icons/oneradio-maskable-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(cacheNames => Promise.all(
        cacheNames
          .filter(cacheName =>
            (cacheName.startsWith('oneradio-shell-') && cacheName !== CACHE_NAME) ||
            cacheName.startsWith('radiofy-shell-')
          )
          .map(cacheName => caches.delete(cacheName))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match(request).then(cachedResponse => cachedResponse || caches.match('./index.html'))
      )
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cachedResponse => cachedResponse || fetch(request))
  );
});
