importScripts('./tiles/manifest.js');

// Bump together with the 最後更新 stamp in index.html
const CACHE_NAME = 'hk-macau-travel-v13';
const RUNTIME_TILES = 'osm-runtime-tiles';

// Must all succeed for the app to install
const coreFiles = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './vendor/leaflet/leaflet.js',
  './vendor/leaflet/leaflet.css',
  './tiles/manifest.js'
];

// Photos and bundled map tiles: cached one by one so a single failure doesn't block install
const extraFiles = [
  './images/avenue-of-stars.jpg',
  './images/central-market.jpg',
  './images/goldfish-street.jpg',
  './images/hk-airport.jpg',
  './images/hotel-dorsett-mongkok.jpg',
  './images/hotel-macau-square.jpg',
  './images/house-of-dancing-water.jpg',
  './images/ladies-market.jpg',
  './images/langham-place.jpg',
  './images/luk-on-kui.jpg',
  './images/macau-airport.jpg',
  './images/night-bus.jpg',
  './images/outer-harbour-terminal.jpg',
  './images/parisian.jpg',
  './images/rua-do-cunha.jpg',
  './images/ruins-of-st-paul.jpg',
  './images/senado-square.jpg',
  './images/sik-fan-company.jpg',
  './images/sneaker-street.jpg',
  './images/st-dominic.jpg',
  './images/taipa-houses.jpg',
  './images/tram.jpg',
  './images/travessa-paixao.jpg',
  './images/turbojet.jpg',
  './images/venetian.jpg',
  './images/villain-hitting.jpg',
  './images/wong-tai-sin.jpg'
].concat(OFFLINE_TILES.map(t => './tiles/' + t + '.png'));

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(coreFiles).then(() =>
        Promise.all(extraFiles.map(url => cache.add(url).catch(() => null)))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(names => Promise.all(
      names.filter(n => n !== CACHE_NAME && n !== RUNTIME_TILES).map(n => caches.delete(n))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Live OpenStreetMap tiles: keep whatever was viewed online for later offline use
  if (url.hostname === 'tile.openstreetmap.org') {
    event.respondWith(
      caches.open(RUNTIME_TILES).then(cache =>
        cache.match(req).then(hit => hit || fetch(req).then(res => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        }))
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // App files: cache first, then network
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => {
      if (hit) return hit;
      return fetch(req).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
        }
        return res;
      });
    }).catch(() => {
      if (req.mode === 'navigate') return caches.match('./index.html');
    })
  );
});
