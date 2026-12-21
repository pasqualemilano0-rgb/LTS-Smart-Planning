import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync, mkdtempSync, cpSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { togliDebug, costruisci, filesDi, sha256 } from '../scripts/build60.mjs';
/** V6.0 Update Manager: pacchetto costruito con integrità SHA-256 e senza funzioni di debug; 100 cicli di aggiornamento PWA (validi, manomessi, incompleti, con integrità errata) senza perdita di dati e con funzionamento offline. */
const ROOT = new URL('..', import.meta.url).pathname, R = f => readFileSync(ROOT + f, 'utf8'), pw = (() => { try { return createRequire(import.meta.url)('playwright'); } catch { return null; } })();
const yml = R('.github/workflows/pages.yml'), cmd = yml.match(/run: (mkdir _site[^\n]+)/)[1];
const tmp = mkdtempSync(join(tmpdir(), 'up60-')); cpSync(ROOT, tmp, { recursive: true, filter: s => !/\/(node_modules|\.git|docs|tests|prototipi|supabase)(\/|$)/.test(s.slice(ROOT.length - 1)) }); execSync(cmd, { cwd: tmp, shell: '/bin/bash' });
const SITE = join(tmp, '_site'); const integ = costruisci(SITE);

test('pacchetto: pages.yml esegue la costruzione; integrity.json copre ogni file del precache con SHA-256 corretto; nessuna funzione di debug pubblicata', () => {
  assert.match(yml, /node scripts\/build60\.mjs _site/);
  const files = filesDi(R('sw.js')).filter(f => f !== 'sw.js'); assert.equal(Object.keys(integ.files).length, new Set(files.map(f => (f === './' ? 'index.html' : f))).size);
  for (const f of files) { const n = f === './' ? 'index.html' : f; assert.equal(integ.files[n], sha256(readFileSync(join(SITE, n))), n); }
  assert.doesNotMatch(readFileSync(join(SITE, 'app.js'), 'utf8'), /__lts|__ltsGo|<debug>/); assert.match(R('app.js'), /<debug>[\s\S]*__lts[\s\S]*<\/debug>/);
  assert.equal(togliDebug('a\n// <debug>\nx\n// </debug>\nb\n'), 'a\nb\n');
});
test('pacchetto: un file alterato dopo la costruzione non corrisponde più a integrity.json', () => {
  const m = JSON.parse(readFileSync(join(SITE, 'integrity.json'), 'utf8')); assert.notEqual(sha256(Buffer.concat([readFileSync(join(SITE, 'app.js')), Buffer.from('//x')])), m.files['app.js']);
});

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let browser = null, srv = null, url = '', mod = {}, rev = 0, skip = pw ? false : 'playwright assente';
before(async () => {
  if (!pw) return; try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; return; }
  srv = http.createServer((q, r) => { const u = q.url.split('?')[0], n = u === '/' ? 'index.html' : u.slice(1);
    if (n in mod) { if (mod[n] === null) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[extname(n)] || 'text/plain' }); return r.end(mod[n]); }
    if (n === 'sw.js') { r.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); return r.end(readFileSync(join(SITE, 'sw.js'), 'utf8') + `\n// rev ${rev}`); }
    const f = join(SITE, n); if (!existsSync(f) || f === SITE) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); r.end(readFileSync(f)); });
  await new Promise(res => srv.listen(0, '127.0.0.1', res)); url = `http://127.0.0.1:${srv.address().port}/`;
});
after(async () => { await browser?.close(); srv?.close(); rmSync(tmp, { recursive: true, force: true }); });
const base = () => JSON.parse(readFileSync(join(SITE, 'integrity.json'), 'utf8')), app0 = readFileSync(join(SITE, 'app.js'), 'utf8');
const nuovoApp = i => app0 + `\n// ciclo ${i}\n`, integrDi = (app, extra = {}) => JSON.stringify({ ...base(), files: { ...base().files, 'app.js': sha256(Buffer.from(app)), ...extra } });

