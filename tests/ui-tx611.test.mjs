import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** V6.1.1 in Chromium: percorsi reali dell'interfaccia con guasti in IndexedDB. */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let browser = null, srv = null, url = '', skip = false;
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] ?? 'text/plain' }); r.end(readFileSync(p)); }); await new Promise(res => srv.listen(0, '127.0.0.1', res)); url = `http://127.0.0.1:${srv.address().port}/`; }
}
after(async () => { await browser?.close(); srv?.close(); });
const U = n => '00000000-0000-4000-9000-' + String(n).padStart(12, '0');
const boot = async (ctx, u = url) => { const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.goto(u); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready || window.__lts?.st().err); return p; };
const st = p => p.evaluate(() => window.__lts.st());
const dbs = p => p.evaluate(async () => (await indexedDB.databases()).map(d => d.name).sort());
const kv = (p, db, op, k, v) => p.evaluate(({ db, op, k, v }) => new Promise((res, rej) => { const r = indexedDB.open(db, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const t = r.result.transaction('kv', op === 'get' ? 'readonly' : 'readwrite'), s = t.objectStore('kv'), q = op === 'get' ? s.get(k) : s.put(v, k); t.oncomplete = () => { r.result.close(); res(op === 'get' ? q.result : true); }; t.onerror = () => rej(t.error); }; r.onerror = () => rej(r.error); }), { db, op, k, v });
const T = (nome, f) => test(nome, { skip, timeout: 90000 }, f);
const ctxNuovo = () => browser.newContext({ viewport: { width: 1366, height: 820 }, locale: 'it-IT', serviceWorkers: 'block' });
/** Guasto nel N-esimo `put` della prima transazione sul core: `abort` (transazione annullata) oppure `throw` (eccezione sincrona senza abort, come un DataCloneError). */
/** Guasto nel N-esimo `put` della prima transazione sul core: `abort` (transazione annullata) oppure `throw` (eccezione sincrona senza abort, come un DataCloneError). */
const arma = (p, n, modo) => p.evaluate(({ n, modo }) => { const o = window.__po ??= IDBObjectStore.prototype.put; let c = 0; window.__guasti = 0; IDBObjectStore.prototype.put = function (v, k) { if (this.transaction.db.name === 'lts-sp-core' && ++c === n) { window.__guasti++; if (modo === 'abort') { this.transaction.abort(); throw new DOMException('interrotta', 'AbortError'); } throw new DOMException('non clonabile', 'DataCloneError'); } return o.call(this, v, k); }; }, { n, modo });
const disarma = p => p.evaluate(() => { if (window.__po) IDBObjectStore.prototype.put = window.__po; return window.__guasti; });
const core = (p, k) => kv(p, 'lts-sp-core', 'get', k);
const guastoMem = (p, attivo) => p.evaluate(a => { const o = window.__po ??= IDBObjectStore.prototype.put; window.__g = 0; IDBObjectStore.prototype.put = a ? function (v, k) { if (this.transaction.db.name === 'lts-sp-core' && String(k).startsWith('m:')) { window.__g++; this.transaction.abort(); throw new DOMException('interrotta', 'AbortError'); } return o.call(this, v, k); } : o; return 0; }, attivo);
const semina = p => p.evaluate(() => { const { S, vw } = window.__lts.t; const L = S.locations, porto = L.find(l => l.tipo === 'porto').id; L.push({ id: 'CX', nome: 'Cliente Prova', tipo: 'cliente', cliente: 'CLIENTE PROVA' }); (S.tt[porto] ??= {}).CX = 40; (S.tt.CX ??= {})[porto] = 40;
  S.drivers.push({ id: 'DX', nome: 'Verdi Paolo', base: porto, formati: ['20', '40', '40HC', '45'], compagnie: [] }); S.assist53 = true;
  for (let i = 1; i <= 2; i++) S.trips.push({ id: 'T' + i, cliente: 'CLIENTE PROVA', data: '2027-01-1' + (1 + i), ora: '08:00', tipo: 'diretto', priorita: 'normale', operazione: 'carico', ritiro: porto, destinazione: 'CX', riconsegna: porto, compagnia: 'MSC', formato: '40', container: 'MSCU123456' + i, valore: 100 });
  window.__lts.t.invalidatePlan(); vw.date = null; });
const passo = async (p, id, min) => { await p.evaluate(({ id, min }) => { window.__off += min * 60000; window.__lts.t.vw.open.add(id); window.__ltsGo('viaggi'); }, { id, min }); await p.waitForTimeout(150); await p.evaluate(id => document.querySelector(`[data-act=next][data-id=${id}]`).click(), id); await p.waitForTimeout(600); };
const bootT = async ctx => { const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.addInitScript(() => { window.__off = 0; const o = Date.now.bind(Date); Date.now = () => o() + window.__off; }); await p.goto(url); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready); return p; };
const trip = (p, id) => p.evaluate(id => { const t = window.__lts.t.S.trips.find(x => x.id === id); return t && { esec: t.esec, dur: !!t.dur53, fine: !!t.tsFine }; }, id);

