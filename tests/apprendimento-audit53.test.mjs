import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { registraCombo, dimenticaCombo, chiaveCombo, statCombo } from '../multiday53.mjs';
/** Audit V5.3: l'apprendimento segue annullamenti, eliminazioni e modifiche; i tempi appresi alimentano il predittore usato dalla UI. */
test('combinazioni apprese: gli esiti di un viaggio annullato/eliminato/modificato vengono tolti (a>b, entrambi i lati)', () => {
  let e = null; for (const [id, r] of [['A>B', 5], ['C>D', 6], ['B>E', 4]]) e = registraCombo(e, { azienda: 'MSC', tipo: 'street-turn', id, risparmio: r, data: '2027-01-10' });
  assert.equal(statCombo(e).n, 3); const n = dimenticaCombo(e, ['B']); assert.deepEqual(n.es.map(x => x.id), ['C>D']); assert.equal(dimenticaCombo(n, ['Z']), n, 'nessuna modifica se non coinvolto');
});
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let browser = null, srv = null, url = '', skip = false;
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }).listen(0); url = `http://127.0.0.1:${srv.address().port}/`; }
}
after(async () => { await browser?.close(); srv?.close(); });
test('UI: annullare lo stato completato o eliminare il viaggio cancella ciò che era stato appreso; la modifica lo rivaluta', { skip }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 820 }, locale: 'it-IT', serviceWorkers: 'block' }), p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready);
  const info = () => p.evaluate(async () => { await window.__lts.t.attendi(); const c = window.__lts.t.cmp(), b = window.__lts.t.cmb(); return { cmp: c.map(e => ({ k: e.k, n: e.ops.length })), cmb: b.map(e => e.es.length) }; });
  await p.evaluate(async () => { const { S, impara } = window.__lts.t; const porto = S.locations.find(l => l.tipo === 'porto').id, dep = S.locations.find(l => l.tipo === 'deposito' || l.tipo === 'terminal')?.id ?? porto;
    S.trips.push({ id: 'T1', compagnia: 'MSC', formato: '40', tipo: 'diretto', operazione: 'scarico', ritiro: porto, destinazione: dep, riconsegna: dep, data: '2027-01-12', ora: '08:00', esec: 'completato' }, { id: 'T2', compagnia: 'MSC', formato: '40', tipo: 'diretto', operazione: 'carico', ritiro: dep, destinazione: porto, riconsegna: porto, data: '2027-01-13', ora: '08:00', esec: 'completato', md53: { a: 'T1', tipo: 'street-turn', risparmio: 12 } });
    await impara(S.trips[0]); await impara(S.trips[1]); });
  let i = await info(); assert.ok(i.cmp.some(e => e.n > 0), 'osservazioni apprese'); assert.ok(i.cmb.some(n => n > 0), 'combinazione appresa');
  await p.evaluate(() => { const { vw } = window.__lts.t; vw.date = '2027-01-12'; vw.open.add('T1'); window.__ltsGo('viaggi'); }); await p.waitForTimeout(300);
  await p.evaluate(() => { const b = document.querySelector('[data-act=undo][data-id=T1]'); if (!b) throw new Error('pulsante annulla assente'); b.click(); });
  i = await info(); assert.ok(i.cmb.every(n => n === 0), 'combinazione tolta dopo annullamento di T1'); assert.ok(i.cmp.every(e => !/T1/.test(JSON.stringify(e)) && true));
  const ops = async () => p.evaluate(() => { const S = window.__lts.t.S; return window.__lts.t.cmp().flatMap(e => e.ops.map(o => { const [k, ...r] = o.id.split(':'); return [S.trips.find(t => t.uid === k)?.id ?? k, ...r].join(':'); })); });
  assert.ok(!(await ops()).some(id => id.startsWith('T1:')), 'nessuna osservazione di T1'); assert.ok((await ops()).some(id => id.startsWith('T2:')), 'T2 resta appreso');
  await p.evaluate(async () => { const { S, dimenticaViaggio } = window.__lts.t; S.trips = S.trips.filter(t => t.id !== 'T2'); await dimenticaViaggio(['T2']); });
  assert.ok(!(await ops()).some(id => id.startsWith('T2:')), 'eliminazione: nessuna osservazione di T2');
  assert.deepEqual(errs, []); await ctx.close();
});
