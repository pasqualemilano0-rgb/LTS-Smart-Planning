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
const flow = async (T, { dir = 'carico', mode = 'diretto', cliente = 'Cliente Prova', fill = true, data = '5/1/2027', sigillo = 'SL123456', stop = false } = {}) => {
  const p = T.page; await T.nuovo(); await p.click(`.dir.${dir === 'carico' ? 'ex' : 'im'}`); await p.click(`[data-mode=${mode}]`); await T.next();
  await T.site(cliente, 'Nola', 'Via Roma 1'); assert.equal(await p.inputValue('#tf [name=cliente]'), cliente); await T.next();
  await p.fill('#tf [name=dataIt]', data); await p.fill('#tf [name=ora]', '14:30'); await p.dispatchEvent('#tf [name=ora]', 'change'); await T.next();
  await p.fill('#tf [name=compagnia]', 'MSC'); await p.selectOption('#tf [name=formato]', '40'); if (dir === 'carico') await p.fill('#tf [name=booking]', 'BK123'); await p.fill('#tf [name=sigillo]', sigillo); await T.next();
  if (fill) { await T.pick('ritiro'); if (mode !== 'sgancio') await T.pick('riconsegna'); }
  if (!stop) await T.next();
};
const addDrv = async (T, nome) => { const p = T.page; await T.go('imp'); await p.fill('#df [name=nome]', nome); await p.fill('#df [name=formati]', '20,40,40HC'); const b = await p.$$eval('#df [name=base] option', os => os.filter(o => o.value).map(o => o.value)); if (b.length) await p.selectOption('#df [name=base]', b[0]); await p.click('#d-add'); await p.waitForTimeout(200); };
for (const dev of ['desktop', 'android', 'iphone']) test(`UI V5.3 [${dev}]: suggerimento autisti, economia per autista, obiettivi modificabili, ricalcolo e conferma`, { skip }, async () => {
  const T = await open(dev, dev === 'iphone' ? 'dark' : 'light'); try {
    const p = T.page; await addDrv(T, 'Autista Uno'); await addDrv(T, 'Autista Due');
    await flow(T, { dir: 'carico', cliente: 'Cliente Uno', fill: true }); await p.click('#add'); await p.waitForTimeout(300); await T.go('turni');
    assert.match(await p.locator('#as53 h2').innerText(), /Assegnazione intelligente/); assert.equal(await p.locator('#as-run').isDisabled(), false);
    await p.click('#as-run'); await p.waitForSelector('#as53 table'); const t1 = await p.locator('#as53').innerText();
    assert.match(t1, /Autista Uno/); assert.match(t1, /Autista Due/); assert.match(t1, /maturato/i); assert.match(t1, /previsto/i); assert.match(t1, /giornate disponibili/i); assert.match(t1, /bozza|Gini/);
    assert.equal(await p.locator('#as-auto').isChecked(), true);
    await flow(T, { dir: 'scarico', cliente: 'Cliente Due', fill: true }); await p.click('#add'); await p.waitForTimeout(300); await T.go('turni'); assert.doesNotMatch(await T.text(), /Nessuna programmazione/, 'ricalcolo automatico dopo l’aggiunta di un viaggio');
    await p.click('#as-auto'); await p.waitForTimeout(150); assert.equal(await p.locator('#as-auto').isChecked(), false);
    assert.match(await p.locator('#aprT').innerText(), /Approva/); assert.equal(await p.locator('#aprT').isDisabled(), false, 'conferma finale all’amministratore');
    await T.go('econ'); for (const n of ['targetDay', 'targetSaturday', 'targetMonth']) assert.ok(await p.locator(`[data-c=${n}]`).count()); assert.equal(await p.inputValue('[data-c=targetDay]'), '38.57'); assert.equal(await p.inputValue('[data-c=targetSaturday]'), '65.73'); assert.equal(await p.inputValue('[data-c=targetMonth]'), '980');
    await p.fill('[data-c=targetMonth]', '1000'); await p.dispatchEvent('[data-c=targetMonth]', 'change'); await p.waitForTimeout(250); assert.equal(await p.inputValue('[data-c=targetMonth]'), '1000');
    await T.go('turni'); assert.match(await p.locator('#as53').innerText(), /1000\.00|1000 €/);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nessun overflow orizzontale'); assert.deepEqual(T.errs, []);
  } finally { await T.close(); }
});
