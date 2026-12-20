import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** Container in attesa: programmazione IMPORT/EXPORT senza numero, DA RITIRARE, associazione successiva (Chromium: PC, Android, iPhone in emulazione). */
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
const flow = async (T, { dir = 'carico', mode = 'diretto', cliente = 'Cliente Prova', fill = true, data = '5/1/2027', sigillo = 'SL123456' } = {}) => {
  const p = T.page; await T.nuovo(); await p.click(`.dir.${dir === 'carico' ? 'ex' : 'im'}`); await p.click(`[data-mode=${mode}]`); await T.next();
  await T.site(cliente, 'Nola', 'Via Roma 1'); assert.equal(await p.inputValue('#tf [name=cliente]'), cliente); await T.next();
  await p.fill('#tf [name=dataIt]', data); await p.fill('#tf [name=ora]', '14:30'); await p.dispatchEvent('#tf [name=ora]', 'change'); await T.next();
  await p.fill('#tf [name=compagnia]', 'MSC'); await p.selectOption('#tf [name=formato]', '40'); if (dir === 'carico') await p.fill('#tf [name=booking]', 'BK123'); await p.fill('#tf [name=sigillo]', sigillo); await T.next();
  if (fill) { await T.pick('ritiro'); if (mode !== 'sgancio') await T.pick('riconsegna'); }
  await T.next();
};
for (const dev of ['desktop', 'android', 'iphone']) for (const dir of ['scarico', 'carico']) {
  test(`UI pending [${dev}] ${dir === 'carico' ? 'EXPORT' : 'IMPORT'}: senza numero DA RITIRARE, gate, associazione senza duplicati`, { skip }, async () => {
    const T = await open(dev, dev === 'iphone' ? 'dark' : 'light'); try {
      const p = T.page; await flow(T, { dir, mode: 'diretto' });
      await p.click('#add'); await p.waitForTimeout(300); assert.match(await T.text(), /Viaggio V0001 salvato/);
      await T.go('viaggi'); await p.waitForSelector('.vc');
      assert.equal(await p.locator('.vc').count(), 1);
      assert.equal(await p.locator('.vc [data-cphase=da_ritirare]').innerText(), 'DA RITIRARE');
      if (dir === 'scarico') assert.match(await p.locator('.vc .vst').innerText(), /Da ritirare/i);
      await p.click('.vc [data-tg]');
      await p.click('.vc [data-act=next]'); await p.waitForTimeout(150);
      if (dir === 'scarico') { assert.match(await T.text(), /Numero container obbligatorio/); assert.equal(await p.locator('.vc [data-cphase=da_ritirare]').count(), 1); }
      if (dir === 'carico') { await p.click('.vc [data-act=next]'); await p.waitForTimeout(150); assert.match(await T.text(), /Numero container obbligatorio/); }
      await p.click('.vc [data-tg]').catch(() => {}); if (!(await p.locator('.vc.open').count())) await p.click('.vc [data-tg]');
      await p.fill('.vc [data-assoc] [name=num]', 'ABCD1234567'); await p.click('.vc [data-assoc] button'); await p.waitForTimeout(100);
      assert.match(await p.locator('.vc [data-aerr]').innerText(), /cifra di controllo|formato/);
      await p.fill('.vc [data-assoc] [name=num]', 'CSQU3054383'); await p.click('.vc [data-assoc] button'); await p.waitForTimeout(250);
      assert.equal(await p.locator('.vc').count(), 1, 'stesso viaggio, nessun duplicato');
      assert.equal(await p.locator('.vc [data-cphase]').first().getAttribute('data-cphase'), dir === 'scarico' ? 'programmato' : 'ritirato');
      assert.match(await T.text(), /CSQU3054383/); assert.equal(await p.locator('.vc [data-assoc]').count(), 0);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nessun overflow orizzontale');
      assert.deepEqual(T.errs, []);
    } finally { await T.close(); }
  });
}
