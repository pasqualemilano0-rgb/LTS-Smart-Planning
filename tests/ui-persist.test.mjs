import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { tmpdir } from 'node:os';
/** Persistenza dei dati di lavoro dopo ricarica, chiusura, aggiornamento PWA, offline (Chromium in emulazione: PC, Android, iPhone). */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let browser = null, srv = null, url = '', skip = false; const tmp = [];
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] ?? 'text/plain' }); r.end(readFileSync(p)); }); await new Promise(r => srv.listen(0, '127.0.0.1', r)); url = `http://127.0.0.1:${srv.address().port}/`; }
}
after(async () => { await browser?.close(); srv?.close(); for (const d of tmp) rmSync(d, { recursive: true, force: true }); });
const DEV = { desktop: { viewport: { width: 1366, height: 820 } }, android: pw?.devices['Pixel 7'], iphone: pw?.devices['iPhone 13'] };
const st = p => p.evaluate(() => window.__lts.st());
const boot = async (ctx, sw = false) => { const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.goto(url); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready || window.__lts?.st().err); return p; };
const click = (p, s) => p.evaluate(s => document.querySelector(s).click(), s);
const go = async (p, t) => { await p.evaluate(t => [...document.querySelectorAll('#subtabs [data-t],#tabs [data-t],#more [data-t]')].find(x => x.dataset.t === t).click(), t); await p.waitForTimeout(150); };
async function inserisci(p) {
  await click(p, '#newbtn'); await p.waitForSelector('#tf'); await p.click('.dir.ex'); await p.click('[data-mode=diretto]'); await p.click('#vnext');
  await p.click('#ns-open'); await p.fill('#ns-c', 'Cliente Prova'); await p.fill('#ns-t', 'Nola'); await p.fill('#ns-a', 'Via Roma 1'); await p.click('#ns-save'); await p.waitForTimeout(200); await p.click('#vnext');
  await p.fill('#tf [name=dataIt]', '5/1/2027'); await p.fill('#tf [name=ora]', '14:30'); await p.dispatchEvent('#tf [name=ora]', 'change'); await p.click('#vnext');
  await p.fill('#tf [name=compagnia]', 'MSC'); await p.selectOption('#tf [name=formato]', '40'); await p.fill('#tf [name=booking]', 'BK123'); await p.fill('#tf [name=sigillo]', 'SL123456'); await p.click('#vnext');
  for (const n of ['ritiro', 'riconsegna']) { const v = await p.$$eval(`#tf [name=${n}] option`, os => os.filter(o => o.value).map(o => o.value)); await p.selectOption(`#tf [name=${n}]`, v[0]); }
  await p.click('#vnext'); await p.click('#add'); await p.waitForTimeout(300);
  await go(p, 'imp'); await p.fill('#df [name=nome]', 'Verdi Paolo'); await p.fill('#df [name=formati]', '20,40'); await click(p, '#d-add'); await p.waitForTimeout(200);
  assert.deepEqual(await st(p), { trips: 1, drivers: (await st(p)).drivers, ready: true, err: '' }); assert.ok((await st(p)).drivers >= 1);
  await p.evaluate(() => window.__lts.flush());
}
async function verifica(p) {
  const s = await st(p); assert.equal(s.trips, 1, 'viaggio dopo ricarica'); assert.equal(s.ready, true);
  await go(p, 'viaggi'); await p.waitForTimeout(150); const t = await p.locator('main').innerText(); const m = /Mostra tutti|Tutti/.test(t); if (m) await p.evaluate(() => [...document.querySelectorAll('button,a,label')].find(x => /^(Mostra tutti|Tutti)$/i.test(x.textContent.trim()))?.click()); await p.waitForTimeout(200);
  assert.match(await p.locator('main').innerText(), /Cliente Prova/);
  await go(p, 'imp'); assert.match(await p.locator('main').innerHTML(), /Verdi Paolo/);
  assert.deepEqual(p.errs, []);
}
for (const dev of ['desktop', 'android', 'iphone']) {
  test(`UI persistenza [${dev}]: ricarica, riavvio con contesto persistente, aggiornamento PWA, offline`, { skip }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lts-sp-')); tmp.push(dir);
    const opz = { ...DEV[dev], locale: 'it-IT', serviceWorkers: 'allow' };
    let ctx = await pw.chromium.launchPersistentContext(dir, { ...opz, timeout: 15000 });
    let p = await boot(ctx); await inserisci(p);
    await p.reload(); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready); await verifica(p);
    await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready);
    await ctx.setOffline(true); await p.reload(); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready); await verifica(p); await ctx.setOffline(false);
    await p.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });
    await p.reload(); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready); await verifica(p);
    await ctx.close();
    ctx = await pw.chromium.launchPersistentContext(dir, { ...opz, timeout: 15000 }); p = await boot(ctx); await verifica(p);
    await ctx.close();
  });
}
test('UI persistenza: se la lettura fallisce non sovrascrive; recupero salvataggio precedente', { skip }, async () => {
  const ctx = await browser.newContext({ ...DEV.desktop, locale: 'it-IT', serviceWorkers: 'block' }); let p = await boot(ctx); await inserisci(p);
  await p.evaluate(async () => { const d = await new Promise(r => { const q = indexedDB.open('lts-sp-work', 1); q.onsuccess = () => r(q.result); }); const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put({ v: 1, salvato: '', cfg: {}, locations: [], tt: {}, drivers: [], trips: [], sospesi: [], seq: 1, locks: {} }, 'state'); await new Promise(r => t.oncomplete = r); d.close(); });
  await p.reload(); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready);
  assert.equal((await st(p)).trips, 0);
  await go(p, 'bk'); await click(p, '#wk-ne'); await p.waitForTimeout(400); assert.equal((await st(p)).trips, 1);
  await p.evaluate(() => window.__lts.flush()); await p.reload(); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready); assert.equal((await st(p)).trips, 1);
  await ctx.close();
});
test('UI persistenza: due schede, la scheda obsoleta non sovrascrive il lavoro dell\'altra', { skip }, async () => {
  const ctx = await browser.newContext({ ...DEV.desktop, locale: 'it-IT', serviceWorkers: 'block' }); const a = await boot(ctx), b = await boot(ctx);
  await a.bringToFront(); await inserisci(a);
  await b.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); });
  await go(b, 'imp'); await b.fill('#df [name=nome]', 'Neri Anna'); await b.fill('#df [name=formati]', '40'); await click(b, '#d-add'); await b.waitForTimeout(300);
  await b.evaluate(() => window.__lts.flush()); await b.waitForTimeout(200);
  const c = await boot(ctx); const s = await st(c); assert.equal(s.trips, 1, 'il viaggio della scheda A non va perso'); assert.ok(s.drivers >= 2);
  await go(c, 'imp'); const h = await c.locator('main').innerHTML(); assert.match(h, /Verdi Paolo/); assert.match(h, /Neri Anna/);
  assert.deepEqual([a.errs, b.errs, c.errs], [[], [], []]); await ctx.close();
});
const ids = p => p.evaluate(() => window.__lts.ids());
const pronta = async p => { await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready); };
const vista = async p => { await go(p, 'viaggi'); await p.evaluate(() => { const b = [...document.querySelectorAll('button,a,label')].find(x => /^(Mostra tutti|Tutti)$/i.test(x.textContent.trim())); b?.click(); }); await p.waitForTimeout(150); };
for (const dev of ['desktop', 'android', 'iphone']) {
  test(`UI duplicazione [${dev}]: nuovo UUID (singola e multipla), originale intatto, salvataggio, ricarica, concorrenza, cancellazione`, { skip }, async () => {
    const ctx = await browser.newContext({ ...DEV[dev], locale: 'it-IT', serviceWorkers: 'block' }); const a = await boot(ctx); await inserisci(a); await vista(a);
    const [[id0, uid0]] = await ids(a);
    await a.evaluate(() => document.querySelector('[data-tg]').click()); await a.waitForSelector('[data-act=dup]'); await click(a, '[data-act=dup]'); await a.waitForTimeout(200);
    let l = await ids(a); assert.equal(l.length, 2); assert.equal(new Set(l.map(x => x[1])).size, 2, 'UUID distinti dopo duplicazione singola'); assert.equal(l[0][1], uid0, 'UUID originale preservato'); assert.equal(l[0][0], id0); assert.notEqual(l[1][0], id0);
    for (let i = 0; i < 2; i++) { await a.evaluate(i => document.querySelectorAll('[data-sel]')[i].click(), i); await a.waitForTimeout(100); } await a.waitForSelector('[data-b=dup]'); await click(a, '[data-b=dup]'); await a.waitForTimeout(200);
    l = await ids(a); assert.equal(l.length, 4); assert.equal(new Set(l.map(x => x[1])).size, 4, 'UUID distinti dopo duplicazione multipla'); assert.equal(new Set(l.map(x => x[0])).size, 4, 'numerazione indipendente'); assert.equal(l[0][1], uid0);
    await a.evaluate(() => window.__lts.flush()); await a.reload(); await pronta(a);
    assert.deepEqual(await ids(a), l, 'salvataggio e ricarica: stessi UUID e numeri');
    const b = await boot(ctx); assert.deepEqual(await ids(b), l);
    await vista(b); await vista(a);
    for (const p of [a, b]) { await p.evaluate(() => document.querySelector('[data-tg]').click()); await p.waitForSelector('[data-act=dup]'); await click(p, '[data-act=dup]'); await p.waitForTimeout(150); await p.evaluate(() => window.__lts.flush()); await p.waitForTimeout(250); }
    await b.reload(); await pronta(b); await a.reload(); await pronta(a);
    const fa = await ids(a), fb = await ids(b); assert.deepEqual(fa, fb); assert.ok(fa.length >= 5 && fa.length <= 6, 'nessuna perdita in concorrenza'); assert.equal(new Set(fa.map(x => x[1])).size, fa.length); assert.equal(new Set(fa.map(x => x[0])).size, fa.length);
    const ultimo = fa.at(-1)[0]; a.on('dialog', d => d.accept()); await vista(a); await a.evaluate(i => document.querySelector(`[data-id="${i}"] [data-tg]`).click(), ultimo); await a.waitForSelector(`[data-act=del][data-id="${ultimo}"]`); await click(a, `[data-act=del][data-id="${ultimo}"]`); await a.waitForTimeout(200);
    await a.evaluate(() => window.__lts.flush()); await b.reload(); await pronta(b); const fin = await ids(b);
    assert.ok(!fin.some(x => x[0] === ultimo), 'cancellato non riappare'); assert.equal(fin.length, fa.length - 1); assert.ok(fin.some(x => x[1] === uid0));
    assert.deepEqual([a.errs, b.errs], [[], []]); await ctx.close();
  });
}
test('UI archivio precedente con uid duplicati: all\'avvio nessun viaggio perso, uid distinti, riavvio idempotente', { skip }, async () => {
  const ctx = await browser.newContext({ ...DEV.desktop, locale: 'it-IT', serviceWorkers: 'block' }); const p = await boot(ctx);
  const dup = '11111111-1111-4111-8111-111111111111', tr = (id, uid, c) => ({ id, uid, cliente: c, data: '2027-01-10', ora: '08:00', tipo: 'diretto', priorita: 'normale', ritiro: 'NA', destinazione: 'NA', riconsegna: 'NA', valore: null });
  await p.evaluate(async ({ a }) => { const d = await new Promise(r => { const q = indexedDB.open('lts-sp-work', 1); q.onsuccess = () => r(q.result); }); const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put({ v: 2, salvato: '', tomb: {}, cfg: {}, locations: [], tt: {}, drivers: [], trips: a, sospesi: [], seq: 5, locks: {}, rev: 50, writer: 'vecchio', id: 'x' }, 'state'); await new Promise(r => t.oncomplete = r); d.close(); }, { a: [tr('V1', dup, 'ACME'), tr('V2', dup, 'BETA'), tr('V3', dup, 'GAMMA'), tr('V4', '22222222-2222-4222-8222-222222222222', 'DELTA')] });
  const prima = []; for (let i = 0; i < 2; i++) { await p.reload(); await pronta(p); await p.evaluate(() => window.__lts.flush()); const l = await ids(p); assert.equal(l.length, 4, 'nessun viaggio perso'); assert.equal(new Set(l.map(x => x[1])).size, 4); prima.push(JSON.stringify(l)); }
  assert.equal(prima[0], prima[1], 'riavvii successivi: stessi uid'); assert.deepEqual(p.errs, []); await ctx.close();
});
