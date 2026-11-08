// Service worker: lets Daymate open without a connection and be installed
// on a phone's home screen. Network first, so you always get the newest
// version when online; the saved copy is only used when offline.
// Family data (/api/) is never cached here.

const CACHE = 'daymate-v1';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './css/styles.css',
  './js/app.js',
  './js/core/checkin.js',
  './js/core/dates.js',
  './js/core/family.js',
  './js/core/sample.js',
  './js/core/understand.js',
  './js/i18n.js',
  './js/main.js',
  './js/repo/local.js',
  './js/repo/remote.js',
  './js/screens/add.js',
  './js/screens/family.js',
  './js/screens/invite.js',
  './js/screens/join.js',
  './js/screens/offline.js',
  './js/screens/person.js',
  './js/screens/reminders.js',
  './js/screens/setup.js',
  './js/screens/today.js',
  './js/screens/welcome.js',
  './js/store.js',
  './js/ui/html.js',
  './js/ui/icons.js',
  './js/ui/items.js',
  './js/ui/overlay.js',
  './js/ui/people.js',
  './js/ui/you.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((hit) => hit || caches.match('./index.html'))),
  );
});
