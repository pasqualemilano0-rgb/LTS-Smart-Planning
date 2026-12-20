import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { initPwa } from '../pwa.js';
/** Audit: manifest non memorizzato se risposta errata; ultima versione valida conservata; stato installazione rivalutato al ritorno in primo piano; dati locali intatti. */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const mkWin = () => { const l = {}, dl = {}; return { l, dl, matchMedia: () => ({ matches: false, addEventListener() {} }), navigator: { apps: [], getInstalledRelatedApps() { return Promise.resolve(this.apps); } }, addEventListener: (t, f) => (l[t] ||= []).push(f), document: { visibilityState: 'visible', addEventListener: (t, f) => (dl[t] ||= []).push(f) } }; };
test('PWA: ritorno in primo piano rivaluta lo stato (installata → rimossa e viceversa)', async () => {
  const w = mkWin(), seen = []; const p = initPwa(w, s => seen.push(s)); await new Promise(r => setTimeout(r, 5)); assert.equal(p.state(), 'non-determinabile');
  w.navigator.apps = [{ id: 'x' }]; w.dl.visibilitychange.forEach(f => f()); await new Promise(r => setTimeout(r, 5)); assert.equal(p.state(), 'installata-rilevata');
  w.navigator.apps = []; w.l.pageshow.forEach(f => f()); await new Promise(r => setTimeout(r, 5)); assert.equal(p.state(), 'non-determinabile');
  w.l.appinstalled.forEach(f => f()); assert.equal(p.state(), 'installata-sessione'); w.l.pageshow.forEach(f => f()); await new Promise(r => setTimeout(r, 5)); assert.equal(p.state(), 'non-determinabile');
});
let browser = null, srv = null, url = '', skip = false, modo = 'ok';
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; if (u.endsWith('/manifest.json') && modo !== 'ok') { if (modo === '404') { r.writeHead(404, { 'content-type': 'text/html' }); return r.end('<h1>non trovato</h1>'); } if (modo === '500') { r.writeHead(500); return r.end('err'); } r.writeHead(200, { 'content-type': 'application/json' }); return r.end('{rotto'); } const f = join(ROOT, normalize(u).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }).listen(0); url = `http://127.0.0.1:${srv.address().port}/`; }
}
after(async () => { await browser?.close(); srv?.close(); });
test('PWA: il service worker non memorizza un manifest errato e conserva l\'ultimo valido; dati locali intatti', { skip }, async () => {
  const ctx = await browser.newContext({ locale: 'it-IT' }), page = await ctx.newPage(); page.setDefaultTimeout(10000);
  await page.goto(url); await page.waitForSelector('#view h1'); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForSelector('#view h1');
  await page.evaluate(() => localStorage.setItem('prova-dati', '1'));
  const man = () => page.evaluate(async () => { const r = await fetch('manifest.json'); const c = await caches.match('manifest.json'); return { st: r.status, ok: r.ok, c: c ? await c.clone().json().then(j => !!j.start_url, () => 'rotto') : null }; });
  assert.deepEqual(await man(), { st: 200, ok: true, c: true });
  for (const m of ['404', '500', 'rotto']) { modo = m; const r = await man(); assert.equal(r.c, true, 'cache manifest dopo ' + m); }
  modo = 'ok'; assert.deepEqual(await man(), { st: 200, ok: true, c: true });
  assert.equal(await page.evaluate(() => localStorage.getItem('prova-dati')), '1'); await ctx.close();
});
