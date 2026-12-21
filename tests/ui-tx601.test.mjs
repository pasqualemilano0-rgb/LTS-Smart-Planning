import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** V6.0.1 in Chromium con IndexedDB reale: iniezione di guasti dentro le transazioni, interruzioni, concorrenza con 2, 5 e 10 schede, migrazione con lettura fallita, ripristino del piano approvato. */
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
const arma = (p, n, modo) => p.evaluate(({ n, modo }) => { const o = window.__po ??= IDBObjectStore.prototype.put; let c = 0; window.__guasti = 0; IDBObjectStore.prototype.put = function (v, k) { if (this.transaction.db.name === 'lts-sp-core' && ++c === n) { window.__guasti++; if (modo === 'abort') { this.transaction.abort(); throw new DOMException('interrotta', 'AbortError'); } throw new DOMException('non clonabile', 'DataCloneError'); } return o.call(this, v, k); }; }, { n, modo });
const disarma = p => p.evaluate(() => { if (window.__po) IDBObjectStore.prototype.put = window.__po; return window.__guasti; });
const core = (p, k) => kv(p, 'lts-sp-core', 'get', k);
/** V6.1.5: un guasto in scrittura blocca l'app (nessun salvataggio né sincronizzazione); la ripresa avviene ricaricando, poi l'utente ripete l'azione. */
const ripresa = async (p, guasti, ctx, errs, rifai, id) => {
  if (guasti) await p.waitForSelector('#blocco', { timeout: 5000 }).catch(() => assert.fail('guasto in scrittura: applicazione bloccata')); const bloccata = await p.evaluate(() => !!document.getElementById('blocco'));
  if (bloccata) { errs.push(...p.errs); await p.close(); p = await boot(ctx); await p.evaluate(rifai, id); }
  await p.evaluate(async () => { await window.__lts.flush(); await window.__lts.t.sync(); }); return p;
};

for (const modo of ['abort', 'throw']) T(`guasti reali in IndexedDB (${modo}): completamento+apprendimento ed eliminazione+oblio sono tutto-o-niente a ogni passo della transazione, e il ritentativo converge`, async () => {
  const ctx = await ctxNuovo(), errs = []; let p = await boot(ctx);
  for (let n = 1; n <= 5; n++) {
    const id = 'V90' + n;
    await p.evaluate(async id => { const { S } = window.__lts.t; S.trips.push({ id, cliente: 'X' + id, data: '2027-01-05' }); await window.__lts.flush(); }, id);
    await arma(p, n, modo);
    const err = await p.evaluate(async id => { const { S } = window.__lts.t, M = window.__lts.mem(); S.trips.find(t => t.id === id).esec = 'completato'; try { await M.add({ tipo: 'ritardo', origine: 'reale', sito: 'S' + id, minuti: 5 }); return ''; } catch (e) { return e.message; } }, id);
    const g = await disarma(p), stato = await core(p, 'w:state'), obs = (await core(p, 'm:reale:obs')) ?? [];
    const completato = stato.trips.find(t => t.id === id).esec === 'completato', appreso = obs.some(o => o.sito === 'S' + id);
    assert.equal(completato, appreso, `${modo} n=${n}: completamento e apprendimento devono essere atomici (guasti ${g}, errore "${err}")`); if (n <= 4) assert.equal(g, 1, 'guasto iniettato');
    p = await ripresa(p, g, ctx, errs, id => { const { S } = window.__lts.t; if (S.trips.find(t => t.id === id).esec !== 'completato') { S.trips.find(t => t.id === id).esec = 'completato'; return window.__lts.mem().add({ tipo: 'ritardo', origine: 'reale', sito: 'S' + id, minuti: 5 }); } }, id);
    const s2 = await core(p, 'w:state'), o2 = await core(p, 'm:reale:obs'); assert.equal(s2.trips.find(t => t.id === id).esec, 'completato', 'il ritentativo converge: viaggio'); assert.ok(o2.some(o => o.sito === 'S' + id), 'il ritentativo converge: apprendimento');
    // eliminazione + oblio
    await p.evaluate(async id => { const M = window.__lts.mem(); await M.add({ tipo: 'profilo', origine: 'reale', did: 'd' + id, dati: { cmb: true, es: [{ id }] } }); await window.__lts.flush(); }, id);
    await arma(p, n, modo);
    await p.evaluate(async id => { const { S } = window.__lts.t, { tomba } = await import('./lavoro.js'), v = S.trips.find(t => t.id === id); tomba(S, 't', v.uid, v.id); S.trips.splice(S.trips.indexOf(v), 1); try { await window.__lts.t.dimenticaViaggio([id]); } catch {} }, id);
    const g2 = await disarma(p), st3 = await core(p, 'w:state'), ob3 = await core(p, 'm:reale:obs');
    const tombato = Object.keys(st3.tomb).some(k => k.startsWith('i:') && k.slice(2) === id), dimenticato = ob3.some(o => o.did === 'd' + id && o.dati.es?.length === 0);
    assert.equal(tombato, dimenticato, `${modo} n=${n}: eliminazione e oblio devono essere atomici (guasti ${g2})`);
    p = await ripresa(p, g2, ctx, errs, async id => { const { S } = window.__lts.t, { tomba } = await import('./lavoro.js'), v = S.trips.find(t => t.id === id); if (v) { tomba(S, 't', v.uid, v.id); S.trips.splice(S.trips.indexOf(v), 1); } await window.__lts.t.dimenticaViaggio([id]); }, id);
    const st4 = await core(p, 'w:state'), ob4 = await core(p, 'm:reale:obs'); assert.ok(Object.keys(st4.tomb).some(k => k === 'i:' + id), 'ritentativo: lapide'); assert.ok(ob4.some(o => o.did === 'd' + id && o.dati.es?.length === 0), 'ritentativo: apprendimento dimenticato');
  }
  assert.deepEqual([...errs, ...p.errs].filter(e => !/interrotta|non clonabile|annullata/i.test(e)), []); await ctx.close();
});

