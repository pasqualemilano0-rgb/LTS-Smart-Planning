const V = 'lts-sp-v5.1.0-brand1-dirfix1-porti2-pwa3';
const FILES = ['./', 'pwa.js', 'index.html', 'styles.css', 'v4.css', 'v47.css', 'v47.js', 'learn48.js', 'learn48w.js', 'sync49.mjs', 'cloud51.mjs', 'memory-bridge.mjs', 'customer-search.mjs', 'orari-terminal.mjs', 'app.js', 'engine.js', 'legal.js', 'memory.js', 'containers.js', 'optimizer.js', 'vessels.js', 'resources.js', 'eta.js', 'truck.js', 'trips.js', 'pending.js', 'ports.js', 'calibration.js', 'flow.js', 'v36.js', 'v40.js', 'icons.js', 'real.js', 'terminals.js', 'carriers.js', 'lts-client.mjs', 'lts-adapter.mjs', 'lts-import.mjs', 'manifest.json', 'icons/icon.svg', 'icons/lts-logo.png', 'icons/smart-planning-logo.png', 'icons/icon-192.png', 'icons/icon-512.png'];
/** Manifest: struttura e tipi rigorosi; se la risposta è errata o l'identità (id) cambia, resta l'ultima copia valida. */
const DISPLAY = ['standalone', 'fullscreen', 'minimal-ui', 'browser'], str = v => typeof v === 'string' && v.trim() !== '';
const manifestOk = (m, prec) => !!m && typeof m === 'object' && !Array.isArray(m) && str(m.name) && str(m.start_url) && (m.id === undefined || str(m.id)) && DISPLAY.includes(m.display) && (m.scope === undefined || str(m.scope)) && Array.isArray(m.icons) && m.icons.length > 0 && m.icons.every(i => i && typeof i === 'object' && str(i.src) && str(i.sizes) && (i.type === undefined || str(i.type)) && (i.purpose === undefined || str(i.purpose))) && (!prec || prec.id === undefined || m.id === prec.id);
async function manifest(req) {
  const cached = await caches.match(req), prec = cached ? await cached.clone().json().catch(() => null) : null;
  try { const n = await fetch(req); if (!valid(n) || !/json/i.test(n.headers.get('content-type') || '')) return cached || n; const m = await n.clone().json().catch(() => null); if (!manifestOk(m, manifestOk(prec) ? prec : null)) return cached || n; (await caches.open(V)).put(req, n.clone()); return n; } catch { return cached || Response.error(); }
}
const valid = n => n.ok && n.status === 200 && n.type === 'basic';
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('lts-sp-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (new URL(e.request.url).pathname.endsWith('/manifest.json')) { e.respondWith(manifest(e.request)); return; }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).then(n => { if (valid(n)) { const c = n.clone(); caches.open(V).then(x => x.put(e.request, c)); } return n; }).catch(() => caches.match('index.html'))));
});
