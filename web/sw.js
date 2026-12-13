// Service worker: lets Daymate open without a connection and be installed
// on a phone's home screen. Network first, so you always get the newest
// version when online; the saved copy is only used when offline.
// Family data (/api/) is never cached here.

const CACHE = 'daymate-v5';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './css/styles.css',
  './js/app.js',
  './js/core/attention.js',
  './js/core/checkin.js',
  './js/core/ics-import.js',
  './js/core/understand-ko.js',
  './js/core/dates.js',
  './js/core/family.js',
  './js/core/sample.js',
  './js/core/understand.js',
  './js/i18n.js',
  './js/i18n-en.js',
  './js/i18n-es.js',
  './js/i18n-ko.js',
  './js/main.js',
  './js/push.js',
  './js/repo/local.js',
  './js/repo/remote.js',
  './js/screens/add.js',
  './js/screens/connect.js',
  './js/screens/display.js',
  './js/screens/family.js',
  './js/screens/invite.js',
  './js/screens/join.js',
  './js/screens/offline.js',
  './js/screens/person.js',
  './js/screens/reminders.js',
  './js/screens/setup.js',
  './js/screens/today.js',
  './js/screens/week.js',
  './js/screens/welcome.js',
  './js/store.js',
  './js/sync.js',
  './js/ui/attention.js',
  './js/ui/html.js',
  './js/ui/icons.js',
  './js/ui/items.js',
  './js/ui/overlay.js',
  './js/ui/people.js',
  './js/ui/pull.js',
  './js/ui/quick.js',
  './js/ui/suggestions.js',
  './js/ui/swipe.js',
  './js/ui/theme.js',
  './js/ui/you.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== SHARE_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// A reminder arrived from the server: show it. (Every push must show a
// notification, or iOS withdraws permission.)
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Daymate';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    tag: data.tag || undefined,
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    data: { url: data.url || '#/today' },
    renotify: Boolean(data.tag),
  }));
});

// Tapping the notification opens (or focuses) the app on the right screen.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '#/today', self.registration.scope).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    const open = clients.find((c) => c.url.startsWith(self.registration.scope));
    if (open) return open.focus().then((c) => (c && 'navigate' in c ? c.navigate(target) : c));
    return self.clients.openWindow(target);
  }));
});

// "Share to Daymate" from another app (Android, when installed). A photo is
// kept for the Add screen to read; text or a link goes straight to Add.
const SHARE_CACHE = 'daymate-share';
async function receiveShare(request) {
  const form = await request.formData();
  const file = form.get('image');
  if (file && typeof file === 'object' && file.size) {
    const cache = await caches.open(SHARE_CACHE);
    await cache.put('./shared-image', new Response(file, { headers: { 'Content-Type': file.type || 'image/jpeg' } }));
    return Response.redirect('./#/add/photo?shared=1', 303);
  }
  const text = [form.get('title'), form.get('text'), form.get('url')].filter(Boolean).join(' ').trim().slice(0, 500);
  return Response.redirect(text ? `./#/add/type?text=${encodeURIComponent(text)}` : './#/add', 303);
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/share-target')) {
    event.respondWith(receiveShare(event.request).catch(() => Response.redirect('./#/add', 303)));
    return;
  }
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
      .catch(() => caches.match(event.request).then((hit) => {
        if (hit) return hit;
        // Only a page load falls back to the app shell; a missing script or image must fail honestly.
        if (event.request.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      })),
  );
});