T('interruzione brusca della scheda durante la scrittura: nessuna osservazione senza viaggio completato, nessun marcatore o dato a metà', async () => {
  const ctx = await ctxNuovo();
  for (let giro = 0; giro < 6; giro++) {
    const p = await boot(ctx); p.evaluate(async g => { const { S } = window.__lts.t, M = window.__lts.mem(); for (let k = 0; ; k++) { const id = 'W' + g + '-' + k; S.trips.push({ id, cliente: id, data: '2027-01-05' }); await window.__lts.flush(); S.trips.at(-1).esec = 'completato'; await M.add({ tipo: 'ritardo', origine: 'reale', sito: id, minuti: 3 }); } }, giro).catch(() => {});
    await new Promise(r => setTimeout(r, 120 + giro * 70)); await p.close({ runBeforeUnload: false });
    const q = await boot(ctx), stato = await core(q, 'w:state'), obs = (await core(q, 'm:reale:obs')) ?? [], fatti = new Set(stato.trips.filter(t => t.esec === 'completato').map(t => t.id));
    for (const o of obs) assert.ok(fatti.has(o.sito), `giro ${giro}: osservazione ${o.sito} senza viaggio completato nello stato salvato`);
    assert.deepEqual(q.errs, []); await q.close();
  }
  await ctx.close();
});

for (const N of [2, 5, 10]) T(`concorrenza reale con ${N} schede: stato e memoria nella stessa unità — nessuna osservazione o viaggio perso, nessuna duplicazione`, async () => {
  const ctx = await ctxNuovo(), P = []; for (let i = 0; i < N; i++) P.push(await boot(ctx));
  await Promise.all(P.map((p, i) => p.evaluate(async i => { const { S } = window.__lts.t, M = window.__lts.mem(); for (let k = 0; k < 3; k++) { const id = 'Q' + i + k; S.trips.push({ id, cliente: id, data: '2027-01-05' }); await M.add({ tipo: 'ritardo', origine: 'reale', sito: id, minuti: 2 }); } await window.__lts.flush(); }, i)));
  for (let g = 0; g < 3; g++) for (const p of P) await p.evaluate(async () => { await window.__lts.flush(); await window.__lts.aggiorna(); await window.__lts.t.sync(); });
  const att = []; for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) att.push('Q' + i + k); att.sort();
  const q = await boot(ctx); const obs = (await core(q, 'm:reale:obs')).map(o => o.sito).sort(), tr = (await q.evaluate(() => window.__lts.t.S.trips.map(t => t.cliente))).sort();
  assert.deepEqual(obs, att, 'osservazioni'); assert.deepEqual(tr, att, 'viaggi'); for (const p of P) assert.deepEqual((await p.evaluate(() => window.__lts.t.S.trips.map(t => t.cliente))).sort(), att);
  for (const p of [...P, q]) assert.deepEqual(p.errs, []); await ctx.close();
});

