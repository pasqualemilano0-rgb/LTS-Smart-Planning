import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { initPwa } from '../pwa.js';
/** Audit: manifest non memorizzato se risposta errata; ultima versione valida conservata; stato installazione rivalutato al ritorno in primo piano; dati locali intatti. */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const mkWin = () => { const l = {}, dl = {}; return { l, dl, matchMedia: () => ({ matches: false, addEventListener() {} }), navigator: { apps: [], getInstalledRelatedApps() { return Promise.resolve(this.apps); } }, addEventListener: (t, f) => (l[t] ||= []).push(f), document: { visibilityState: 'visible', addEventListener: (t, f) => (dl[t] ||= []).push(f) } }; };
test('PWA: ritorno in primo piano rivaluta lo stato (installata → rimossa e viceversa)', async () => {
  const w = mkWin(), seen = []; const p = initPwa(w, s => seen.push(s)); await new Promise(r => setTimeout(r, 5)); assert.equal(p.state(), 'non-determinabile');
  w.navigator.apps = [{ id: 'x' }]; w.dl.visibilitychange.forEach(f => f()); await new Promise(r => setTimeout(r, 5)); assert.equal(p.state(), 'installata-rilevata');
  w.navigator.apps = []; w.l.pageshow.forEach(f => f()); await new Promise(r => setTimeout(r, 5)); assert.equal(p.state(), 'non-determinabile');
  w.l.appinstalled.forEach(f => f()); assert.equal(p.state(), 'installata-sessione'); w.l.pageshow.forEach(f => f()); await new Promise(r => setTimeout(r, 5)); assert.equal(p.state(), 'non-determinabile');
});
let browser = null, srv = null, url = '', skip = false, modo = 'ok', swSuf = '', swNota = '';
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000, ...(process.env.LTS_QA_CHROMIUM_PATH ? { executablePath: process.env.LTS_QA_CHROMIUM_PATH, args: ['--no-sandbox'] } : {}) }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; if (u.endsWith('/manifest.json') && modo !== 'ok') { if (modo === '404') { r.writeHead(404, { 'content-type': 'text/html' }); return r.end('<h1>non trovato</h1>'); } if (modo === '500') { r.writeHead(500); return r.end('err'); } if (modo.startsWith('{')) { r.writeHead(200, { 'content-type': 'application/manifest+json' }); return r.end(modo); } if (modo === 'tipo') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(readFileSync(ROOT + 'manifest.json')); } if (modo === 'id') { const j = JSON.parse(readFileSync(ROOT + 'manifest.json', 'utf8')); j.id = '/altra-app'; r.writeHead(200, { 'content-type': 'application/manifest+json' }); return r.end(JSON.stringify(j)); } r.writeHead(200, { 'content-type': 'application/json' }); return r.end('{rotto'); } if (u.endsWith('/sw.js') && (swSuf || swNota)) { r.writeHead(200, { 'content-type': 'text/javascript' }); return r.end(readFileSync(ROOT + 'sw.js', 'utf8').replace(/(const V = 'lts-sp-[^']*)'/, `$1${swSuf}'`) + swNota); } const f = join(ROOT, normalize(u).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }).listen(0); url = `http://127.0.0.1:${srv.address().port}/`; }
}
after(async () => { await browser?.close(); srv?.close(); });
test('PWA: senza API di rilevamento lo stato non resta «installata» dopo il rientro (non determinabile)', async () => {
  const w = mkWin(); delete w.navigator.getInstalledRelatedApps; const p = initPwa(w); await new Promise(r => setTimeout(r, 5)); w.l.appinstalled.forEach(f => f()); assert.equal(p.state(), 'installata-sessione');
  w.l.pageshow.forEach(f => f()); await new Promise(r => setTimeout(r, 5)); assert.equal(p.state(), 'non-determinabile');
  const w2 = mkWin(); w2.navigator.getInstalledRelatedApps = () => Promise.reject(new Error('x')); const p2 = initPwa(w2); w2.l.appinstalled.forEach(f => f()); w2.dl.visibilitychange.forEach(f => f()); await new Promise(r => setTimeout(r, 5)); assert.equal(p2.state(), 'non-determinabile');
});
test('PWA: il service worker non memorizza un manifest errato e conserva l\'ultimo valido; dati locali intatti', { skip }, async () => {
  const ctx = await browser.newContext({ locale: 'it-IT' }), page = await ctx.newPage(); page.setDefaultTimeout(10000);
  await page.goto(url); await page.waitForSelector('#view h1'); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForSelector('#view h1');
  await page.evaluate(() => localStorage.setItem('prova-dati', '1'));
  const man = () => page.evaluate(async () => { const r = await fetch('manifest.json'); const c = await caches.match('manifest.json'); return { st: r.status, ok: r.ok, c: c ? await c.clone().json().then(j => !!j.start_url, () => 'rotto') : null }; });
  assert.deepEqual(await man(), { st: 200, ok: true, c: true });
  const J = o => JSON.stringify({ ...JSON.parse(readFileSync(ROOT + 'manifest.json', 'utf8')), ...o });
  for (const m of ['404', '500', 'rotto', 'tipo', 'id', J({ start_url: 5 }), J({ icons: 'a.png' }), J({ icons: [{ src: 5, sizes: '1x1' }] }), J({ icons: [] }), J({ name: '' }), J({ display: 'sconosciuto' }), '[]', 'null']) { modo = m; const r = await man(); assert.equal(r.c, true, 'cache manifest dopo ' + m); }
  modo = 'ok'; assert.deepEqual(await man(), { st: 200, ok: true, c: true });
  assert.equal(await page.evaluate(() => localStorage.getItem('prova-dati')), '1'); await ctx.close();
});
test('aggiornamento/rollback: il service worker tocca solo le proprie cache (lts-sp-*), mai IndexedDB né localStorage', () => {
  const sw = readFileSync(ROOT + 'sw.js', 'utf8'); assert.doesNotMatch(sw, /indexedDB|localStorage|sessionStorage/); assert.match(sw, /PFX = 'lts-sp-'/); assert.match(sw, /const V = 'lts-sp-/);
});

const harness = async () => {
  const ctx = await browser.newContext({ locale: 'it-IT' }), page = await ctx.newPage(); page.setDefaultTimeout(10000); modo = 'ok'; swSuf = '';
  await page.goto(url); await page.waitForSelector('#view h1'); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForSelector('#view h1');
  await page.evaluate(() => localStorage.setItem('prova-dati', '1'));
  const chiavi = () => page.evaluate(async () => (await caches.keys()).sort());
  /** Attende l'esito dell'aggiornamento dagli eventi del service worker (nessuna attesa temporizzata). */
  const upd = () => page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); const w = r.installing || r.waiting; if (!w) return 'nessun-cambio'; return new Promise(res => { const f = () => { if (w.state === 'activated' || w.state === 'redundant') res(w.state); }; w.addEventListener('statechange', f); f(); }); });
  const man = () => page.evaluate(async () => { const c = await caches.match('manifest.json'); return c ? !!(await c.clone().json()).start_url : null; });
  const offline = async () => { await ctx.setOffline(true); await page.reload(); await page.waitForSelector('#view h1'); await ctx.setOffline(false); assert.equal(await page.evaluate(() => localStorage.getItem('prova-dati')), '1'); };
  return { ctx, page, chiavi, upd, man, offline };
};
const man0 = JSON.parse(readFileSync(ROOT + 'manifest.json', 'utf8'));
const INVALIDI = ['{"name":"x"}', JSON.stringify({ ...man0, icons: [] }), JSON.stringify({ ...man0, id: '/altra-app' }), 'tipo'];
test('aggiornamento/offline/rollback con manifest HTTP 200 semanticamente invalido: la nuova cache non si installa, l\'ultima valida resta attiva', { skip }, async () => {
  const { ctx, chiavi, upd, man, offline } = await harness(); const v1 = await chiavi(); assert.equal(v1.length, 1);
  for (const [i, m] of INVALIDI.entries()) { modo = m; swSuf = '-nuova' + i; assert.equal(await upd(), 'redundant'); assert.deepEqual(await chiavi(), v1, 'nessuna nuova cache con manifest invalido: ' + m.slice(0, 30)); assert.equal(await man(), true); await offline(); }
  modo = 'ok'; swSuf = '-valida'; assert.equal(await upd(), 'activated'); const v2 = await chiavi(); assert.equal(v2.length, 1); assert.ok(v2[0].includes('-valida@'), 'versione valida: vecchia cache sostituita'); assert.equal(await man(), true);
  modo = '{"name":"x"}'; swSuf = '-rotta'; assert.equal(await upd(), 'redundant'); assert.deepEqual(await chiavi(), v2, 'rollback: resta l\'ultima cache valida'); await offline(); await ctx.close();
});
test('20 cicli completi (aggiornamento valido, manifest invalido, aggiornamenti consecutivi, offline, rollback): sempre una sola cache valida, nessun errore intermittente', { skip, timeout: 300000 }, async () => {
  const { ctx, page, chiavi, upd, man, offline } = await harness(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  for (let c = 0; c < 20; c++) {
    modo = 'ok'; swSuf = '-c' + c + 'a'; assert.equal(await upd(), 'activated', 'ciclo ' + c); let k = await chiavi(); assert.equal(k.length, 1, 'ciclo ' + c + ': ' + k); const ultima = k[0];
    modo = INVALIDI[c % INVALIDI.length]; swSuf = '-c' + c + 'x'; assert.equal(await upd(), 'redundant', 'ciclo ' + c); assert.deepEqual(await chiavi(), [ultima], 'ciclo ' + c + ': ultima valida conservata'); assert.equal(await man(), true);
    modo = 'ok'; swSuf = '-c' + c + 'b'; assert.equal(await upd(), 'activated'); const b = await Promise.all([upd(), upd()]); k = await chiavi(); assert.equal(k.length, 1, 'ciclo ' + c + ' consecutivi: ' + k); assert.equal(await man(), true);
    await offline();
  }
  assert.deepEqual(errs, []); await ctx.close();
});

test('stessa versione del service worker con manifest invalido (byte diversi, V uguale): l\'installazione fallita non tocca la cache attiva', { skip }, async () => {
  const { ctx, chiavi, upd, man, offline } = await harness(); const v1 = await chiavi();
  for (let i = 0; i < 3; i++) { modo = INVALIDI[i]; swNota = '\n// rev ' + i; assert.equal(await upd(), 'redundant'); assert.deepEqual(await chiavi(), v1, 'la cache attiva non è eliminata'); assert.equal(await man(), true); await offline(); }
  swNota = ''; await ctx.close();
});
