import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** E2E: durata prevista ed effettiva acquisite prima di invalidare S.plan, registrate una sola volta nella memoria logistica, persistenti, ricalcolate alla modifica, annullate con annulla/elimina. */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let browser = null, srv = null, url = '', skip = false;
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }).listen(0); url = `http://127.0.0.1:${srv.address().port}/`; }
}
after(async () => { await browser?.close(); srv?.close(); });
test('UI durate reali: prevista+effettiva prima dell\'invalidazione, una sola osservazione, persistenza, modifica, annullamento', { skip }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'it-IT', serviceWorkers: 'block' }), p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { window.__off = 0; const o = Date.now.bind(Date); Date.now = () => o() + window.__off; });
  await p.goto(url); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready);
  await p.evaluate(() => { const { S, vw } = window.__lts.t; const L = S.locations, porto = L.find(l => l.tipo === 'porto').id, cli = 'CX'; L.push({ id: 'CX', nome: 'Cliente Prova', tipo: 'cliente', cliente: 'CLIENTE PROVA' }); (S.tt[porto] ??= {}).CX = 40; (S.tt.CX ??= {})[porto] = 40;
    S.drivers.push({ id: 'DX', nome: 'Verdi Paolo', base: porto, formati: ['20', '40', '40HC', '45'], compagnie: [] }); S.assist53 = true;
    for (let i = 1; i <= 4; i++) S.trips.push({ id: 'T' + i, cliente: 'CLIENTE PROVA', data: '2027-01-1' + (1 + i), ora: '08:00', tipo: 'diretto', priorita: 'normale', operazione: 'carico', ritiro: porto, destinazione: cli, riconsegna: porto, compagnia: 'MSC', formato: '40', container: 'MSCU123456' + (i + 0), valore: 100 });
    window.__lts.t.invalidatePlan(); vw.date = null; });
  const prev = async id => p.evaluate(id => { const S = window.__lts.t.S, b = S.plan?.byDriver.find(x => x.trips.some(y => y.id === id)); return b ? b.ev.seg.filter(g => g.trip === id && ['guida', 'guida-vuoto', 'servizio'].includes(g.k)).reduce((a, g) => a + g.to - g.from, 0) : 0; }, id);
  const prd = () => p.evaluate(async () => { await window.__lts.t.attendi(); const e = window.__lts.t.prd().find(x => x.k === 'PRD:tempi|*'); return e?.es ?? []; });
  const passo = async (id, min) => { await p.evaluate(({ id, min }) => { window.__off += min * 60000; const S = window.__lts.t.S, t = S.trips.find(x => x.id === id); window.__lts.t.vw.open.add(id); window.__ltsGo('viaggi'); }, { id, min }); await p.waitForTimeout(150); await p.evaluate(id => document.querySelector(`[data-act=next][data-id=${id}]`).click(), id); await p.waitForTimeout(250); };
  for (let i = 1; i <= 3; i++) {
    assert.ok(await prev('T' + i) > 0, 'esiste una durata prevista nel piano prima dell\'avvio');
    await passo('T' + i, 0);
    const t = await p.evaluate(id => window.__lts.t.S.trips.find(x => x.id === id), 'T' + i); assert.equal(t.esec, 'in_viaggio'); assert.ok(t.prv53 > 0, 'prevista acquisita all\'avvio');
    await passo('T' + i, 90);
    const c = await p.evaluate(id => window.__lts.t.S.trips.find(x => x.id === id), 'T' + i); assert.equal(c.esec, 'completato', 'completato: ' + c.esec); assert.ok(c.dur53?.prev > 0 && c.dur53.reale >= 89, 'durate fissate sul viaggio prima dell\'invalidazione');
    assert.equal((await prd()).length, i, 'una sola osservazione per viaggio');
  }
  await p.evaluate(() => { const S = window.__lts.t.S; window.__lts.t.riapprendi(S.trips.find(x => x.id === 'T1')); window.__lts.t.riapprendi(S.trips.find(x => x.id === 'T1')); }); assert.equal((await prd()).length, 3, 'nessuna duplicazione dopo riapprendi ripetuto (modifica)');
  await p.evaluate(() => window.__lts.flush()); await p.reload(); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready);
  assert.equal((await prd()).length, 3, 'persistenza dopo ricarica'); const q = await p.evaluate(() => window.__lts.t.S.trips.find(x => x.id === 'T2')); assert.ok(q.dur53, 'dur53 persistita sul viaggio');
  const f = await p.evaluate(async () => { const m = await import('./predittivo53.mjs'); return m.fattoreAppreso(window.__lts.t.prd().find(x => x.k === 'PRD:tempi|*')); }); assert.equal(f,1,'workflow non modifica le percorrenze'); assert.ok((await prd()).every(e=>e.fonte==='stati_workflow'));
  await p.evaluate(() => { window.__lts.t.vw.mode = 'tutti'; window.__lts.t.vw.date = null; window.__lts.t.vw.open.add('T3'); window.__ltsGo('viaggi'); }); await p.waitForTimeout(150); await p.evaluate(() => document.querySelector('[data-act=undo][data-id=T3]').click()); assert.equal((await prd()).length, 2, 'annullamento dimentica l\'osservazione');
  const t3 = await p.evaluate(() => window.__lts.t.S.trips.find(x => x.id === 'T3')); assert.ok(!t3.dur53 && !t3.tsFine);
  assert.deepEqual(errs, []); await ctx.close();
});
test('UI memoria condivisa: completamenti simultanei, annullamento e cancellazione da due schede non perdono osservazioni (tutte le schede convergono)', { skip }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'it-IT', serviceWorkers: 'block' }); const errs = [];
  const boot = async () => { const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => { window.__off = 0; const o = Date.now.bind(Date); Date.now = () => o() + window.__off; }); await p.goto(url); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready); return p; };
  const A = await boot();
  await A.evaluate(() => { const { S } = window.__lts.t, porto = S.locations.find(l => l.tipo === 'porto').id; S.locations.push({ id: 'CX', nome: 'Cliente Prova', tipo: 'cliente', cliente: 'CLIENTE PROVA' }); (S.tt[porto] ??= {}).CX = 40; (S.tt.CX ??= {})[porto] = 40;
    S.drivers.push({ id: 'DX', nome: 'Verdi Paolo', base: porto, formati: ['20', '40', '40HC', '45'], compagnie: [] }); S.assist53 = true;
    for (let i = 1; i <= 5; i++) S.trips.push({ id: 'T' + i, cliente: 'CLIENTE PROVA', data: '2027-01-1' + i, ora: '08:00', tipo: 'diretto', priorita: 'normale', operazione: 'carico', ritiro: porto, destinazione: 'CX', riconsegna: porto, compagnia: 'MSC', formato: '40', container: 'MSCU123456' + i, valore: 100 }); window.__lts.t.invalidatePlan(); }); await A.evaluate(() => window.__lts.flush());
  const B = await boot(); assert.equal((await B.evaluate(() => window.__lts.st())).trips, 5);
  for (const p of [A, B]) await p.evaluate(() => { window.__lts.t.S.assist53 = true; window.__lts.t.invalidatePlan(); window.__lts.t.vw.mode = 'tutti'; window.__lts.t.vw.date = null; });
  const avanza = (p, id, min) => p.evaluate(({ id, min }) => { window.__off += min * 60000; window.__lts.t.vw.open.add(id); window.__ltsGo('viaggi'); }, { id, min }).then(() => p.waitForTimeout(100)).then(() => p.evaluate(id => document.querySelector(`[data-act=next][data-id=${id}]`).click(), id));
  const completa = async (p, id) => { await avanza(p, id, 0); await p.waitForTimeout(150); await avanza(p, id, 90); await p.waitForTimeout(150); };
  const prd = async p => p.evaluate(async () => { await window.__lts.t.attendi(); await window.__lts.t.sync(); return (window.__lts.t.prd().find(x => x.k === 'PRD:tempi|*')?.es ?? []).map(x => window.__lts.t.S.trips.find(t => t.uid === x.id)?.id ?? x.id).sort(); });
  await Promise.all([completa(A, 'T1'), completa(B, 'T2')]); await Promise.all([A, B].map(p => p.evaluate(() => window.__lts.t.attendi())));
  assert.deepEqual(await prd(A), ['T1', 'T2'], 'completamenti simultanei'); assert.deepEqual(await prd(B), ['T1', 'T2']);
  await Promise.all([completa(B, 'T3'), A.evaluate(() => { window.__lts.t.S.trips.find(x => x.id === 'T1').esec = 'completato'; window.__lts.t.vw.open.add('T1'); window.__ltsGo('viaggi'); })]); await A.waitForTimeout(150);
  await A.evaluate(() => document.querySelector('[data-act=undo][data-id=T1]').click()); await Promise.all([A, B].map(p => p.evaluate(() => window.__lts.t.attendi())));
  assert.deepEqual(await prd(A), ['T2', 'T3'], 'annullamento in A + completamento in B'); assert.deepEqual(await prd(B), ['T2', 'T3']);
  await Promise.all([B.evaluate(() => window.__lts.t.dimenticaViaggio(['T2'])), completa(A, 'T4')]); await Promise.all([A, B].map(p => p.evaluate(() => window.__lts.t.attendi())));
  assert.deepEqual(await prd(A), ['T3', 'T4'], 'cancellazione in B + completamento in A'); assert.deepEqual(await prd(B), ['T3', 'T4']);
  await A.reload(); await A.waitForSelector('#view h1'); await A.waitForFunction(() => window.__lts?.st().ready); assert.deepEqual(await prd(A), ['T3', 'T4'], 'persistenza'); assert.deepEqual(errs, []); await ctx.close();
});
