import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** V6.0 in Chromium con IndexedDB reale: archivio unico, migrazione dai vecchi archivi, recupero da archivio danneggiato, backup, programmazione approvata, diagnosi e registro sanificato. */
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
const legacyDoc = trips => ({ v: 2, salvato: '2026-11-01T10:00:00.000Z', tomb: {}, cfg: {}, locations: [], tt: {}, drivers: [], sospesi: [], locks: {}, seq: 10, rev: 4, writer: 'vecchia-versione', id: 'vecchio', trips: trips.map((c, i) => ({ id: 'V' + String(i + 1).padStart(4, '0'), uid: U(i + 1), uv: 2, cliente: c, data: '2027-01-05' })) });

T('installazione nuova: un solo archivio (lts-sp-core), nessun database vecchio creato; dati e programmazione approvata restano dopo la ricarica', async () => {
  const ctx = await ctxNuovo(), p = await boot(ctx);
  assert.deepEqual(await dbs(p), ['lts-sp-core'], 'un solo archivio IndexedDB');
  await p.evaluate(async () => { const { S } = window.__lts.t; S.trips.push({ id: 'V0001', cliente: 'ACME', data: '2027-01-05' }, { id: 'V0002', cliente: 'BETA', data: '2027-01-06' }); S.drivers.push({ id: 'DX', nome: 'Verdi' }); S.assign = { V0001: 'DX', V0002: 'DX' }; S.conf53 = { V0001: 'f1' }; S.approval = { hash: 'h-prova', at: '2031-05-01T08:00:00.000Z' }; await window.__lts.flush(); });
  await p.reload(); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready);
  const s = await p.evaluate(() => { const { S } = window.__lts.t; return { t: S.trips.map(x => x.cliente).sort(), approval: S.approval, assign: S.assign, conf: S.conf53 }; });
  assert.deepEqual(s.t, ['ACME', 'BETA']); assert.deepEqual(s.approval, { hash: 'h-prova', at: '2031-05-01T08:00:00.000Z' }); assert.deepEqual(s.assign, { V0001: 'DX', V0002: 'DX' }); assert.deepEqual(s.conf, { V0001: 'f1' }); assert.deepEqual(p.errs, []); await ctx.close();
});
T('migrazione dai vecchi archivi (lavoro e memoria): dati copiati una volta, vecchi archivi intatti, memoria disponibile', async () => {
  const ctx = await ctxNuovo(), z = await ctx.newPage(); await z.goto(url + 'manifest.json');
  const doc = legacyDoc(['ALFA', 'BETA', 'GAMMA']); await kv(z, 'lts-sp-work', 'put', 'state', doc); await kv(z, 'lts-sp-memory-real', 'put', 'obs', [{ id: 'M1-aaaaa', tipo: 'profilo', origine: 'reale', did: 'x', dati: { k: 'x' } }]);
  const p = await boot(ctx); const s = await p.evaluate(() => window.__lts.t.S.trips.map(x => x.cliente).sort()); assert.deepEqual(s, ['ALFA', 'BETA', 'GAMMA']);
  assert.equal((await kv(p, 'lts-sp-work', 'get', 'state')).rev, 4, 'vecchio archivio non modificato'); assert.equal((await kv(p, 'lts-sp-core', 'get', 'm:reale:obs')).length, 1); assert.ok((await kv(p, 'lts-sp-core', 'get', 'x:mig')).v === 1);
  await p.evaluate(() => window.__lts.flush()); await p.reload(); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready); assert.equal((await st(p)).trips, 3, 'nessuna duplicazione dopo la ricarica'); assert.deepEqual(p.errs, []); await ctx.close();
});
T('archivio danneggiato: stato e copie precedenti corrotti → recupero dal backup verificato, anomalia registrata senza dati sensibili', async () => {
  const ctx = await ctxNuovo(), z = await ctx.newPage(); await z.goto(url + 'manifest.json'); await kv(z, 'lts-sp-work', 'put', 'state', legacyDoc(['ALFA', 'BETA']));
  const p = await boot(ctx); assert.equal((await st(p)).trips, 2); assert.equal((await kv(p, 'lts-sp-core', 'get', 'b:ring')).length >= 1, true, 'backup creato');
  for (const k of ['w:state', 'w:prev', 'w:nonvuoto']) await kv(p, 'lts-sp-core', 'put', k, k === 'w:state' ? { v: 2, trips: 'GUASTO' } : 'testo non valido'); await p.close();
  const q = await boot(ctx); assert.equal((await st(q)).trips, 2, 'recuperato dal backup'); const log = await kv(q, 'lts-sp-core', 'get', 'd:log'); assert.ok(log.some(e => e.area === 'persistenza' && /^recupero-/.test(e.codice))); for (const e of log) assert.deepEqual(Object.keys(e).sort(), ['area', 'codice', 'n', 't']);
  assert.ok((await kv(q, 'lts-sp-core', 'get', 'w:state')).sum, 'stato riparato con somma di controllo'); await ctx.close();
});
T('scheda di una versione precedente ancora aperta: le sue modifiche sui vecchi archivi sono integrate una sola volta al riavvio', async () => {
  const ctx = await ctxNuovo(), z = await ctx.newPage(); await z.goto(url + 'manifest.json'); await kv(z, 'lts-sp-work', 'put', 'state', legacyDoc(['ALFA']));
  const p = await boot(ctx); assert.equal((await st(p)).trips, 1); await kv(p, 'lts-sp-work', 'put', 'state', { ...legacyDoc(['ALFA', 'NUOVO']), rev: 9 }); await p.close();
  const q = await boot(ctx); assert.deepEqual(await q.evaluate(() => window.__lts.t.S.trips.map(x => x.cliente).sort()), ['ALFA', 'NUOVO']); await q.evaluate(() => window.__lts.flush()); await q.close();
  const r = await boot(ctx); assert.equal((await st(r)).trips, 2, 'una sola integrazione'); await ctx.close();
});
T('Salute e backup: la diagnosi non rileva anomalie su dati integri, rileva un’assegnazione orfana; ripristino di un backup verificato dall’interfaccia', async () => {
  const ctx = await ctxNuovo(), p = await boot(ctx); await p.evaluate(async () => { const { S } = window.__lts.t; S.trips.push({ id: 'V0001', cliente: 'ACME', data: '2027-01-05' }); await window.__lts.flush(); });
  await p.evaluate(() => window.__ltsGo('bk')); await p.waitForSelector('#hm-run'); await p.click('#hm-run'); await p.waitForSelector('#hm-out'); assert.equal(await p.textContent('#hm-stato').then(t => /Esito: ok/.test(t)), true, await p.textContent('#hm-stato'));
  await p.evaluate(() => { window.__lts.t.S.assign = { V9999: 'DX' }; }); await p.click('#hm-run'); await p.waitForFunction(() => /Esito: (attenzione|errore)/.test(document.querySelector('#hm-stato')?.textContent ?? ''));
  assert.match(await p.textContent('#hm-out'), /assegnazioni-valide \(1\): anomalia/); assert.ok(await p.$('[data-rb]'), 'backup elencati');
  await p.evaluate(() => { window.__lts.t.S.assign = {}; }); p.once('dialog', d => d.accept()); const dopo = p.waitForEvent('load'); await p.click('[data-rb]'); await dopo; await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready);
  assert.equal((await st(p)).trips, 1); assert.deepEqual(p.errs, []); await ctx.close();
});
T('debug: nelle sorgenti le funzioni di test sono racchiuse in blocchi <debug> rimossi dalla costruzione pubblicabile', () => {
  const src = readFileSync(ROOT + 'app.js', 'utf8'); const fuori = src.replace(/^[ \t]*\/\/ <debug>[\s\S]*?^[ \t]*\/\/ <\/debug>[ \t]*\r?\n?/gm, ''); assert.doesNotMatch(fuori, /__lts\b|__ltsGo/);
});

