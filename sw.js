const V = 'lts-sp-v7.1.0-pwa32';
const FILES = ['./', 'pwa.js', 'index.html', 'styles.css', 'v4.css', 'v47.css', 'v53ui.css', 'desk53.js', 'lavoro.js', 'v47.js', 'learn48.js', 'learn48w.js', 'sync49.mjs', 'cloud51.mjs', 'direct71.mjs', 'memory-bridge.mjs', 'customer-search.mjs', 'clienti65.mjs', 'condiviso69.mjs', 'continuita661.mjs', 'memoria67.mjs', 'orari-terminal.mjs', 'app.js', 'd1/integrazione.mjs', 'd1/client.mjs', 'engine.js', 'operativo38.mjs', 'legal.js', 'memory.js', 'containers.js', 'magazzino64.mjs', 'magazzino64-ui.mjs', 'potenza68.mjs', 'booking68.mjs', 'torre68.mjs', 'optimizer.js', 'vessels.js', 'resources.js', 'eta.js', 'truck.js', 'trips.js', 'pending.js', 'ports.js', 'autisti.js', 'assign53.mjs', 'apprendimento53.mjs', 'sostituzioni53.mjs', 'multiday53.mjs', 'predittivo53.mjs', 'aggancio53.mjs', 'ritorno53.mjs', 'memoria53.mjs', 'appr53.mjs', 'core60.mjs', 'recovery60.mjs', 'health60.mjs', 'sessione60.mjs', 'calibration.js', 'flow.js', 'v36.js', 'v40.js', 'icons.js', 'real.js', 'terminals.js', 'carriers.js', 'lts-client.mjs', 'lts-adapter.mjs', 'lts-import.mjs', 'manifest.json', 'icons/icon-pro.svg', 'icons/lts-logo.png', 'icons/smart-planning-logo.png', 'icons/icon-pro-192.png', 'icons/icon-pro-512.png'];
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
/** Integrità del pacchetto (V6.0): `integrity.json` (generato dalla costruzione, scripts/build60.mjs) elenca lo SHA-256 di ogni file del precache; ogni risposta deve coincidere, altrimenti l'installazione è annullata e resta l'ultima cache valida. Il file può mancare solo in sviluppo (localhost). */
const LOCALE = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async b => hex(await crypto.subtle.digest('SHA-256', b));
async function integrita(r) { // r: corpi già letti (ArrayBuffer), nello stesso ordine di FILES
  let m = null; try { const ir = await fetch(new Request('integrity.json', { cache: 'reload' })); m = valid(ir) ? await ir.clone().json().catch(() => null) : null; } catch {}
  if (m === null) { if (LOCALE) return; throw new Error('integrity.json assente'); }
  if (typeof m !== 'object' || m.v !== 1 || !m.files || typeof m.files !== 'object' || Array.isArray(m.files)) throw new Error('integrity.json non valido');
  for (let i = 0; i < FILES.length; i++) { if (FILES[i] === 'sw.js') continue; const n = FILES[i] === './' ? 'index.html' : FILES[i]; if (typeof m.files[n] !== 'string' || await sha(r[i]) !== m.files[n]) throw new Error('integrità non verificata: ' + n); }
}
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
    const net = await Promise.all(FILES.map(f => fetch(new Request(f, { cache: 'reload' }))));
    net.forEach((n, i) => { if (!valid(n)) throw new Error('risposta non valida: ' + FILES[i]); });
    const buf = await Promise.all(net.map(n => n.arrayBuffer())), r = net.map((n, i) => new Response(buf[i], { status: n.status, statusText: n.statusText, headers: n.headers }));
    await integrita(buf);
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
