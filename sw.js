const V = 'lts-sp-v5.1.0-brand1-dirfix1-porti2-pwa2';
const FILES = ['./', 'pwa.js', 'index.html', 'styles.css', 'v4.css', 'v47.css', 'v47.js', 'learn48.js', 'learn48w.js', 'sync49.mjs', 'cloud51.mjs', 'memory-bridge.mjs', 'customer-search.mjs', 'orari-terminal.mjs', 'app.js', 'engine.js', 'legal.js', 'memory.js', 'containers.js', 'optimizer.js', 'vessels.js', 'resources.js', 'eta.js', 'truck.js', 'trips.js', 'pending.js', 'ports.js', 'calibration.js', 'flow.js', 'v36.js', 'v40.js', 'icons.js', 'real.js', 'terminals.js', 'carriers.js', 'lts-client.mjs', 'lts-adapter.mjs', 'lts-import.mjs', 'manifest.json', 'icons/icon.svg', 'icons/lts-logo.png', 'icons/smart-planning-logo.png', 'icons/icon-192.png', 'icons/icon-512.png'];
const valid = n => n.ok && n.status === 200 && n.type === 'basic';
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (new URL(e.request.url).pathname.endsWith('/manifest.json')) { e.respondWith(fetch(e.request).then(async n => { if (!valid(n)) return (await caches.match(e.request)) || n; const t = n.clone(), v = await n.clone().json().then(m => m && m.start_url && m.icons, () => false); if (!v) return (await caches.match(e.request)) || n; caches.open(V).then(x => x.put(e.request, t)); return n; }).catch(() => caches.match(e.request))); return; }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).then(n => { if (valid(n)) { const c = n.clone(); caches.open(V).then(x => x.put(e.request, c)); } return n; }).catch(() => caches.match('index.html'))));
});
