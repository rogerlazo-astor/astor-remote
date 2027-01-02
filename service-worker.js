const CACHE_NAME = 'astor-remote-pilot-20270102-lbm';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './funnel.css',
  './patient-guide.css',
  './patient-guide.js',
  './assets/foot-hero.jpg',
  './assets/foot-views.jpg',
  './assets/posture-views.jpg',
  './funnel.ui.js',
  './measurement.rules.js',
  './workflow.rules.js',
  './remote.html',
  './styles.modules.css',
  './production.ui.css',
  './astor.lab.css',
  './reception.lab.css',
  './auth.ui.js',
  './app.js',
  './app.mvp.js',
  './app.modules.js',
  './production.ui.js',
  './astor.lab.js',
  './reception.lab.js',
  './cloud.sync.js',
  './cloud.sync.css',
  './cloud.panel.js',
  './supabase.config.js',
  './js/engines/fabrication.engine.js',
  './js/data/materials.library.js',
  './manifest.webmanifest',
  './icon.svg',
  './assets/lbm-logo.jpg',
  './brand-lbm.css',
  './photo-guide.svg'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(key => key.startsWith('astor-remote-') && key !== CACHE_NAME).map(key => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // Keep the cache strictly limited to ASTOR application assets. Never cache API/auth/storage requests.
  if (url.origin !== self.location.origin) return;
  const scope = self.registration.scope;
  if (!ASSETS.some(asset => new URL(asset, scope).pathname === url.pathname)) return;
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request, { ignoreSearch: true })));
});

