const V = 'lts-sp-v5.1.0-brand1-dirfix1-porti2-autisti1-v53pd-ui1-persist1-stab1-pwa6';
const FILES = ['./', 'pwa.js', 'index.html', 'styles.css', 'v4.css', 'v47.css', 'v53ui.css', 'desk53.js', 'lavoro.js', 'v47.js', 'learn48.js', 'learn48w.js', 'sync49.mjs', 'cloud51.mjs', 'memory-bridge.mjs', 'customer-search.mjs', 'orari-terminal.mjs', 'app.js', 'engine.js', 'legal.js', 'memory.js', 'containers.js', 'optimizer.js', 'vessels.js', 'resources.js', 'eta.js', 'truck.js', 'trips.js', 'pending.js', 'ports.js', 'autisti.js', 'assign53.mjs', 'apprendimento53.mjs', 'sostituzioni53.mjs', 'multiday53.mjs', 'predittivo53.mjs', 'aggancio53.mjs', 'ritorno53.mjs', 'memoria53.mjs', 'appr53.mjs', 'calibration.js', 'flow.js', 'v36.js', 'v40.js', 'icons.js', 'real.js', 'terminals.js', 'carriers.js', 'lts-client.mjs', 'lts-adapter.mjs', 'lts-import.mjs', 'manifest.json', 'icons/icon.svg', 'icons/lts-logo.png', 'icons/smart-planning-logo.png', 'icons/icon-192.png', 'icons/icon-512.png'];
/** Identità CANONICA dell'app (id, start_url, scope) fissata nel codice del service worker, indipendente da versione e contenuto delle cache: un manifest con identità diversa è sempre rifiutato (cambiarla richiede una modifica rivista di questo file). */
const DISPLAY = ['standalone', 'fullscreen', 'minimal-ui', 'browser'], str = v => typeof v === 'string' && v.trim() !== '';
const IDENT = { id: './', start_url: './', scope: './' };
const manifestOk = m => !!m && typeof m === 'object' && !Array.isArray(m) && str(m.name) && m.id === IDENT.id && m.start_url === IDENT.start_url && m.scope === IDENT.scope && DISPLAY.includes(m.display) && Array.isArray(m.icons) && m.icons.length > 0 && m.icons.every(i => i && typeof i === 'object' && str(i.src) && str(i.sizes) && (i.type === undefined || str(i.type)) && (i.purpose === undefined || str(i.purpose)));
/** Le cache sono IMMUTABILI dopo la costruzione: nessuna scrittura a runtime (tutto è in precache), quindi nessun writer tardivo può ricreare o corrompere una cache già sostituita. Il manifest di rete è servito solo se valido, altrimenti resta la copia validata in precache. */
async function manifest(req) {
  const best = await piuRecente(await nomi()), cached = best ? await leggi(best, MAN) : null;
  try { const n = await fetch(req); if (!valid(n) || !/json/i.test(n.headers.get('content-type') || '')) return cached || n; return manifestOk(await parse(n)) ? n : (cached || n); } catch { return cached || Response.error(); }
}
const valid = n => n.ok && n.status === 200 && n.type === 'basic';
const MAN = 'manifest.json', OK = '.commit', PFX = 'lts-sp-';
const parse = async r => (r ? r.clone().json().catch(() => null) : null);
const stampDi = n => (n.includes('@') ? n.slice(n.indexOf('@') + 1) : '');
const nomi = async () => (await caches.keys()).filter(x => x.startsWith(PFX));
const leggi = (n, f) => caches.match(f, { cacheName: n });
/** Cache confermata: con nome `@` serve il marcatore; le cache precedenti (senza marcatore) sono valide solo se hanno index.html e un manifest con l'identità canonica. */
const conferma = async n => (n.includes('@') ? !!(await leggi(n, OK)) : !!(await leggi(n, 'index.html'))) && manifestOk(await parse(await leggi(n, MAN)));
const piuRecente = async (lista) => { let best = null; for (const n of lista) if (await conferma(n) && (!best || stampDi(n) > stampDi(best))) best = n; return best; };
/** Installazione: la cache ha un nome UNICO per installazione ed è «confermata» da un marcatore scritto per ultimo, dopo che tutti i file sono 200/basic e il manifest è semanticamente valido (stesso id dell'ultimo valido). In caso di errore si elimina solo la cache di questa installazione: SW e cache validi precedenti restano intatti. */
async function precarica() {
  const nome = V + '@' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  try {
    const r = await Promise.all(FILES.map(f => fetch(new Request(f, { cache: 'reload' }))));
    r.forEach((n, i) => { if (!valid(n)) throw new Error('risposta non valida: ' + FILES[i]); });
    const mi = FILES.indexOf(MAN); if (!/json/i.test(r[mi].headers.get('content-type') || '') || !manifestOk(await parse(r[mi]))) throw new Error('manifest non valido');
    const c = await caches.open(nome); await Promise.all(FILES.map((f, i) => c.put(f, r[i]))); await c.put(OK, new Response('ok'));
  } catch (e) { await caches.delete(nome); throw e; }
}
/** Attivazione: si adotta la cache confermata più recente di questa versione e solo allora si eliminano le altre; se non ce n'è una valida, restano tutte le cache precedenti. */
async function attiva() {
  const mie = (await nomi()).filter(x => x.startsWith(V + '@')), scelta = await piuRecente(mie);
  if (!scelta) { await Promise.all(mie.map(x => caches.delete(x))); return false; }
  await Promise.all((await nomi()).filter(x => x !== scelta).map(x => caches.delete(x))); await self.clients.claim(); return true;
}
self.addEventListener('install', e => { e.waitUntil(precarica().then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(attiva()); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (new URL(e.request.url).pathname.endsWith('/manifest.json')) { e.respondWith(manifest(e.request)); return; }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).catch(() => caches.match('index.html'))));
});