T('migrazione con lettura fallita del vecchio archivio: nessun marcatore finché i dati non sono copiati; al tentativo successivo la migrazione riesce senza duplicazioni', async () => {
  const ctx = await ctxNuovo(); await ctx.addInitScript(() => { const g = IDBObjectStore.prototype.get; IDBObjectStore.prototype.get = function (k) { if (this.transaction.db.name === 'lts-sp-work' && localStorage.getItem('__guasto')) throw new DOMException('lettura', 'UnknownError'); return g.call(this, k); }; });
  const z = await ctx.newPage(); await z.goto(url + 'manifest.json'); await kv(z, 'lts-sp-work', 'put', 'state', { v: 2, salvato: '2026-11-01T10:00:00.000Z', tomb: {}, cfg: {}, locations: [], tt: {}, drivers: [], sospesi: [], locks: {}, seq: 10, rev: 4, writer: 'vecchia', id: 'vecchio', trips: ['ALFA', 'BETA'].map((c, i) => ({ id: 'V' + (i + 1), uid: U(i + 1), uv: 2, cliente: c })) }); await z.evaluate(() => localStorage.setItem('__guasto', '1'));
  const p = await boot(ctx); assert.equal(await core(p, 'x:mig'), undefined, 'marcatore scritto senza dati'); assert.equal((await st(p)).trips, 0); await p.evaluate(() => localStorage.removeItem('__guasto')); await p.close();
  const q = await boot(ctx); assert.equal((await st(q)).trips, 2, 'migrata al secondo tentativo'); assert.ok((await core(q, 'x:mig')).v === 1); await q.evaluate(() => window.__lts.flush()); const r = await boot(ctx); assert.equal((await st(r)).trips, 2, 'nessuna duplicazione'); await ctx.close();
});

T('programmazione approvata: ripristinata per intero dopo la ricarica; ritirata se gli ingressi sono cambiati o se è stata revocata', async () => {
  const ctx = await ctxNuovo(), p = await boot(ctx);
  await p.evaluate(() => { const { S, vw } = window.__lts.t, L = S.locations, porto = L.find(l => l.tipo === 'porto').id; L.push({ id: 'CX', nome: 'Cliente Prova', tipo: 'cliente', cliente: 'CLIENTE PROVA' }); (S.tt[porto] ??= {}).CX = 40; (S.tt.CX ??= {})[porto] = 40;
    S.drivers.push({ id: 'DX', nome: 'Verdi Paolo', base: porto, formati: ['20', '40', '40HC', '45'], compagnie: [] }); S.assist53 = true;
    for (let i = 1; i <= 3; i++) S.trips.push({ id: 'T' + i, cliente: 'CLIENTE PROVA', data: '2027-01-1' + (1 + i), ora: '08:00', tipo: 'diretto', priorita: 'normale', operazione: 'carico', ritiro: porto, destinazione: 'CX', riconsegna: porto, compagnia: 'MSC', formato: '40', container: 'MSCU123456' + i, valore: 100 }); window.__lts.t.invalidatePlan(); vw.date = null; });
  const prima = await p.evaluate(() => { window.__lts.appr(); const S = window.__lts.t.S; return { n: S.plan.byDriver.map(b => b.trips.map(t => t.id)), h: S.approval.hash, kpi: JSON.stringify(S.plan.kpi) }; }); await p.evaluate(() => window.__lts.flush());
  await p.reload(); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready);
  const dopo = await p.evaluate(() => { const S = window.__lts.t.S; return { n: S.plan?.byDriver.map(b => b.trips.map(t => t.id)), h: S.approval?.hash, kpi: JSON.stringify(S.plan?.kpi), ora: window.__lts.hash() }; });
  assert.deepEqual(dopo.n, prima.n, 'piano ripristinato'); assert.equal(dopo.kpi, prima.kpi); assert.equal(dopo.ora, dopo.h, 'stato «approvata» dopo la ricarica'); assert.deepEqual(p.errs, []);
  await p.evaluate(async () => { const { S } = window.__lts.t; S.trips[0].priorita = 'alta'; S.trips[0].mod = Date.now(); await window.__lts.flush(); }); await p.reload(); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready);
  assert.equal(await p.evaluate(() => !!window.__lts.t.S.plan && window.__lts.t.S.approval?.hash === window.__lts.hash()), false, 'ingressi cambiati: il piano non è più approvato');
  await p.evaluate(async () => { window.__lts.t.invalidatePlan(); window.__lts.appr(); const { revocaApprovazione } = await import('./lavoro.js'); revocaApprovazione(window.__lts.t.S); await window.__lts.flush(); }); await p.reload(); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready);
  assert.equal(await p.evaluate(() => window.__lts.t.S.approval), null, 'approvazione revocata non rinasce'); await ctx.close();
});
