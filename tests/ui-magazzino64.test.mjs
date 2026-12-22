import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { iso6346Check } from '../containers.js';
/** V6.4 Magazzino in Chromium con IndexedDB reale: PC, Android e iPhone emulati, doppio clic, due schede, riapertura, offline, backup. Dati sintetici. */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' }, FOTO = process.env.FOTO64;
let browser = null, srv = null, url = '', skip = false;
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')), p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }); await new Promise(r => srv.listen(0, r)); srv.unref(); url = 'http://localhost:' + srv.address().port + '/'; }
}
after(async () => { await browser?.close(); srv?.close(); });
const DEV = { desktop: { viewport: { width: 1366, height: 768 } }, android: pw?.devices['Pixel 7'], iphone: pw?.devices['iPhone 13'], stretto: { ...pw?.devices['Pixel 7'], viewport: { width: 320, height: 640 } } };
const num = i => { const b = 'TSTU' + (200000 + i); return b + iso6346Check(b); }, N = num(1);
const boot = async (ctx, prep = false) => {
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.errs = []; p.dlg = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => { p.dlg.push(d.message()); (p.rifiuta ? d.dismiss() : d.accept()).catch(() => {}); });
  await p.goto(url); await p.waitForFunction(() => window.__lts?.st().ready);
  if (prep) await p.evaluate(async () => {
    const { t, flush, mem } = window.__lts, S = t.S; S.locations.push({ id: 'MAG', nome: 'Magazzino prova', tipo: 'cliente', cliente: 'Magazzino prova' }, { id: 'DEP', nome: 'Deposito prova', tipo: 'deposito', compagnie: ['MSC'], orari: { '*': [[0, 1440]] } }, { id: 'CLI', nome: 'Cliente prova', tipo: 'cliente', cliente: 'Cliente prova' });
    for (const a of S.locations) for (const z of S.locations) if (a.id !== z.id) (S.tt[a.id] ||= {})[z.id] = 40; S.drivers = [0, 1].map(i => ({ id: 'D' + i, nome: 'Autista ' + i, base: 'NA', formati: ['20', '40', '40HC', '45'], compagnie: [] }));
    S.trips = [1, 2].map(i => ({ id: 'V000' + i, data: '2037-01-12', ora: '1' + i + ':00', operazione: 'carico', tipo: 'diretto', cliente: 'Cliente prova', compagnia: 'MSC', formato: '40', booking: 'BK' + i, ritiro: 'DEP', destinazione: 'CLI', riconsegna: 'NA', valore: 35 })); S.seq = 3; S.locations.find(l => l.id === 'NA').orari = { '*': [[0, 1440]] }; for (const i of [1, 2]) await mem().setCatalog('nave', 'cid', { id: 'BK' + i, booking: 'BK' + i, nave: 'NAVE PROVA', apertura: '2037-01-01T00:00', cutoff: '2037-01-31T18:00', stato: 'confermato' }, 'reale'); await mem().setCatalog('config', 'cid', { id: 'magazzino', struttura: 'MAG' }, 'reale'); await flush();
  });
  await p.evaluate(() => window.__ltsGo('inv')); await p.waitForSelector('#mz'); return p;
};
const card = (p, n = N) => p.locator(`[data-mzc="${n}"]`), stato = (p, n = N) => p.evaluate(n => { const c = window.__lts.t.CONT().find(x => x.numero === n), T = window.__lts.t.S.trips.filter(t => t.container === n && t.esec !== 'completato'); return { fase: c?.mag.fase, intento: c?.mag.intento, pren: c?.mag.pren?.id ?? null, viaggi: T.map(t => t.id), pos: c?.posizione }; }, n);
const nuovo = async (p, n, dati = true) => { await p.fill('#mz-n [name=numero]', n); if (dati) { await p.fill('#mz-n [name=compagnia]', 'MSC'); await p.selectOption('#mz-n [name=formato]', '40'); } await p.click('#mz-n .btn'); await card(p, n).waitFor(); };
const autorizza = async (p, n = N) => { const c = card(p, n); await c.locator('.mz-d summary').click(); await c.locator('[name=m_condizioni]').selectOption('idoneo'); await c.locator('[name=m_stRif]').fill('AUT-1'); await c.locator('[name=m_riconsegnaA]').selectOption('DEP'); await c.locator('[name=m_scadenzaRiconsegna]').fill('2037-01-20T18:00'); await c.locator('[data-mzm] .btn', { hasText: 'Salva dati' }).click(); await p.waitForFunction(n => window.__lts.t.CONT().find(c => c.numero === n)?.streetTurn?.riferimento === 'AUT-1', n); };
const fase = (p, k, v, n = N) => p.waitForFunction(([n, k, v]) => { const c = window.__lts.t.CONT().find(x => x.numero === n); return (k === 'pren' ? !!c?.mag.pren : c?.mag[k]) === v; }, [n, k, v]);
const layout = p => p.evaluate(() => { const o = []; if (document.documentElement.scrollWidth > innerWidth + 1) o.push('overflow ' + document.documentElement.scrollWidth); const r = [...document.querySelectorAll('#mz,.mz-c')]; for (const e of r) for (const x of e.querySelectorAll('button,input,select')) { const b = x.getBoundingClientRect(), c = e.getBoundingClientRect(); if (b.width && (b.right > c.right + 1 || b.left < c.left - 1)) o.push('fuori ' + (x.name || x.textContent)); } for (const x of document.querySelectorAll('.mz-i button')) if (x.getBoundingClientRect().height < 44) o.push('bersaglio piccolo'); if (/undefined|NaN|\bnull\b/.test(document.querySelector('#view').innerText)) o.push('valore rotto'); return o; });
const foto = async (p, n) => { if (FOTO) { mkdirSync(FOTO, { recursive: true }); await p.screenshot({ path: join(FOTO, n + '.png'), fullPage: true }); } };