for (const N of [2, 5, 10]) T(`concorrenza reale con ${N} schede (stesso browser): inserimenti simultanei, eliminazione e ricarica — nessuna perdita, duplicazione o resurrezione`, async () => {
  const ctx = await ctxNuovo(), P = []; for (let i = 0; i < N; i++) P.push(await boot(ctx));
  await Promise.all(P.map((p, i) => p.evaluate(async i => { const { S } = window.__lts.t; for (let k = 0; k < 2; k++) S.trips.push({ id: 'V9' + i + k, cliente: 'T' + i + '-' + k, data: '2027-01-05' }); await window.__lts.flush(); }, i)));
  for (let g = 0; g < 3; g++) for (const p of P) { await p.evaluate(async () => { await window.__lts.flush(); await window.__lts.aggiorna(); }); }
  const clienti = async p => (await p.evaluate(() => window.__lts.t.S.trips.map(t => t.cliente))).sort(), att = []; for (let i = 0; i < N; i++) for (let k = 0; k < 2; k++) att.push('T' + i + '-' + k); att.sort();
  for (const p of P) assert.deepEqual(await clienti(p), att);
  await P[0].evaluate(async () => { const { S } = window.__lts.t; const v = S.trips.find(t => t.cliente === 'T0-0'); const { tomba } = await import('./lavoro.js'); tomba(S, 't', v.uid, v.id); S.trips.splice(S.trips.indexOf(v), 1); await window.__lts.flush(); });
  for (let g = 0; g < 3; g++) for (const p of P) await p.evaluate(async () => { await window.__lts.flush(); await window.__lts.aggiorna(); });
  const att2 = att.filter(x => x !== 'T0-0'); for (const p of P) assert.deepEqual(await clienti(p), att2, 'eliminazione propagata, nessuna resurrezione');
  const q = await boot(ctx); assert.deepEqual(await clienti(q), att2, 'dopo la ricarica'); for (const p of [...P, q]) assert.deepEqual(p.errs, []); await ctx.close();
});
