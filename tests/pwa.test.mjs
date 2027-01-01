import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { installState, initPwa } from '../pwa.js';
/** Stato installazione PWA: segnali dal vivo, nessun flag persistente. Chromium in emulazione (no dispositivi reali). */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let browser = null, srv = null, url = '', skip = false;
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000, ...(process.env.LTS_QA_CHROMIUM_PATH ? { executablePath: process.env.LTS_QA_CHROMIUM_PATH, args: ['--no-sandbox'] } : {}) }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }); await new Promise(r => srv.listen(0, r)); srv.unref(); url = 'http://localhost:' + srv.address().port + '/'; }
}
after(async () => { await browser?.close(); srv?.close(); });

test('installState: priorità e ritorno a non-determinabile dopo disinstallazione', () => {
  assert.equal(installState({ standalone: true, deferred: true }), 'in-esecuzione');
  assert.equal(installState({ iosStandalone: true }), 'in-esecuzione');
  assert.equal(installState({ installedEvt: true }), 'installata-sessione');
  assert.equal(installState({ related: true }), 'installata-rilevata');
  assert.equal(installState({ deferred: true }), 'installabile');
  assert.equal(installState({}), 'non-determinabile');
});

test('initPwa: eventi sintetici, nessuno storage', async () => {
  const L = {}, win = { addEventListener: (k, f) => (L[k] = f), matchMedia: () => ({ matches: false, addEventListener() {} }), navigator: {} };
  const seen = []; const p = initPwa(win, s => seen.push(s));
  assert.equal(p.state(), 'non-determinabile');
  let prompted = 0; L.beforeinstallprompt({ preventDefault() {}, prompt() { prompted++; }, userChoice: Promise.resolve({ outcome: 'accepted' }) });
  assert.equal(p.state(), 'installabile');
  assert.equal(await p.install(), 'accepted'); assert.equal(prompted, 1);
  assert.equal(p.state(), 'non-determinabile');
  L.appinstalled(); assert.equal(p.state(), 'installata-sessione');
  L.beforeinstallprompt({ preventDefault() {}, prompt() {} }); assert.equal(p.state(), 'installabile', 'dopo disinstallazione il prompt riporta installabile');
});

test('manifest e service worker', () => {
  const m = JSON.parse(readFileSync(ROOT + 'manifest.json', 'utf8'));
  assert.ok(m.id); assert.ok(!m.icons.some(i => i.src.endsWith('.svg') && /maskable/.test(i.purpose || '')));
  const sw = readFileSync(ROOT + 'sw.js', 'utf8'); assert.match(sw, /manifest\.json/); assert.match(sw, /pwa\.js/);
});

test('UI: stato dal vivo, nessun flag persistente, dati locali conservati', { skip }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 }, serviceWorkers: 'block' }), page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto(url); await page.waitForSelector('#view h1');
  const gotoBk = () => page.evaluate(() => (window.__ltsGo ? window.__ltsGo('bk') : [...document.querySelectorAll('button[data-t]')].find(x => x.dataset.t === 'bk').click()));
  await gotoBk(); await page.waitForSelector('#pwa-st');
  assert.equal(await page.getAttribute('#pwa-st', 'data-state'), 'non-determinabile');
  await page.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => {}; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); window.dispatchEvent(e); });
  await page.waitForSelector('#pwa-go');
  assert.equal(await page.getAttribute('#pwa-st', 'data-state'), 'installabile');
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await page.waitForFunction(() => document.querySelector('#pwa-st')?.dataset.state === 'installata-sessione');
  const flags = await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter(k => /install|pwa/i.test(k)));
  assert.deepEqual(flags, [], 'nessun flag persistente di installazione');
  await page.evaluate(() => localStorage.setItem('lts-test-dato', '1'));
  await page.reload(); await page.waitForSelector('#view h1'); await gotoBk(); await page.waitForSelector('#pwa-st');
  assert.equal(await page.getAttribute('#pwa-st', 'data-state'), 'non-determinabile', 'dopo ricarica/disinstallazione lo stato non è ereditato');
  assert.equal(await page.evaluate(() => localStorage.getItem('lts-test-dato')), '1', 'dati locali conservati');
  assert.deepEqual(errs, []); await ctx.close();
});

test('UI: standalone rilevato da display-mode', { skip }, async () => {
  const ctx = await browser.newContext({ serviceWorkers: 'block' }), page = await ctx.newPage(); page.setDefaultTimeout(8000);
  await page.addInitScript(() => { const o = window.matchMedia.bind(window); window.matchMedia = q => /display-mode: standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : o(q); });
  await page.goto(url); await page.waitForSelector('#view h1');
  await page.evaluate(() => (window.__ltsGo ? window.__ltsGo('bk') : [...document.querySelectorAll('button[data-t]')].find(x => x.dataset.t === 'bk').click()));
  await page.waitForSelector('#pwa-st'); assert.equal(await page.getAttribute('#pwa-st', 'data-state'), 'in-esecuzione'); await ctx.close();
});
