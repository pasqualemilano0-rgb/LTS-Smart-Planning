import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
const tmp = [];
/** V5.3 struttura definitiva: sezioni indipendenti Clienti, Autisti, Porti, Terminal; modifica locale e persistenza (Chromium in emulazione). */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let browser = null, srv = null, url = '', skip = false;
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }); await new Promise(r => srv.listen(0, r)); srv.unref(); url = 'http://localhost:' + srv.address().port + '/'; }
}
after(async () => { await browser?.close(); srv?.close(); for (const d of tmp) rmSync(d, { recursive: true, force: true }); });
const DEV = { desktop: { viewport: { width: 1366, height: 820 } }, android: pw?.devices['Pixel 7'], iphone: pw?.devices['iPhone 13'] };
const open = async (dev, ctxOpt = {}) => { const ctx = await browser.newContext({ ...DEV[dev], locale: 'it-IT', serviceWorkers: 'block', ...ctxOpt }), p = await ctx.newPage(); p.setDefaultTimeout(8000); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.goto(url); await p.waitForSelector('#view h1, #view h2'); return { ctx, p }; };
const go = async (p, t) => { await p.evaluate(t => window.__ltsGo(t), t); await p.waitForTimeout(150); void 0; };
const click = (p, s) => p.evaluate(s => document.querySelector(s).click(), s);
test('struttura: sette sezioni dirette su PC, resto in Altro', { skip }, async () => {
  const { ctx, p } = await open('desktop'); try {
    assert.deepEqual(await p.$$eval('#tabs > button', b => b.map(x => x.textContent.trim())), ['Home', 'Viaggi', 'Programmazione', 'Clienti', 'Autisti', 'Porti', 'Terminal']);
    assert.deepEqual(await p.$$eval('#tabs details.alt .sec', b => b.map(x => x.textContent.trim())), ['Risorse', 'Compensi autisti', 'Apprendimento', 'Archivio', 'Impostazioni']);
    for (const [t, h] of [['clitar', /Clienti/], ['aut', /Autisti/], ['porti', /PORTI/], ['terminal', /TERMINAL/]]) { await go(p, t); assert.match(await p.locator('main').innerText(), h); }
    await go(p, 'porti'); assert.equal(await p.locator('#sec-p').count(), 1); assert.equal(await p.locator('#sec-v').count(), 0); assert.equal(await p.locator('#adv-term').count(), 0);
    await go(p, 'terminal'); assert.equal(await p.locator('#sec-v').count(), 1); assert.equal(await p.locator('#sec-p').count(), 0);
    assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
for (const d of ['android', 'iphone']) test(`struttura [${d}]: barra Home/Viaggi/Piano/Menu, tutte le sezioni raggiungibili con tocchi reali dal Menu, nessun overflow`, { skip }, async () => {
  const { ctx, p } = await open(d); try {
    const barra = p.locator('#tabs button:visible'), menu = p.locator('#tabs [data-t=menu]'), VOCI = [['Clienti e compagnie', 'clitar'], ['Autisti', 'aut'], ['Porti e terminal', 'terminal'], ['Risorse e container', 'risorse'], ['Compensi autisti', 'compensi'], ['Apprendimento', 'appren'], ['Archivio viaggi', 'arch'], ['Impostazioni e backup', 'sett'], ['Collegamento LTS', 'lts']];
    assert.deepEqual(await barra.evaluateAll(b => b.map(x => x.dataset.t)), ['dash', 'viaggi', 'turni', 'menu']);
    for (const [i, t] of ['dash', 'viaggi', 'turni'].entries()) { await barra.nth(i).tap(); assert.equal(await p.getAttribute('body', 'data-tab'), t); }
    await menu.tap(); assert.deepEqual(await p.$$eval('.me6 button', b => b.map(x => x.querySelector('span').firstChild.data)), VOCI.map(v => v[0]));
    for (const [n, t] of VOCI) { await menu.tap(); await p.locator(`.me6 [data-nav=${t}]`).tap(); assert.equal(await p.getAttribute('body', 'data-tab'), t, n); if (t === 'lts') await p.locator('#view [data-nav=sett]').tap(); }
    await menu.tap(); await p.locator('.me6 button', { hasText: 'Porti e terminal' }).tap(); assert.equal(await p.locator('#sec-v').count(), 1); await p.locator('.pl6 [data-nav=porti]').tap(); assert.equal(await p.getAttribute('body', 'data-tab'), 'porti'); assert.equal(await p.locator('#sec-p').count(), 1);
    for (const k of ['clitar', 'aut', 'porti', 'terminal']) { await go(p, k); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'overflow ' + k); }
    assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
test('struttura: Porti e Terminal separati, Clienti con ricerca e modifica locale, Autisti con targa, tutto persistente', { skip }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lts-st-')); tmp.push(dir);
  let ctx = await pw.chromium.launchPersistentContext(dir, { viewport: { width: 1366, height: 800 }, locale: 'it-IT', serviceWorkers: 'block' }), p = await ctx.newPage(); p.setDefaultTimeout(8000); await p.goto(url); await p.waitForSelector('#view h1');
  try {
    await go(p, 'porti'); await p.fill('#pf [name=nome]', 'Porto Test Pieni'); await click(p, '#p-save'); await p.waitForTimeout(300); assert.match(await p.locator('#list-p').innerText(), /Porto Test Pieni/); assert.equal(await p.locator('#list-v').count(), 0);
    await go(p, 'terminal'); await p.fill('#vf [name=nome]', 'Terminal Test Vuoti'); await click(p, '#v-save'); await p.waitForTimeout(300); assert.match(await p.locator('#list-v').innerText(), /Terminal Test Vuoti/); assert.doesNotMatch(await p.locator('#list-v').innerText(), /Porto Test Pieni/);
    await go(p, 'clitar'); for (const [k, v] of Object.entries({ cliente: 'Alfa Logistica', citta: 'Nola', indirizzo: 'Via Roma 1' })) await p.fill(`#sf [name=${k}]`, v); await click(p, '#s-save'); await p.waitForTimeout(300);
    for (const [k, v] of Object.entries({ cliente: 'Beta Trasporti', citta: 'Salerno', indirizzo: 'Via Mare 2' })) await p.fill(`#sf [name=${k}]`, v); await click(p, '#s-save'); await p.waitForTimeout(300);
    await p.fill('#q-cli', 'salerno'); assert.equal(await p.locator('tr[data-q]:visible').count(), 1); await p.fill('#q-cli', ''); assert.equal(await p.locator('tr[data-q]:visible').count(), 2);
    await click(p, '[data-site]'); await p.waitForTimeout(150); await p.fill('#sf [name=indirizzo]', 'Via Roma 99'); await click(p, '#s-save'); await p.waitForTimeout(300); assert.equal(await p.locator('tr[data-q]').count(), 2, 'nessun duplicato');
    await go(p, 'aut'); for (const [k, v] of Object.entries({ nome: 'Luca', cognome: 'Bianchi', targa: 'ab123cd' })) await p.fill(`#df [name=${k}]`, v); await p.selectOption('#df [name=semirimorchio]', 'si'); await click(p, '#d-add'); await p.waitForTimeout(300);
    assert.match(await p.locator('#list-d').innerText(), /Luca Bianchi[\s\S]*AB123CD[\s\S]*semirimorchio Sì/i);
    await p.evaluate(() => window.__lts.flush()); await ctx.close();
    ctx = await pw.chromium.launchPersistentContext(dir, { viewport: { width: 1366, height: 800 }, locale: 'it-IT', serviceWorkers: 'block' }); p = await ctx.newPage(); p.setDefaultTimeout(8000); await p.goto(url); await p.waitForSelector('#view h1'); await p.waitForFunction(() => window.__lts?.st().ready);
    await go(p, 'porti'); assert.match(await p.locator('#list-p').innerText(), /Porto Test Pieni/); await go(p, 'terminal'); assert.match(await p.locator('#list-v').innerText(), /Terminal Test Vuoti/);
    await go(p, 'clitar'); const t = await p.locator('main').innerText(); assert.match(t, /Alfa Logistica/); assert.match(t, /Beta Trasporti/);
    await go(p, 'aut'); assert.match(await p.locator('#list-d').innerText(), /Luca Bianchi[\s\S]*AB123CD/);
  } finally { await ctx.close(); }
});
