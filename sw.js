const V = 'lts-sp-v5.1.0-brand1-dirfix1-porti2-autisti1-v53pd-ui1-persist1-stab1-pwa4';
const FILES = ['./', 'pwa.js', 'index.html', 'styles.css', 'v4.css', 'v47.css', 'v53ui.css', 'desk53.js', 'lavoro.js', 'v47.js', 'learn48.js', 'learn48w.js', 'sync49.mjs', 'cloud51.mjs', 'memory-bridge.mjs', 'customer-search.mjs', 'orari-terminal.mjs', 'app.js', 'engine.js', 'legal.js', 'memory.js', 'containers.js', 'optimizer.js', 'vessels.js', 'resources.js', 'eta.js', 'truck.js', 'trips.js', 'pending.js', 'ports.js', 'autisti.js', 'assign53.mjs', 'apprendimento53.mjs', 'sostituzioni53.mjs', 'multiday53.mjs', 'predittivo53.mjs', 'aggancio53.mjs', 'ritorno53.mjs', 'memoria53.mjs', 'calibration.js', 'flow.js', 'v36.js', 'v40.js', 'icons.js', 'real.js', 'terminals.js', 'carriers.js', 'lts-client.mjs', 'lts-adapter.mjs', 'lts-import.mjs', 'manifest.json', 'icons/icon.svg', 'icons/lts-logo.png', 'icons/smart-planning-logo.png', 'icons/icon-192.png', 'icons/icon-512.png'];
/** Manifest: struttura e tipi rigorosi; se la risposta è errata o l'identità (id) cambia, resta l'ultima copia valida. */
const DISPLAY = ['standalone', 'fullscreen', 'minimal-ui', 'browser'], str = v => typeof v === 'string' && v.trim() !== '';
const manifestOk = (m, prec) => !!m && typeof m === 'object' && !Array.isArray(m) && str(m.name) && str(m.start_url) && (m.id === undefined || str(m.id)) && DISPLAY.includes(m.display) && (m.scope === undefined || str(m.scope)) && Array.isArray(m.icons) && m.icons.length > 0 && m.icons.every(i => i && typeof i === 'object' && str(i.src) && str(i.sizes) && (i.type === undefined || str(i.type)) && (i.purpose === undefined || str(i.purpose))) && (!prec || prec.id === undefined || m.id === prec.id);
async function manifest(req) {
  const cached = await caches.match(req), prec = cached ? await cached.clone().json().catch(() => null) : null;
  try { const n = await fetch(req); if (!valid(n) || !/json/i.test(n.headers.get('content-type') || '')) return cached || n; const m = await n.clone().json().catch(() => null); if (!manifestOk(m, manifestOk(prec) ? prec : null)) return cached || n; if (await caches.has(V)) (await caches.open(V)).put(req, n.clone()); return n; } catch { return cached || Response.error(); }
}
const valid = n => n.ok && n.status === 200 && n.type === 'basic';
const MAN = 'manifest.json';
const parse = async r => (r ? r.clone().json().catch(() => null) : null);
const ultimoValido = async () => { for (const k of (await caches.keys()).filter(x => x.startsWith('lts-sp-') && x !== V)) { const m = await parse(await (await caches.open(k)).match(MAN)); if (manifestOk(m)) return m; } return null; };
/** Precache con validazione: nessun file errato (HTTP non 200 o manifest semanticamente invalido) entra nella nuova cache; se qualcosa non va, la nuova cache viene scartata e l'installazione fallisce, così restano attivi SW e cache validi precedenti. */
async function precarica() {
  const prec = await ultimoValido();
  try {
    const r = await Promise.all(FILES.map(f => fetch(new Request(f, { cache: 'reload' }))));
    r.forEach((n, i) => { if (!valid(n)) throw new Error('risposta non valida: ' + FILES[i]); });
    const m = await parse(r[FILES.indexOf(MAN)]); if (!/json/i.test(r[FILES.indexOf(MAN)].headers.get('content-type') || '') || !manifestOk(m, prec)) throw new Error('manifest non valido');
    const c = await caches.open(V); await Promise.all(FILES.map((f, i) => c.put(f, r[i])));
  } catch (e) { await caches.delete(V); throw e; }
}
/** Attivazione: la cache nuova deve contenere un manifest valido; altrimenti viene scartata e le cache precedenti restano. */
async function attiva() {
  if (!manifestOk(await parse(await (await caches.open(V)).match(MAN)), await ultimoValido())) { await caches.delete(V); return false; }
  const pulisci = async () => Promise.all((await caches.keys()).filter(x => x.startsWith('lts-sp-') && x !== V).map(x => caches.delete(x)));
  await pulisci(); await self.clients.claim(); await pulisci(); return true;
}
self.addEventListener('install', e => { e.waitUntil(precarica().then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(attiva()); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (new URL(e.request.url).pathname.endsWith('/manifest.json')) { e.respondWith(manifest(e.request)); return; }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).then(n => { if (valid(n)) { const c = n.clone(); caches.has(V).then(h => h && caches.open(V).then(x => x.put(e.request, c))); } return n; }).catch(() => caches.match('index.html'))));
});
