import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, cpSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { execSync } from 'node:child_process';
/** Audit: il pacchetto realmente pubblicato (comando di pages.yml) contiene ogni modulo raggiungibile da index.html e ogni file è nel precache del service worker. */
const R = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ROOT = new URL('..', import.meta.url).pathname;
const closure = () => { const seen = new Set(), q = ['index.html']; for (const m of R('index.html').matchAll(/(?:src|href)="\.?\/?([^"#:]+\.(?:js|mjs|css))"/g)) q.push(m[1]);
  while (q.length) { const f = q.pop(); if (seen.has(f) || !existsSync(ROOT + f)) continue; seen.add(f); if (/\.(m?js)$/.test(f)) for (const m of R(f).matchAll(/(?:from\s+|import\s*\()\s*['"](\.\/[^'"]+)['"]/g)) q.push(resolve('/', dirname(f), m[1]).slice(1)); } return [...seen]; };
const pagesCmd = () => R('.github/workflows/pages.yml').match(/run: (mkdir _site[^\n]+)/)[1] + ' && node scripts/build60.mjs _site';
test('pacchetto Pages: ogni modulo raggiungibile è copiato da pages.yml (costruzione reale in cartella temporanea)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'pg-')); try { cpSync(ROOT, tmp, { recursive: true, filter: s => !/node_modules|\.git(\/|$)/.test(s) }); execSync(pagesCmd(), { cwd: tmp, shell: '/bin/bash' });
    const mancanti = closure().filter(f => !existsSync(join(tmp, '_site', f))); assert.deepEqual(mancanti, []); } finally { rmSync(tmp, { recursive: true, force: true }); }
});
test('precache del service worker: contiene tutti i moduli raggiungibili', () => {
  const files = [...R('sw.js').match(/const FILES = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]); assert.deepEqual(closure().filter(f => !files.includes(f)), []);
  for (const f of files) if (f !== './') assert.ok(existsSync(ROOT + f), f);
});
import http from 'node:http';
import { createRequire } from 'node:module';
import { extname } from 'node:path';
const pw = (() => { try { return createRequire(import.meta.url)('playwright'); } catch { return null; } })();
test('pacchetto Pages in Chromium: la Home si renderizza, nessuna risorsa 404 (servito il solo _site costruito)', { skip: !pw && 'playwright assente' }, async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'pg-')); cpSync(ROOT, tmp, { recursive: true, filter: s => !/node_modules|\.git(\/|$)/.test(s) }); execSync(pagesCmd(), { cwd: tmp, shell: '/bin/bash' });
  const M = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' }, site = join(tmp, '_site');
  const srv = http.createServer((q, r) => { const u = q.url.split('?')[0], f = join(site, u === '/' ? 'index.html' : u); if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': M[extname(f)] || 'application/octet-stream' }); r.end(readFileSync(f)); }).listen(0);
  let b; try { b = await pw.chromium.launch({ timeout: 15000 }); } catch { srv.close(); return; }
  try { const ctx = await b.newContext({ serviceWorkers: 'block' }), p = await ctx.newPage(), bad = [], errs = []; p.on('response', r => { if (r.status() >= 400) bad.push(r.url()); }); p.on('pageerror', e => errs.push(e.message));
    await p.goto(`http://127.0.0.1:${srv.address().port}/`); await p.waitForSelector('#view h1', { timeout: 8000 }); assert.deepEqual(bad, []); assert.deepEqual(errs, []); } finally { await b.close(); srv.close(); rmSync(tmp, { recursive: true, force: true }); }
});
test('pacchetto Pages congiunto con service worker: installazione e precache completi, manifest valido, avvio offline', { skip: !pw && 'playwright assente' }, async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'pg-')); cpSync(ROOT, tmp, { recursive: true, filter: s => !/node_modules|\.git(\/|$)/.test(s) }); execSync(pagesCmd(), { cwd: tmp, shell: '/bin/bash' });
  const M = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' }, site = join(tmp, '_site');
  const srv = http.createServer((q, r) => { const u = q.url.split('?')[0], f = join(site, u === '/' ? 'index.html' : u); if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': M[extname(f)] || 'application/octet-stream' }); r.end(readFileSync(f)); }).listen(0);
  let b; try { b = await pw.chromium.launch({ timeout: 15000 }); } catch { srv.close(); return; }
  try { const ctx = await b.newContext({ serviceWorkers: 'allow' }), p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(10000);
    await p.goto(`http://127.0.0.1:${srv.address().port}/`); await p.waitForSelector('#view h1'); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForSelector('#view h1');
    const files = [...R('sw.js').match(/const FILES = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
    const r = await p.evaluate(async fl => { const k = await caches.keys(), c = await caches.open(k[0]), mancanti = []; for (const f of fl) if (!(await c.match(f))) mancanti.push(f); const m = await (await c.match('manifest.json')).json(); return { n: k.length, mancanti, ok: !!m.start_url && Array.isArray(m.icons) }; }, files);
    assert.deepEqual(r, { n: 1, mancanti: [], ok: true });
    await ctx.setOffline(true); await p.reload(); await p.waitForSelector('#view h1');
    // Il logo deve essere decodificato dalla cache reale, senza rete o mock della risorsa.
    await p.waitForFunction(() => { const logo = document.querySelector('img.brand-logo'); return logo?.complete && logo.naturalWidth > 0; });
    assert.deepEqual(errs, []); } finally { await b.close(); srv.close(); rmSync(tmp, { recursive: true, force: true }); }
});
