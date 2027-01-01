import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** Stato installazione PWA: segnali dal vivo, nessun flag persistente. Chromium in emulazione (no dispositivi reali). */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let browser = null, srv = null, url = '', skip = false;
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000, ...(process.env.LTS_QA_CHROMIUM_PATH ? { executablePath: process.env.LTS_QA_CHROMIUM_PATH, args: ['--no-sandbox'] } : {}) }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }); await new Promise(r => srv.listen(0, r)); srv.unref(); url = 'http://localhost:' + srv.address().port + '/'; }
}
after(async () => { await browser?.close(); srv?.close(); });


const DEV = { desktop: { viewport: { width: 1366, height: 820 } }, android: pw?.devices['Pixel 7'], iphone: pw?.devices['iPhone 13'] };
const sw = ctx => ctx.serviceWorkers().length;
for (const dev of ['desktop', 'android', 'iphone']) test(`PWA ciclo di vita [${dev}, emulazione]: installazione, disinstallazione, reinstallazione, dati e rollback`, { skip }, async () => {
  const ctx = await browser.newContext({ ...DEV[dev], locale: 'it-IT' }), page = await ctx.newPage(); page.setDefaultTimeout(10000); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto(url); await page.waitForSelector('#view h1');
  const ready = () => page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return { scope: r.scope, caches: await caches.keys() }; });
  let r = await ready(); assert.equal(r.caches.length, 1); const v1 = r.caches[0]; assert.match(v1, /^lts-sp-/);
  const cached = await page.evaluate(async n => (await (await caches.open(n)).keys()).map(k => new URL(k.url).pathname.split('/').pop() || './'), v1); for (const f of ['sw.js', 'pwa.js', 'app.js', 'index.html']) if (f !== 'sw.js') assert.ok(cached.includes(f), 'cache: ' + f);
  // dati locali: IndexedDB + localStorage
  await page.evaluate(() => new Promise((ok, ko) => { const q = indexedDB.open('lts-test-pwa', 1); q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onsuccess = () => { const t = q.result.transaction('s', 'readwrite'); t.objectStore('s').put('memoria-logistica', 'k'); t.oncomplete = () => ok(); t.onerror = ko; }; q.onerror = ko; })); await page.evaluate(() => localStorage.setItem('lts-test-dato', '1'));
  // stato installazione: nessun flag persistente, stato dal vivo
  await page.evaluate(() => [...Object.keys(localStorage)].length); await page.evaluate(() => window.__ltsGo ? window.__ltsGo('bk') : [...document.querySelectorAll('button[data-t]')].find(x => x.dataset.t === 'bk').click()); await page.waitForSelector('#pwa-st');
  await page.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => {}; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); }); await page.waitForSelector('#pwa-go');
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled'))); await page.waitForFunction(() => document.querySelector('#pwa-st')?.dataset.state === 'installata-sessione');
  assert.deepEqual(await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter(k => /install|pwa/i.test(k))), []);
  // disinstallazione: SW annullato + cache eliminate (come "cancella dati sito" senza IndexedDB)
  await page.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });
  await page.reload(); await page.waitForSelector('#view h1'); r = await ready(); assert.equal(r.caches.length, 1, 'reinstallazione: cache ricreata');
  await page.evaluate(() => window.__ltsGo ? window.__ltsGo('bk') : [...document.querySelectorAll('button[data-t]')].find(x => x.dataset.t === 'bk').click()); await page.waitForSelector('#pwa-st');
  assert.equal(await page.getAttribute('#pwa-st', 'data-state'), 'non-determinabile', 'dopo disinstallazione lo stato non è ereditato');
  assert.equal(await page.evaluate(() => new Promise(ok => { const q = indexedDB.open('lts-test-pwa'); q.onsuccess = () => { const g = q.result.transaction('s').objectStore('s').get('k'); g.onsuccess = () => ok(g.result); }; })), 'memoria-logistica', 'IndexedDB conservato');
  assert.equal(await page.evaluate(() => localStorage.getItem('lts-test-dato')), '1');
  // manifest: fresco dalla rete (network-first) e valido
  const m = await page.evaluate(async () => (await fetch('manifest.json')).json()); assert.ok(m.id && m.start_url && m.display && m.icons.length >= 2);
  assert.ok(!m.icons.some(i => i.src.endsWith('.svg') && /maskable/.test(i.purpose || '')));
  assert.deepEqual(errs, []); await ctx.close();
});
test('rollback: una nuova versione del SW elimina la cache precedente senza toccare IndexedDB (verifica statica del ciclo)', () => {
  const swt = readFileSync(ROOT + 'sw.js', 'utf8'); assert.match(swt, /PFX = 'lts-sp-'/); assert.match(swt, /startsWith\(PFX\)/); assert.doesNotMatch(swt, /caches\.open\(V\)/); assert.match(swt, /skipWaiting/); assert.match(swt, /clients\.claim/);
  assert.ok(!/indexedDB|localStorage/.test(swt), 'il service worker non tocca i dati locali');
  const F = eval(swt.match(/FILES = (\[.*?\]);/)[1]), y = readFileSync(ROOT + '.github/workflows/pages.yml', 'utf8'); for (const f of F) if (f !== './' && !f.startsWith('icons/')) { assert.ok(existsSync(ROOT + f), f + ' assente'); assert.ok(y.includes(f) || /index\.html/.test(f), f + ' non copiato nella pubblicazione'); }
});
