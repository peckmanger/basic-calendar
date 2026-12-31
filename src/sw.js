// Cache names carry a prefix because other apps can share this address (user.github.io).
const PREFIX = 'basic-calendar-';
const CACHE = PREFIX + '__VERSION__';
const FILES = __FILES__;
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith(PREFIX) && x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  if (e.request.url.startsWith(self.registration.scope + 'icon-test/')) return; // a page of its own, not the app
  const key = e.request.mode === 'navigate' ? new URL('./', self.registration.scope).href : u.origin + u.pathname;
  e.respondWith(caches.open(CACHE).then((c) => c.match(key)).then((r) => r || fetch(e.request)));
});
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* shown without details */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Kalender', { body: d.body || '', tag: d.tag, icon: 'icon-192.png', badge: 'badge.png', data: { id: d.id, date: d.date } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { id, date } = e.notification.data || {};
  const url = new URL('./', self.registration.scope);
  if (date) url.searchParams.set('date', date);
  if (id) url.searchParams.set('event', id);
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => {
    const c = l.find((x) => x.url.startsWith(self.registration.scope));
    if (!c) return self.clients.openWindow(url.href);
    c.postMessage({ open: id, date });
    return c.focus();
  }));
});
