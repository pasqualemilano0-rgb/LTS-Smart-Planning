import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** Aggiornamenti e rollback tra TUTTE le versioni del service worker interessate (pwa2, pwa3, pwa4 senza marcatore .commit, corrente), con manifest HTTP 200 valido e con identità/struttura non valide. Invarianti verificate ogni volta: la cache valida più recente resta, dati locali intatti, avvio offline, un solo insieme di cache dopo un aggiornamento riuscito, identità canonica del manifest. */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const corrente = readFileSync(ROOT + 'sw.js', 'utf8'), FILES = corrente.match(/const FILES = \[[^\]]*\];/)[0];
const fix = v => readFileSync(ROOT + `tests/fixtures/sw-${v}.js`, 'utf8').replace(/const FILES = \[[^\]]*\];/, FILES);
const SRC = { pwa2: fix('pwa2'), pwa3: fix('pwa3'), pwa4: fix('pwa4'), corrente };
const man0 = JSON.parse(readFileSync(ROOT + 'manifest.json', 'utf8'));
const INVALIDI = { 'id diverso': JSON.stringify({ ...man0, id: '/altra-app' }), 'id assente': JSON.stringify({ ...man0, id: undefined }), 'start_url diverso': JSON.stringify({ ...man0, start_url: '/x' }), 'scope diverso': JSON.stringify({ ...man0, scope: '/x/' }), 'icone vuote': JSON.stringify({ ...man0, icons: [] }), 'oggetto minimo': '{"name":"x"}', 'content-type errato': 'tipo' };
let browser = null, srv = null, url = '', skip = false, sw = SRC.corrente, modo = 'ok', rev = 0;
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000, ...(process.env.LTS_QA_CHROMIUM_PATH ? { executablePath: process.env.LTS_QA_CHROMIUM_PATH, args: ['--no-sandbox'] } : {}) }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const u = q.url.split('?')[0];
    if (u.endsWith('/sw.js')) { r.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); return r.end(sw + `\n// rev ${rev}`); }
    if (u.endsWith('/manifest.json') && modo !== 'ok') { if (modo === 'tipo') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(readFileSync(ROOT + 'manifest.json')); } r.writeHead(200, { 'content-type': 'application/manifest+json' }); return r.end(modo); }
    const f = join(ROOT, normalize(u).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }).listen(0); url = `http://127.0.0.1:${srv.address().port}/`; }
}
after(async () => { await browser?.close(); srv?.close(); });
const cambia = (s, m = 'ok') => { sw = SRC[s]; modo = m; rev++; };
async function aperto(da, mod0 = 'ok') {
  cambia(da, mod0); const ctx = await browser.newContext({ locale: 'it-IT' }), page = await ctx.newPage(); page.setDefaultTimeout(10000); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto(url); await page.waitForSelector('#view h1'); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForSelector('#view h1'); await page.evaluate(() => localStorage.setItem('prova-dati', '1'));
  const chiavi = () => page.evaluate(async () => (await caches.keys()).sort());
  const upd = () => page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); const w = r.installing || r.waiting; if (!w) return 'nessun-cambio'; return new Promise(res => { const f = () => { if (w.state === 'activated' || w.state === 'redundant') res(w.state); }; w.addEventListener('statechange', f); f(); }); });
  const identita = () => page.evaluate(async () => { for (const k of await caches.keys()) { const r = await (await caches.open(k)).match('manifest.json'); if (r) { const m = await r.clone().json().catch(() => null); if (m?.id === './' && m.start_url === './' && m.scope === './' && Array.isArray(m.icons) && m.icons.length) return true; } } return false; });
  const offline = async () => { await ctx.setOffline(true); await page.reload(); await page.waitForSelector('#view h1'); await ctx.setOffline(false); assert.equal(await page.evaluate(() => localStorage.getItem('prova-dati')), '1', 'dati locali intatti'); };
  return { ctx, page, chiavi, upd, identita, offline, errs };
}
const DA = ['pwa2', 'pwa3', 'pwa4', 'corrente'];
for (const da of DA) {
  test(`aggiornamento da ${da} → corrente con manifest valido: una sola cache valida, identità canonica, offline`, { skip, timeout: 120000 }, async () => {
    const h = await aperto(da); assert.ok(await h.identita(), 'identità valida prima'); cambia('corrente');
    assert.equal(await h.upd(), 'activated'); const k = await h.chiavi(); assert.equal(k.length, 1, String(k)); assert.ok(k[0].includes('-pwa6@') || k[0].includes('@'), 'cache nuova'); assert.ok(await h.identita()); await h.offline(); assert.deepEqual(h.errs, []); await h.ctx.close();
  });
  test(`aggiornamento da ${da} → corrente con manifest HTTP 200 non valido (7 varianti): installazione rifiutata, cache e identità precedenti intatte, offline`, { skip, timeout: 240000 }, async () => {
    const h = await aperto(da); const prima = await h.chiavi();
    for (const [nome, m] of Object.entries(INVALIDI)) { cambia('corrente', m); assert.equal(await h.upd(), 'redundant', nome); assert.deepEqual(await h.chiavi(), prima, nome + ': cache invariate'); assert.ok(await h.identita(), nome + ': identità ancora valida'); }
    await h.offline(); assert.deepEqual(h.errs, []); await h.ctx.close();
  });
  test(`rollback corrente → ${da}: l'app resta avviabile offline con dati e identità validi`, { skip, timeout: 120000 }, async () => {
    const h = await aperto('corrente'); cambia('corrente'); await h.upd(); cambia(da);
    const e = await h.upd(); assert.ok(['activated', 'redundant', 'nessun-cambio'].includes(e)); assert.ok((await h.chiavi()).length >= 1); assert.ok(await h.identita(), 'identità valida dopo il rollback'); await h.offline(); await h.ctx.close();
  });
}
test('cache precedente SENZA marcatore .commit e manifest con identità diversa: non conta come valida; il nuovo aggiornamento valido la sostituisce, uno invalido non la tocca né la serve come manifest', { skip, timeout: 120000 }, async () => {
  const h = await aperto('pwa3', INVALIDI['id diverso']); assert.equal(await h.identita(), false, 'la cache legacy ha identità non valida');
  const m = await h.page.evaluate(async () => (await (await fetch('manifest.json')).json()).id); assert.ok(m !== undefined);
  cambia('corrente', INVALIDI['icone vuote']); assert.equal(await h.upd(), 'redundant'); assert.equal(await h.identita(), false);
  cambia('corrente'); assert.equal(await h.upd(), 'activated'); const k = await h.chiavi(); assert.equal(k.length, 1); assert.ok(await h.identita()); await h.offline(); await h.ctx.close();
});
test('identità canonica: il manifest distribuito coincide con quella fissata nel service worker; nessun legame con la versione della cache', () => {
  const sw = readFileSync(ROOT + 'sw.js', 'utf8'), m = sw.match(/const IDENT = \{ id: '([^']*)', start_url: '([^']*)', scope: '([^']*)' \}/); assert.ok(m);
  assert.deepEqual([man0.id, man0.start_url, man0.scope], [m[1], m[2], m[3]]); assert.doesNotMatch(sw, /prec\b/);
});
test('sequenze generate di aggiornamenti/rollback tra versioni con manifest validi e non validi (12 sequenze × 8 passi): identità canonica sempre valida con il codice corrente (le versioni precedenti non danno garanzie con manifest non valido), dati intatti, dopo un successo una sola cache, mai senza cache', { skip, timeout: 540000 }, async () => {
  let s = 12345; const r = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296, pick = a => a[Math.floor(r() * a.length)];
  for (let q = 0; q < 12; q++) {
    const h = await aperto(pick(DA)); const inv = Object.values(INVALIDI);
    for (let passo = 0; passo < 8; passo++) {
      const v = pick(DA), m = r() < 0.5 ? 'ok' : pick(inv); cambia(v, m); const prima = await h.chiavi(), validaPrima = await h.identita(), e = await h.upd(), dopo = await h.chiavi();
      if (v === 'corrente') { assert.ok(dopo.length >= 1, `seq ${q}/${passo}: nessuna cache (${v}, ${m.slice(0, 20)})`); if (validaPrima || e === 'activated') assert.ok(await h.identita(), `seq ${q}/${passo}: identità non valida (${v}, ${m.slice(0, 20)}) e=${e} prima=${prima} dopo=${dopo}`); }
      if (v === 'corrente' && m !== 'ok') { assert.equal(e, 'redundant'); assert.deepEqual(dopo, prima, 'cache invariate dopo manifest non valido'); }
      if (v === 'corrente' && m === 'ok' && e === 'activated') assert.equal(dopo.length, 1);
      if (passo % 3 === 2) await h.offline();
    }
    cambia('corrente'); await h.upd(); await h.offline(); assert.deepEqual(h.errs, []); await h.ctx.close();
  }
});