async function apri() {
  const ctx = await browser.newContext({ locale: 'it-IT' }), page = await ctx.newPage(); page.setDefaultTimeout(10000); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto(url); await page.waitForSelector('#view h1'); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForSelector('#view h1');
  await page.evaluate(() => new Promise((res, rej) => { const r = indexedDB.open('lts-sp-core', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put({ ok: 1 }, 'x:prova-update'); t.oncomplete = () => { r.result.close(); res(); }; t.onerror = () => rej(t.error); }; r.onerror = () => rej(r.error); }));
  const chiavi = () => page.evaluate(async () => (await caches.keys()).sort());
  const upd = () => page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); const w = r.installing || r.waiting; if (!w) return 'nessun-cambio'; return new Promise(res => { if (w.state === 'activated' || w.state === 'redundant') return res(w.state); w.addEventListener('statechange', () => { if (w.state === 'activated' || w.state === 'redundant') res(w.state); }); }); });
  const dato = () => page.evaluate(() => new Promise((res, rej) => { const r = indexedDB.open('lts-sp-core', 1); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get('x:prova-update'); q.onsuccess = () => { r.result.close(); res(q.result); }; }; r.onerror = () => rej(r.error); }));
  const appCache = () => page.evaluate(async () => { for (const k of await caches.keys()) { const r = await (await caches.open(k)).match('app.js'); if (r) return (await r.text()).match(/\/\/ ciclo (\d+)/)?.[1] ?? '0'; } return null; });
  const offline = async () => { await ctx.setOffline(true); await page.reload(); await page.waitForSelector('#view h1'); await ctx.setOffline(false); };
  return { ctx, page, chiavi, upd, dato, appCache, offline, errs };
}
const T = (nome, f, t = 120000) => test(nome, { timeout: t }, async c => { if (skip || !browser) return c.skip(skip || 'Chromium assente'); return f(c); });

