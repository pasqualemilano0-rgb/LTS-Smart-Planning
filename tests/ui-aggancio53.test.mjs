import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { check } from '../v47.js';
/** Drop & Hook dinamico: inserimento senza campi sconosciuti e flusso di conferma all'arrivo con 3, 5 e 10 semirimorchi presso lo stesso cliente. */
test('form: aggancio senza container né targa né compagnia è valido (solo stabilimento, data e ora)', () => {
  const locations = [{ id: 'C1', nome: 'Cliente Uno', tipo: 'cliente' }], r = check({ mode: 'aggancio', aggsito: 'C1', dataIt: '12/1/2027', ora: '10:00', prov: {} }, { locations, containers: [], today: '2027-01-10', trips: [] });
  assert.deepEqual(r.errors, []); assert.deepEqual(r.missing ?? [], []);
  assert.ok(check({ mode: 'aggancio', aggsito: 'XX', dataIt: '12/1/2027', ora: '10:00', prov: {} }, { locations, containers: [], today: '2027-01-10', trips: [] }).errors.length);
});
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let browser = null, srv = null, url = '', skip = false;
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }).listen(0); url = `http://127.0.0.1:${srv.address().port}/`; }
}
after(async () => { await browser?.close(); srv?.close(); });
for (const N of [3, 5, 10]) test(`UI aggancio da confermare con ${N} semirimorchi presso lo stesso cliente`, { skip }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'it-IT', serviceWorkers: 'block' }), p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready);
  await p.evaluate(async N => { const { S, saveCont } = window.__lts.t; const dep = S.locations.find(l => l.tipo === 'deposito' || l.tipo === 'terminal').id;
    S.locations.push({ id: 'CX', nome: 'Cliente Prova', tipo: 'cliente', cliente: 'CLIENTE PROVA' });
    for (let i = 0; i < N; i++) await saveCont({ numero: 'MSCU' + String(1000000 + i).padStart(7, '0'), stato: 'sganciato_cliente', sganciatoPresso: 'CX', posizione: 'CX', direzione: 'import', pienoVuoto: 'vuoto', compagnia: 'MSC', formato: '40', riconsegnaA: dep, ...(i === 0 ? { prontoConfermato: true } : {}), storico: [] });
    for (let i = 0; i < N; i++) S.trips.push({ id: 'A' + String(i + 1).padStart(4, '0'), cliente: 'CLIENTE PROVA', data: '2027-01-12', ora: String(8 + i).padStart(2, '0') + ':00', tipo: 'diretto', priorita: 'normale', ritiro: 'CX', destinazione: '', riconsegna: '', valore: null, recupero: true, agg53: { stato: 'da_confermare', sito: 'CX' } });
    const { vw } = window.__lts.t; vw.date = '2027-01-12'; vw.open.add('A0001'); window.__ltsGo('viaggi'); }, N); await p.waitForFunction(() => /AGGANCIO DA CONFERMARE/.test(document.querySelector('[data-id=A0001]')?.innerText ?? '')); // V6.2.1: attese su condizioni, mai a tempo
  const t1 = await p.locator('[data-id=A0001]').first().innerText(); assert.match(t1, /AGGANCIO DA CONFERMARE/); assert.match(t1, /pronti 1/); assert.equal(await p.locator('[data-agg-sel]').count(), 0, 'selezione solo dopo l\'arrivo');
  await p.evaluate(() => document.querySelector('[data-act=agg-arr][data-id=A0001]').click()); await p.waitForFunction(N => document.querySelectorAll('[data-agg-sel=A0001] option').length === N + 1, N);
  const opts = await p.$$eval('[data-agg-sel=A0001] option', o => o.map(x => x.textContent)); assert.equal(opts.length, N + 1); assert.match(opts[1], /✓ pronto/); assert.ok(opts.slice(2).every(x => /non confermato/.test(x)), 'disponibilità stimata non confermata');
  await p.evaluate(() => document.querySelector('[data-act=agg-ok][data-id=A0001]').click()); await p.waitForFunction(() => /Seleziona il semirimorchio/.test(document.querySelector('#view')?.parentElement?.innerText ?? '')); assert.match(await p.evaluate(() => document.querySelector('#view').parentElement.innerText), /Seleziona il semirimorchio/); assert.notEqual(await p.evaluate(() => window.__lts.t.S.trips.find(x => x.id === 'A0001').agg53.stato), 'confermato', 'senza selezione nessuna conferma');
  const num = await p.$eval('[data-agg-sel=A0001]', s => s.options[1].value); await p.selectOption('[data-agg-sel=A0001]', num); await p.evaluate(() => document.querySelector('[data-act=agg-ok][data-id=A0001]').click()); await p.waitForFunction(() => window.__lts.t.S.trips.find(x => x.id === 'A0001')?.agg53?.stato === 'confermato');
  const t = await p.evaluate(() => window.__lts.t.S.trips.find(x => x.id === 'A0001')); assert.equal(t.container, num); assert.equal(t.compagnia, 'MSC'); assert.equal(t.formato, '40'); assert.ok(t.destinazione); assert.equal(t.agg53.stato, 'confermato');
  await p.evaluate(async n => { const { S, vw } = window.__lts.t; vw.open.add('A0002'); const x = S.trips.find(y => y.id === 'A0002'); x.agg53.arrivato = true; window.__ltsGo('viaggi'); }, num); await p.waitForSelector('[data-agg-sel=A0002] option', { state: 'attached' });
  const o2 = await p.$$eval('[data-agg-sel=A0002] option', o => o.map(x => x.value)); assert.ok(!o2.includes(num), 'il semirimorchio già agganciato non è più offerto: nessuna doppia assegnazione');
  assert.deepEqual(errs, []); await ctx.close();
});
