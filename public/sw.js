/* Keeps the app opening without a connection, and shows reminders.
   Newest files first; the saved copy is only used offline. Planner data is never cached here. */
const CACHE = 'keel-3';
const FILES = ['/', '/app.js', '/style.css', '/manifest.webmanifest', '/fonts/bricolage.woff2', '/fonts/figtree.woff2', '/fonts/rupee.woff2',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png', '/icons/favicon-32.png', '/icons/badge-96.png'];

self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));

self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok && !url.search) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' && await caches.match('/')) || Response.error()));
});

/* ---------- reminders ---------- */
const show = (title, body, tag, data, actions) =>
  self.registration.showNotification(title, { body, tag, data, actions, icon: '/icons/icon-192.png', badge: '/icons/badge-96.png' });

self.addEventListener('push', (e) => {
  let p = {};
  try { p = e.data.json(); } catch { /* show the fallback */ }
  e.waitUntil(show(p.title || 'Keel', p.body || 'Open your planner.', p.tag || 'keel', p.data || { url: '/#today' }, p.actions || []));
});

async function open(url) {
  const [page] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (!page) return self.clients.openWindow(url);
  await page.focus();
  page.postMessage({ type: 'open', url });
}
const post = (path, body) =>
  fetch('/api/' + path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || '/#today';
  if (e.action !== 'wake') return e.waitUntil(open(url));
  // The "I am up" button logs the time without opening the app.
  const n = new Date(), two = (x) => String(x).padStart(2, '0');
  const date = `${n.getFullYear()}-${two(n.getMonth() + 1)}-${two(n.getDate())}`, time = `${two(n.getHours())}:${two(n.getMinutes())}`;
  e.waitUntil(post('push-action', { date, time }).then(async (r) => {
    if (!r.ok) throw 0;
    return show('Logged', 'Up at ' + (await r.json()).time + '.', 'morning-' + date, { url: '/#today' }, []);
  }).catch(() => open('/?action=wake#today')));
});

/* The browser changed this device's address: register the new one. */
self.addEventListener('pushsubscriptionchange', (e) => e.waitUntil((async () => {
  const { publicKey } = await (await fetch('/api/push-config', { credentials: 'same-origin' })).json();
  const raw = atob(publicKey.replace(/-/g, '+').replace(/_/g, '/'));
  const s = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
  await post('push-subscribe', { subscription: s.toJSON(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' });
})().catch(() => {})));