for (const dev of Object.keys(DEV)) test(`Magazzino [${dev}]: scarico → Vuoto → riserva → riconsegna → viaggio → uscita, con riapertura`, { skip, timeout: 60000 }, async () => {
  const ctx = await browser.newContext({ ...DEV[dev], locale: 'it-IT', serviceWorkers: 'block', colorScheme: dev === 'iphone' ? 'dark' : 'light' }); try {
    let p = await boot(ctx, true); await nuovo(p, N, false); assert.deepEqual(await stato(p), { fase: 'scarico', intento: null, pren: null, viaggi: [], pos: undefined }); await card(p).locator('[data-mzv]').check(); await fase(p, 'fase', 'vuoto'); assert.match(await card(p).innerText(), /Vuoto disponibile[\s\S]*compagnia non nota/); assert.equal(await card(p).locator('[data-mzo=riserva]').count(), 0, 'dati ignoti: nessuna assegnazione');
    const M = num(2); await nuovo(p, M); await autorizza(p, M); await card(p, M).locator('[data-mzv]').check(); await fase(p, 'fase', 'vuoto', M); await foto(p, dev + '-proposte'); assert.deepEqual(await layout(p), []); assert.match(await card(p, M).innerText(), /evitabili 40 min/);
    await card(p, M).locator('[data-mzo=riserva]').first().click(); await fase(p, 'pren', true, M); assert.deepEqual((await stato(p, M)).viaggi, ['V0001']); await foto(p, dev + '-riservato'); assert.deepEqual(await layout(p), []);
    p.rifiuta = true; await card(p, M).locator('[data-mzi=riconsegna]').click(); for (let i = 0; i < 100 && !p.dlg.length; i++) await new Promise(r => setTimeout(r, 20)); assert.match(p.dlg.at(-1) ?? '', /V0001.*resta in Viaggi/); assert.deepEqual((await stato(p, M)).viaggi, ['V0001']); p.rifiuta = false;
    await card(p, M).locator('[data-mzi=riconsegna]').click(); await fase(p, 'intento', 'riconsegna', M); assert.deepEqual((await stato(p, M)).viaggi, []);
    const f = card(p, M).locator('[data-mzr]'); await f.locator('[name=data]').fill('2037-01-13'); await f.locator('[name=ora]').fill('10:00'); await foto(p, dev + '-riconsegna'); assert.deepEqual(await layout(p), []); await f.locator('.btn').click(); await fase(p, 'pren', true, M); const s = await stato(p, M); assert.match(s.viaggi.join(), /^R\d{4}$/); assert.equal(await p.evaluate(() => window.__lts.t.S.trips.length), 3);
    await p.evaluate(() => window.__lts.flush()); assert.deepEqual(p.errs, []); await p.close(); p = await boot(ctx); assert.deepEqual(await stato(p, M), s); assert.equal((await stato(p)).fase, 'vuoto');
    await card(p, M).locator('[data-mzo=uscita]').click(); await fase(p, 'fase', 'uscito', M); await p.click('[data-mzf=usciti]'); await card(p, M).waitFor(); assert.match(await card(p, M).innerText(), /Uscito[\s\S]*Riconsegna con R/); await foto(p, dev + '-storico'); assert.deepEqual(await layout(p), []); assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
test('Magazzino: genera, completa ed elimina il viaggio aggiornano il container nella stessa unità; annullo del completamento lo riporta riservato', { skip, timeout: 60000 }, async () => {
  const ctx = await browser.newContext({ ...DEV.desktop, locale: 'it-IT', serviceWorkers: 'block' }); try {
    const p = await boot(ctx, true); await nuovo(p, N); await autorizza(p); await card(p).locator('[data-mzv]').check(); await fase(p, 'fase', 'vuoto'); await card(p).locator('[data-mzo=riserva]').first().click(); await fase(p, 'pren', true);
    await p.evaluate(() => document.querySelector('#genbtn').click()); assert.ok(await p.evaluate(() => window.__lts.t.S.plan.byDriver.some(b => b.trips.some(t => t.id === 'V0001' && t.ritiro === 'MAG'))), 'pianificato dal magazzino');
    const vai = a => p.evaluate(async a => { const { t } = window.__lts; t.vw.mode = 'tutti'; t.vw.open.add('V0001'); window.__ltsGo('viaggi'); document.querySelector(`[data-act="${a}"][data-id="V0001"]`).click(); await t.attendi(); await window.__lts.flush(); }, a);
    await vai('next'); await p.evaluate(() => window.__ltsGo('inv')); await card(p).locator('[data-mzi=riconsegna]').click(); await p.waitForSelector('#mz-err'); assert.match(await p.innerText('#mz-err'), /già iniziato/); assert.equal((await stato(p)).intento, 'riutilizzo');
    await vai('next'); await fase(p, 'fase', 'uscito'); await vai('undo'); await fase(p, 'fase', 'vuoto'); assert.deepEqual((await stato(p)).viaggi, ['V0001']); await vai('del'); await fase(p, 'pren', false); await p.evaluate(() => window.__ltsGo('inv')); assert.match(await card(p).innerText(), /Vuoto disponibile/); assert.equal((await stato(p)).fase, 'vuoto'); assert.deepEqual(p.errs, []);
    await p.evaluate(() => window.__ltsGo('cont')); await p.click(`[data-cs="${N}"]`); assert.equal(await p.locator('[data-mv]').count(), 0); await p.click('[data-mzg]'); await card(p).waitFor(); await p.evaluate(() => window.__ltsGo('recup')); assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
test('Magazzino: doppio clic, due schede vere e guasto di scrittura', { skip, timeout: 60000 }, async () => {
  const ctx = await browser.newContext({ ...DEV.desktop, locale: 'it-IT', serviceWorkers: 'block' }); try {
    const a = await boot(ctx, true); await nuovo(a, N); await autorizza(a); await card(a).locator('[data-mzv]').check(); await fase(a, 'fase', 'vuoto'); await a.evaluate(() => window.__lts.flush()); const b = await boot(ctx); assert.equal((await stato(b)).fase, 'vuoto');
    const clic = (p, i) => p.evaluate(i => { const x = document.querySelectorAll('[data-mzo=riserva]')[i]; x.click(); x.click(); }, i); await Promise.all([clic(a, 0), clic(b, 1)]);
    await a.waitForFunction(() => window.__lts.t.CONT()[0].mag.pren || document.querySelector('#mz-err')); await b.waitForFunction(() => window.__lts.t.CONT()[0].mag.pren || document.querySelector('#mz-err')); for (const p of [a, b]) await p.evaluate(async () => { await window.__lts.aggiorna(); await window.__lts.flush(); await window.__lts.t.sync(); });
    const c = await boot(ctx), s = await stato(c); assert.equal(s.viaggi.length, 1); assert.equal(s.pren, s.viaggi[0]); assert.deepEqual(await stato(a), s); assert.deepEqual(await stato(b), s); assert.equal(await c.evaluate(() => window.__lts.t.CONT()[0].storico.filter(e => /riservato per/.test(e.ev)).length), 1);
    await c.evaluate(() => { const o = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { if (String(k).endsWith(':obs')) { this.transaction.abort(); throw new DOMException('interrotta', 'AbortError'); } return o.call(this, v, k); }; }); await card(c).locator('[data-mzi=riconsegna]').click(); await c.waitForSelector('#blocco'); await c.close(); const d = await boot(ctx); assert.deepEqual(await stato(d), s, 'tutto o niente');
  } finally { await ctx.close(); }
});
test('Magazzino: offline con service worker, riapertura, esportazione e importazione su un altro dispositivo', { skip, timeout: 60000 }, async () => {
  const ctx = await browser.newContext({ ...DEV.android, locale: 'it-IT' }), altro = await browser.newContext({ ...DEV.iphone, locale: 'it-IT', serviceWorkers: 'block' }); try {
    const p = await boot(ctx, true); await nuovo(p, N); await autorizza(p); await p.evaluate(async () => { await window.__lts.flush(); await navigator.serviceWorker.ready; }); await ctx.setOffline(true);
    await card(p).locator('[data-mzv]').check(); await fase(p, 'fase', 'vuoto'); await card(p).locator('[data-mzo=riserva]').first().click(); await fase(p, 'pren', true); await p.evaluate(() => window.__lts.flush()); await p.close(); let q = await boot(ctx); const s = await stato(q); assert.equal(await q.evaluate(() => navigator.onLine), false); assert.deepEqual([s.fase, s.viaggi], ['vuoto', ['V0001']]); assert.deepEqual(q.errs, []); await q.close(); await ctx.setOffline(false); q = await boot(ctx); assert.deepEqual(await stato(q), s);
    const scarica = async (v, b) => { await q.evaluate(v => window.__ltsGo(v), v); const [d] = await Promise.all([q.waitForEvent('download', { timeout: 9000 }), q.click(b, { timeout: 4000 })]); return d.path(); }, lavoro = await scarica('bk', '#wk-exp'), mem = await scarica('bk', '#mx');
    const r = await boot(altro); await r.evaluate(() => window.__ltsGo('bk')); await r.setInputFiles('#mi', mem); await r.click('#mgo'); await r.waitForFunction(() => window.__lts.t.CONT().length === 1); for (let i = 0; i < 2; i++) { await r.evaluate(() => window.__ltsGo('bk')); await r.setInputFiles('#wk-file', lavoro); await r.click('#wk-imp'); await r.waitForFunction(() => /Dati importati/.test(document.querySelector('#view').innerText)); await r.evaluate(() => window.__lts.flush()); }
    assert.deepEqual(await stato(r), s); assert.equal(await r.evaluate(() => window.__lts.t.S.trips.length), 2); assert.deepEqual([...p.errs, ...q.errs, ...r.errs], []);
  } finally { await ctx.close(); await altro.close(); }
});
test('Magazzino V6.4.1: ordine con cut-off irraggiungibile mai proposto; cut-off ignoto prenotabile solo confermando l’avviso', { skip, timeout: 60000 }, async () => {
  const ctx = await browser.newContext({ ...DEV.android, locale: 'it-IT', serviceWorkers: 'block' }); try {
    const p = await boot(ctx, true); await p.evaluate(async () => { const m = window.__lts.mem(); await m.setCatalog('nave', 'cid', { id: 'BK1', booking: 'BK1', nave: 'NAVE PROVA', apertura: '2037-01-01T00:00', cutoff: '2037-01-12T11:10' }, 'reale'); await m.setCatalog('nave', 'cid', { id: 'BK2', booking: 'BK2', nave: 'NAVE PROVA' }, 'reale'); });
    await nuovo(p, N); await autorizza(p); await card(p).locator('[data-mzv]').check(); await fase(p, 'fase', 'vuoto'); await card(p).locator('.mz-p summary').click(); assert.match(await card(p).innerText(), /V0002[\s\S]*cut-off della nave non noto[\s\S]*V0001: riconsegna oltre il cut-off \(11:10\)/); assert.equal(await card(p).locator('[data-mzo=riserva]').count(), 1);
    p.rifiuta = true; await card(p).locator('[data-mzo=riserva]').click(); for (let i = 0; i < 100 && !p.dlg.length; i++) await new Promise(r => setTimeout(r, 20)); assert.match(p.dlg.at(-1) ?? '', /cut-off della nave non noto/); assert.equal((await stato(p)).pren, null); p.rifiuta = false; await card(p).locator('[data-mzo=riserva]').click(); await fase(p, 'pren', true); assert.deepEqual((await stato(p)).viaggi, ['V0002']); assert.deepEqual(await layout(p), []); assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
