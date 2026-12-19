import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** V4.9: sincronizzazione LTS in Chromium (desktop, Android e iPhone in emulazione; WebKit non disponibile). */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let browser = null, srv = null, url = '', skip = false;
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }); await new Promise(r => srv.listen(0, r)); srv.unref(); url = 'http://localhost:' + srv.address().port + '/'; }
}
after(async () => { await browser?.close(); srv?.close(); });
const DEV = { desktop: { viewport: { width: 1366, height: 820 } }, android: pw?.devices['Pixel 7'], iphone: pw?.devices['iPhone 13'] };
async function open(dev, scheme = 'light') {
  const ctx = await browser.newContext({ ...DEV[dev], locale: 'it-IT', colorScheme: scheme, serviceWorkers: 'block' }), page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.goto(url); await page.waitForSelector('#view h1');
  const T = { page, errs, close: () => ctx.close(),
    click: sel => page.evaluate(s => document.querySelector(s).click(), sel),
    nuovo: async () => { await T.click('#newbtn'); await page.waitForSelector('#tf'); },
    go: async t => { await page.evaluate(t => [...document.querySelectorAll('#subtabs [data-t],#tabs [data-t],#more [data-t]')].find(x => x.dataset.t === t).click(), t); await page.waitForTimeout(150); },
    next: async () => { await page.click('#vnext'); },
    step: async s => { await page.click(`.stp [data-go=${s}]`); },
    text: () => page.locator('main').innerText(),
    pick: async n => { const v = await page.$$eval(`#tf [name=${n}] option`, os => os.filter(o => o.value).map(o => o.value)); assert.ok(v.length, 'nessuna opzione per ' + n); await page.selectOption(`#tf [name=${n}]`, v[0]); return v[0]; },
    site: async (cli, citta, ind) => { await page.click('#ns-open'); await page.fill('#ns-c', cli); await page.fill('#ns-t', citta); await page.fill('#ns-a', ind); await page.click('#ns-save'); await page.waitForTimeout(250); } };
  return T;
}
for (const dev of ['desktop', 'android', 'iphone']) test('V5.0 UI ' + dev + ': Sincronizza ora, indicatori e endpoint preconfigurati e attesa di Authenticator', { skip }, async () => {
  const T = await open(dev, dev === 'iphone' ? 'dark' : 'light'); await T.go('lts'); const p = T.page;
  assert.equal(await p.locator('#l-sync').innerText(), 'Sincronizza ora'); assert.ok(await p.locator('#l-sync').isDisabled(), 'disattivo senza accesso');
  assert.equal(await p.locator('#l-per').inputValue(), '0'); assert.ok(await p.locator('#l-per').isDisabled());
  assert.equal(await p.locator('#s-ult').innerText(), 'mai'); assert.match(await p.locator('#s-stato').innerText(), /non connesso/);
  assert.equal(await p.locator('#l-signin input').count(), 2);
  assert.equal(await p.locator('.lts-endpoints li').count(), 4);
  assert.equal(await p.locator('#cfg').count(), 0);
  assert.match(await p.locator('#sync').innerText(), /since\/etag\/cursore/); assert.deepEqual(T.errs, []);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nessun overflow orizzontale');
  await T.close();
});
