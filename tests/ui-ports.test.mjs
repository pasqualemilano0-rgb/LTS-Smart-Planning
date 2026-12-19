import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** Porti e terminal: programmazione IMPORT/EXPORT senza numero, DA RITIRARE, associazione successiva (Chromium: PC, Android, iPhone in emulazione). */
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
for (const dev of ['desktop', 'android', 'iphone']) test(`UI porti [${dev}]: Napoli di riferimento, CONATECO/TFG, filtro terminal, DA RITIRARE, apertura/chiusura separate`, { skip }, async () => {
  const T = await open(dev, dev === 'iphone' ? 'dark' : 'light'); try {
    const p = T.page; await T.nuovo(); await p.click('.dir.im'); await p.click('[data-mode=diretto]'); await T.next();
    await T.site('Cliente Prova', 'Nola', 'Via Roma 1'); await T.next();
    await p.fill('#tf [name=dataIt]', '5/1/2027'); await p.fill('#tf [name=ora]', '14:30'); await p.dispatchEvent('#tf [name=ora]', 'change'); await T.next();
    assert.equal(await p.locator('#cst').isVisible(), true); assert.equal(await p.locator('#cst').innerText(), 'DA RITIRARE');
    await p.fill('#tf [name=container]', 'CSQU3054383'); await p.dispatchEvent('#tf [name=container]', 'change'); assert.equal(await p.locator('#cst').isVisible(), false);
    await p.fill('#tf [name=container]', ''); await p.dispatchEvent('#tf [name=container]', 'change'); assert.equal(await p.locator('#cst').isVisible(), true);
    await p.fill('#tf [name=compagnia]', 'MSC'); await p.selectOption('#tf [name=formato]', '40'); await T.next();
    assert.equal(await p.inputValue('#tf [name=portoSel]'), 'NA');
    const names = n => p.$$eval(`#tf [name=${n}] option`, os => os.filter(o => o.value).map(o => o.textContent.replace(/^[^A-Za-z]+/, '')));
    const r1 = await names('ritiro'); assert.ok(r1.some(x => /CONATECO/.test(x)) && r1.some(x => /TFG/.test(x)), r1.join());
    await p.selectOption('#tf [name=portoSel]', 'SA'); await p.waitForSelector('#tf [name=portoSel]');
    const r2 = await names('ritiro'); assert.ok(!r2.some(x => /CONATECO|TFG/.test(x)), r2.join());
    await p.selectOption('#tf [name=portoSel]', 'NA');
    await T.go('term'); await p.waitForSelector('#cards-term');
    await p.click('#cards-term [data-id=T-CONATECO]'); await p.waitForSelector('#tf2');
    assert.equal(await p.inputValue('#tf2 [name=apertura]'), ''); assert.equal(await p.inputValue('#tf2 [name=chiusura]'), '');
    await p.fill('#tf2 [name=apertura]', '06:00'); await p.click('#t-save'); await p.waitForTimeout(150);
    assert.match(await p.locator('#terr2').innerText(), /sia l’apertura sia la chiusura/);
    await p.fill('#tf2 [name=chiusura]', '22:00'); await p.click('#t-save'); await p.waitForTimeout(250);
    await p.click('#cards-term [data-id=T-CONATECO]'); assert.equal(await p.inputValue('#tf2 [name=apertura]'), '06:00'); assert.equal(await p.inputValue('#tf2 [name=chiusura]'), '22:00');
    await p.click('#cards-term [data-id=T-TFG]'); assert.equal(await p.inputValue('#tf2 [name=apertura]'), '', 'TFG indipendente');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); assert.deepEqual(T.errs, []);
  } finally { await T.close(); }
});
