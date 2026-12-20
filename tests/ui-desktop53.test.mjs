import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** Interfaccia desktop V5.3: risoluzioni, intestazioni fisse, menu comprimibile, dashboard, mobile invariato (Chromium in emulazione). */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let browser = null, srv = null, url = '', skip = false;
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }); await new Promise(r => srv.listen(0, r)); srv.unref(); url = 'http://localhost:' + srv.address().port + '/'; }
}
after(async () => { await browser?.close(); srv?.close(); });
const DEV = { desktop: { viewport: { width: 1366, height: 820 } }, android: pw?.devices['Pixel 7'], iphone: pw?.devices['iPhone 13'] };
const RES = [[1280, 720], [1366, 768], [1600, 900], [1920, 1080]];
const ctxOf = async (opz = {}) => { const ctx = await browser.newContext({ locale: 'it-IT', serviceWorkers: 'block', ...opz }), p = await ctx.newPage(); p.setDefaultTimeout(8000); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.goto(url); await p.waitForSelector('#view h1'); return { ctx, p }; };
const go = async (p, t) => { await p.evaluate(t => window.__ltsGo(t), t); await p.waitForTimeout(150); };
for (const [w, h] of RES) test(`UI desktop ${w}×${h}: nessun overflow, logo, menu a sette voci, intestazioni fisse`, { skip }, async () => {
  const { ctx, p } = await ctxOf({ viewport: { width: w, height: h } }); try {
    for (const t of ['dash', 'viaggi', 'turni', 'compensi', 'appren']) { await go(p, t); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'overflow orizzontale in ' + t); }
    const m = await p.evaluate(() => ({ logo: !!document.querySelector('.top img.brand-logo[src*="smart-planning-logo"]'), prim: document.querySelectorAll('#tabs > button').length, alt: document.querySelectorAll('#tabs details.alt .sec').length, fs: parseFloat(getComputedStyle(document.querySelector('main')).fontSize), mw: document.querySelector('main').getBoundingClientRect().width, nw: document.querySelector('#tabs').getBoundingClientRect().width }));
    assert.ok(m.logo); assert.equal(m.prim + 1 + 0, 5); assert.equal(m.alt, 7); assert.ok(m.fs >= 15); assert.ok(m.mw >= w - m.nw - 4, 'main usa tutta la larghezza: ' + m.mw);
    await go(p, 'appren'); await p.evaluate(() => { const c = document.querySelector('.tw'); document.querySelector('#view').insertAdjacentHTML('beforeend', '<div class="tw" id="tt"><table><thead><tr><th>A</th></tr></thead><tbody>' + '<tr><td>x</td></tr>'.repeat(200) + '</tbody></table></div>'); });
    const sticky = await p.evaluate(() => { const t = document.querySelector('#tt'); t.scrollTop = 600; const th = t.querySelector('th'), r = th.getBoundingClientRect(), c = t.getBoundingClientRect(); return { pos: getComputedStyle(th).position, d: Math.abs(r.top - c.top), sc: t.scrollTop > 0 }; });
    assert.equal(sticky.pos, 'sticky'); assert.ok(sticky.sc && sticky.d < 2, 'intestazione fissa durante lo scorrimento');
    assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
test('UI desktop: menu comprimibile e Home a due colonne', { skip }, async () => {
  const { ctx, p } = await ctxOf({ viewport: { width: 1366, height: 768 } }); try {
    const nav = () => p.evaluate(() => Math.round(document.querySelector('#tabs').getBoundingClientRect().width));
    const w0 = await nav(); await p.click('#navtoggle'); await p.waitForTimeout(100); const w1 = await nav();
    assert.ok(w1 < w0 / 2, `compresso ${w1} < ${w0}`); assert.equal(await p.getAttribute('#navtoggle', 'aria-expanded'), 'false'); assert.equal(await p.evaluate(() => document.querySelectorAll('#tabs button[data-t]').length > 0), true);
    await p.click('#navtoggle'); assert.equal(await nav(), w0);
    await go(p, 'dash'); const c = await p.evaluate(() => { const a = document.querySelector('#view > h3.l')?.getBoundingClientRect(), b = document.querySelector('#torre-home')?.getBoundingClientRect(); return a && b && { sx: a.left < b.left, w: b.width }; });
    assert.ok(c?.sx && c.w > 250, 'dashboard a due colonne');
  } finally { await ctx.close(); }
});
for (const d of ['android', 'iphone']) test(`UI desktop: ${d} invariato (nessun pulsante menu desktop, nessun overflow)`, { skip }, async () => {
  const { ctx, p } = await ctxOf(DEV[d]); try {
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('#navtoggle')).display), 'none');
    for (const t of ['dash', 'viaggi', 'turni']) { await go(p, t); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'overflow in ' + t); }
    assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