T('aggiornamento valido: integrità verificata, una sola cache, dati intatti, offline', async () => {
  const h = await apri(); mod = {}; rev++; const app = nuovoApp(1); mod['app.js'] = app; mod['integrity.json'] = integrDi(app);
  assert.equal(await h.upd(), 'activated'); assert.equal((await h.chiavi()).length, 1); assert.equal(await h.appCache(), '1'); assert.deepEqual(await h.dato(), { ok: 1 }); await h.offline(); assert.deepEqual(h.errs, []); mod = {}; await h.ctx.close();
});
T('reinstallazione (service worker annullato e cache eliminate): l’app riparte, i dati di lavoro in IndexedDB sono intatti', async () => {
  const h = await apri(); mod = {}; await h.page.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });
  assert.deepEqual(await h.chiavi(), []); await h.page.reload(); await h.page.waitForSelector('#view h1'); await h.page.evaluate(() => navigator.serviceWorker.ready); await h.page.reload(); await h.page.waitForSelector('#view h1');
  assert.equal((await h.chiavi()).length, 1, 'cache reinstallata'); assert.deepEqual(await h.dato(), { ok: 1 }); await h.offline(); assert.deepEqual(h.errs, []); await h.ctx.close();
});
T('file manomesso (SHA-256 diverso): installazione rifiutata, cache e versione precedenti intatte', async () => {
  const h = await apri(); const prima = await h.chiavi(); mod = {}; rev++; mod['app.js'] = nuovoApp(7); // integrity.json resta quello originale
  assert.equal(await h.upd(), 'redundant'); assert.deepEqual(await h.chiavi(), prima); assert.equal(await h.appCache(), '0'); await h.offline(); mod = {}; await h.ctx.close();
});
T('integrity.json con hash errato, file mancante o struttura non valida: installazione rifiutata', async () => {
  const h = await apri(); const prima = await h.chiavi(); const casi = { 'hash errato': { 'integrity.json': JSON.stringify({ ...base(), files: { ...base().files, 'styles.css': '0'.repeat(64) } }) }, 'voce mancante': { 'integrity.json': JSON.stringify({ ...base(), files: Object.fromEntries(Object.entries(base().files).filter(([k]) => k !== 'lavoro.js')) }) }, 'file 404': { 'lavoro.js': null }, 'v diverso': { 'integrity.json': JSON.stringify({ ...base(), v: 2 }) }, 'files non oggetto': { 'integrity.json': JSON.stringify({ v: 1, files: [] }) } };
  for (const [n, m] of Object.entries(casi)) { mod = m; rev++; assert.equal(await h.upd(), 'redundant', n); assert.deepEqual(await h.chiavi(), prima, n); }
  mod = {}; await h.offline(); await h.ctx.close();
});
T('100 cicli di aggiornamento (validi, manomessi, con integrità errata, file mancanti, sviluppo senza integrity.json): invarianti a ogni ciclo — mai senza cache, una sola cache dopo il successo, nessuna cache nuova dopo il rifiuto, dati intatti; offline ogni 10 cicli', async () => {
  const h = await apri(); let valida = '0', n = { ok: 0, rifiutati: 0 };
  for (let i = 1; i <= 100; i++) {
    const tipo = ['valido', 'manomesso', 'hash-errato', 'file-mancante', 'sviluppo', 'valido'][i % 6], prima = await h.chiavi(); rev++; mod = {}; const app = nuovoApp(i);
    if (tipo === 'valido') { mod['app.js'] = app; mod['integrity.json'] = integrDi(app); } else if (tipo === 'manomesso') mod['app.js'] = app; else if (tipo === 'hash-errato') { mod['app.js'] = app; mod['integrity.json'] = integrDi(app, { 'app.js': 'f'.repeat(64) }); } else if (tipo === 'file-mancante') mod['v47.js'] = null; else { mod['app.js'] = app; mod['integrity.json'] = '<html>non è json</html>'; }
    const e = await h.upd(), k = await h.chiavi(), ok = tipo === 'valido' || tipo === 'sviluppo';
    assert.equal(e, ok ? 'activated' : 'redundant', `ciclo ${i} ${tipo}`); assert.ok(k.length >= 1, 'mai senza cache');
    if (ok) { assert.equal(k.length, 1, `ciclo ${i}: una sola cache`); valida = String(i); n.ok++; } else { assert.deepEqual(k, prima, `ciclo ${i}: cache invariate dopo il rifiuto`); n.rifiutati++; }
    assert.equal(await h.appCache(), valida, `ciclo ${i}: contenuto della cache`); assert.deepEqual(await h.dato(), { ok: 1 }, `ciclo ${i}: dati intatti`);
    if (i % 10 === 0) await h.offline();
  }
  assert.equal(n.ok + n.rifiutati, 100); assert.ok(n.ok >= 45 && n.rifiutati >= 45); assert.deepEqual(h.errs, []); mod = {}; await h.ctx.close();
}, 600000);
test('service worker (esecuzione isolata): fuori da localhost integrity.json è obbligatorio e ogni file deve coincidere; in sviluppo (localhost) può mancare ma un file manomesso è sempre rifiutato', async () => {
  const sw = readFileSync(join(SITE, 'sw.js'), 'utf8'), files = filesDi(sw);
  const installa = async (host, { senzaIntegrita = false, manomesso = null, file404 = null, integrita = null } = {}) => {
    const cache = new Map(), listeners = {}, net = async req => { const u = new URL(req.url).pathname.slice(1) || 'index.html', n = u;
      if (n === 'integrity.json') return senzaIntegrita ? { ok: false, status: 404, type: 'basic', headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0), json: async () => { throw new Error('x'); }, clone() { return this; } } : { ok: true, status: 200, type: 'basic', headers: new Headers({ 'content-type': 'application/json' }), json: async () => integrita ?? JSON.parse(readFileSync(join(SITE, 'integrity.json'), 'utf8')), clone() { return this; } };
      if (n === file404) return { ok: false, status: 404, type: 'basic', headers: new Headers() };
      let body = readFileSync(join(SITE, n === '' ? 'index.html' : n)); if (n === manomesso) body = Buffer.concat([body, Buffer.from(' ')]);
      return { ok: true, status: 200, type: 'basic', statusText: 'OK', headers: new Headers({ 'content-type': n.endsWith('.json') ? 'application/json' : 'text/plain' }), arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength), clone() { return this; } }; };
    const caches = { keys: async () => [...cache.keys()], open: async n => { const m = cache.get(n) ?? cache.set(n, new Map()).get(n); return { put: async (k, r) => { m.set(String(k), r); }, match: async k => m.get(String(k)) }; }, delete: async n => cache.delete(n), match: async () => undefined };
    const self = { addEventListener: (t, f) => { listeners[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} } }; const ctx = { self, location: { hostname: host, origin: 'http://' + host }, caches, fetch: net, crypto: globalThis.crypto, Request: class { constructor(u, o) { this.url = new URL(u, 'http://' + host + '/').href; Object.assign(this, o); } }, Response, URL, Headers, Promise, JSON, Array, Object, Date, Math, Error, Set, Uint8Array, String };
    (await import('node:vm')).runInNewContext(sw, ctx); let p; listeners.install({ waitUntil: x => { p = x; } });
    try { await p; return { ok: true, caches: cache.size }; } catch (e) { return { ok: false, err: e.message, caches: cache.size }; } };
  const r1 = await installa('app.example'); assert.deepEqual([r1.ok, r1.caches], [true, 1], JSON.stringify(r1));
  const r2 = await installa('app.example', { senzaIntegrita: true }); assert.deepEqual([r2.ok, r2.caches], [false, 0]); assert.match(r2.err, /integrity\.json assente/);
  const r3 = await installa('localhost', { senzaIntegrita: true }); assert.equal(r3.ok, true, 'sviluppo senza integrity.json');
  for (const h of ['app.example', 'localhost']) for (const f of ['app.js', 'lavoro.js', 'index.html', 'core60.mjs']) { const r = await installa(h, { manomesso: f }); assert.deepEqual([r.ok, r.caches], [false, 0], h + ' ' + f); assert.match(r.err, /integrità non verificata/); }
  const r4 = await installa('app.example', { file404: 'lavoro.js' }); assert.equal(r4.ok, false); const r5 = await installa('app.example', { integrita: { v: 1, files: [] } }); assert.match(r5.err, /non valido/);
  assert.ok(files.length > 50);
});