T('clic su Completa con scrittura della memoria che fallisce: il completamento è annullato (stato in memoria e archivio), applicazione bloccata, e dopo la ricarica il ritentativo riesce con apprendimento', async () => {
  const ctx = await ctxNuovo(); let p = await bootT(ctx); await semina(p);
  await passo(p, 'T1', 0); assert.equal((await trip(p, 'T1')).esec, 'in_viaggio'); await p.evaluate(() => window.__lts.flush());
  await guastoMem(p, true); await passo(p, 'T1', 90);
  const g = await p.evaluate(() => window.__g), t = await trip(p, 'T1'), raw = await core(p, 'w:state'), ob = (await core(p, 'm:reale:obs')) ?? [];
  assert.ok(g >= 1, 'guasto iniettato nella memoria'); assert.equal(t.esec, 'in_viaggio', 'viaggio NON completato in memoria'); assert.ok(!t.dur && !t.fine, 'nessun residuo del completamento');
  assert.notEqual(raw.trips.find(x => x.id === 'T1').esec, 'completato', 'né nell\'archivio'); assert.ok(!ob.some(o => o.tipo === 'tempi' || o.tipo === 'durata'), 'nessuna osservazione scritta');
  assert.match(await p.textContent('#blocco'), /Salvataggio locale non riuscito/, 'V6.1.5: guasto in scrittura → applicazione bloccata');
  const errs = p.errs; await p.close(); p = await bootT(ctx); p.errs.push(...errs); await p.evaluate(() => { window.__lts.t.vw.date = null; }); await passo(p, 'T1', 90);
  const t2 = await trip(p, 'T1'); assert.equal(t2.esec, 'completato'); await p.evaluate(() => window.__lts.flush());
  const raw2 = await core(p, 'w:state'), ob2 = (await core(p, 'm:reale:obs')) ?? []; assert.equal(raw2.trips.find(x => x.id === 'T1').esec, 'completato'); assert.ok(ob2.length > 0, 'apprendimento scritto insieme al completamento');
  assert.deepEqual(p.errs, []); await ctx.close();
});

T('integrazione dei vecchi archivi: guasto mentre si committano viaggi e marcatore, poi riavvio: i viaggi acquisiti non vanno persi e il marcatore compare solo con i dati, una sola volta', async () => {
  const ctx = await ctxNuovo(), p0 = await bootT(ctx); await p0.evaluate(() => window.__lts.flush()); await p0.close();
  const w0 = await ctx.newPage(); await w0.goto(url); await w0.waitForFunction(() => window.__lts?.st().ready);
  const D = await w0.evaluate(async () => { const { S } = window.__lts.t, { snapshot } = await import('./lavoro.js'); S.trips.push({ id: 'OLD1', uid: 'u-old-1', cliente: 'VECCHIA', data: '2027-02-01', formato: '40' }); const d = { ...snapshot(S), rev: 999, writer: 'vecchia', id: 'iv' }; S.trips.pop(); return d; }); await w0.close();
  const doc = () => D;
  const lavoro = (p, n) => p.evaluate(d => new Promise((res, rej) => { const r = indexedDB.open('lts-sp-work', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(d, 'state'); t.oncomplete = () => res(true); t.onerror = () => rej(t.error); }; r.onerror = () => rej(r.error); }), doc(n));
  const w = await ctx.newPage(); await w.goto(url); await lavoro(w, 1); await w.close();
  const f = await ctx.newPage(); f.errs = []; f.on('pageerror', e => f.errs.push(e.message));
  await f.addInitScript(() => { const o = IDBObjectStore.prototype.put; window.__g = 0; IDBObjectStore.prototype.put = function (v, k) { if (this.transaction.db.name === 'lts-sp-core' && k === 'w:state') { window.__g++; this.transaction.abort(); throw new DOMException('interrotta', 'AbortError'); } return o.call(this, v, k); }; });
  await f.goto(url).catch(() => {}); await f.waitForTimeout(2500); const g = await f.evaluate(() => window.__g).catch(() => -1); await f.close();
  const x = await bootT(ctx); await x.evaluate(() => window.__lts.flush());
  const stato = await core(x, 'w:state'), m = await core(x, 'x:mig');
  assert.ok(stato.trips.some(t => t.id === 'OLD1'), 'viaggio vecchio integrato (guasti iniettati: ' + g + ')'); assert.ok(m?.fonti?.stato, 'marcatore presente insieme ai dati');
  const n1 = stato.trips.filter(t => t.id === 'OLD1').length; assert.equal(n1, 1); await x.close();
  const y = await bootT(ctx); await y.evaluate(() => window.__lts.flush()); const s2 = await core(y, 'w:state'); assert.equal(s2.trips.filter(t => t.id === 'OLD1').length, 1, 'integrato una sola volta'); assert.deepEqual(y.errs, []); await ctx.close();
});
