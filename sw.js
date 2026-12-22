/* BusinessOS service worker. Keeps the app itself on the device so it opens instantly and works with no connection.
 * - The page (index.html) is served from the device first, then refreshed quietly in the background.
 *   When a newer version has arrived, open pages are told so they can offer a reload. Nothing reloads by itself.
 * - Fonts and images are kept after first use.
 * - Calls to the server (POST) are never touched here: the app handles its own offline queue.
 * Built by build.js: the version below changes whenever index.html changes. */
const VERSION = 'a016f473eaf9';
const SHELL = 'bos-shell-' + VERSION, RUNTIME = 'bos-rt-1';
const ROOT = new URL('./', self.registration.scope).href;
const FILES = ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await c.put(ROOT, await fetchFresh(ROOT));
    await Promise.all(FILES.map((f) => c.add(new Request(f, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const ks = await caches.keys();
    await Promise.all(ks.filter((k) => k.indexOf('bos-shell-') === 0 && k !== SHELL).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});
async function fetchFresh(url) { const r = await fetch(new Request(url, { cache: 'no-cache' })); if (!r.ok) throw new Error('bad status'); return r; }
async function refreshShell() {
  const r = await fetchFresh(ROOT), c = await caches.open(SHELL), old = await c.match(ROOT);
  const a = old ? await old.clone().text() : null, b = await r.clone().text();
  await c.put(ROOT, r);
  if (a !== null && a !== b) (await self.clients.matchAll()).forEach((cl) => cl.postMessage({ type: 'bos-update' }));
}
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate' && url.origin === self.location.origin) {
    e.respondWith((async () => {
      const c = await caches.open(SHELL), hit = await c.match(ROOT);
      const upd = refreshShell().catch(() => {});
      e.waitUntil(upd);
      if (hit) return hit;
      await upd; return (await c.match(ROOT)) || fetch(req);
    })());
    return;
  }
  if (url.origin === self.location.origin) {
    if (FILES.some((f) => url.pathname.endsWith('/' + f))) e.respondWith(caches.open(SHELL).then((c) => c.match(req).then((h) => h || fetch(req))));
    else if (/\/assets\/[\w.-]+\.(webp|jpg)$/.test(url.pathname)) e.respondWith((async () => { const c = await caches.open(RUNTIME), hit = await c.match(req); const net = fetch(req).then((r) => { if (r && r.ok) c.put(req, r.clone()).then(() => trim(c)); return r; }).catch(() => null); return hit || (await net) || Response.error(); })());
    return;
  }
  if (/(^|\.)fonts\.(googleapis|gstatic)\.com$|(^|\.)images\.unsplash\.com$|(^|\.)cdnjs\.cloudflare\.com$/.test(url.hostname)) {
    e.respondWith((async () => {
      const c = await caches.open(RUNTIME), hit = await c.match(req);
      const net = fetch(req).then((r) => { if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()).then(() => trim(c)); return r; }).catch(() => null);
      return hit || (await net) || Response.error();
    })());
  }
});
async function trim(c) { const ks = await c.keys(); if (ks.length > 120) await Promise.all(ks.slice(0, ks.length - 120).map((k) => c.delete(k))); }
