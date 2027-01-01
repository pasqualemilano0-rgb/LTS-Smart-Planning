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
    go: async t => { await page.evaluate(t => window.__ltsGo(t), t); await page.waitForTimeout(150); },
    next: async () => {},
    step: async () => {},
    text: () => page.locator('main').innerText(),
    pick: async n => { const v = await page.$$eval(`#tf [name=${n}] option`, os => os.filter(o => o.value).map(o => o.value)); assert.ok(v.length, 'nessuna opzione per ' + n); await page.selectOption(`#tf [name=${n}]`, v[0]); return v[0]; },
    site: async (cli, citta, ind) => { await page.click('#ns-open'); await page.fill('#ns-c', cli); await page.fill('#ns-t', citta); await page.fill('#ns-a', ind); await page.click('#ns-save'); await page.waitForTimeout(250); } };
  return T;
}
const fill = async (p, o) => { for (const [k, v] of Object.entries(o)) { if (k === 'semirimorchio') await p.selectOption('#df [name=semirimorchio]', v); else await p.fill(`#df [name=${k}]`, v); } };
for (const dev of ['desktop', 'android', 'iphone']) test(`UI autisti [${dev}]: quattro campi, Salva/Modifica/Elimina, semirimorchio, persistenza`, { skip }, async () => {
  const T = await open(dev, dev === 'iphone' ? 'dark' : 'light'); try {
    const p = T.page; await T.go('aut');
    assert.deepEqual(await p.$$eval('#df input:not([type=hidden]), #df select', e => e.map(i => i.name)), ['nome', 'cognome', 'targa', 'semirimorchio'], 'solo quattro campi'); assert.equal(await p.locator('#adv-drv').evaluate(e => e.open), false, 'avanzate chiuse');
    await p.click('#d-add'); assert.match(await p.locator('#dmsg').innerText(), /nome/i);
    await fill(p, { nome: 'Mario', cognome: 'Rossi' }); await p.click('#d-add'); assert.match(await p.locator('#dmsg').innerText(), /targa/i);
    await fill(p, { targa: 'ab123cd', semirimorchio: 'si' }); await p.click('#d-add'); await p.waitForTimeout(250);
    let li = await p.locator('#list-d li', { hasText: 'Mario Rossi' }).innerText(); assert.match(li, /AB123CD/); assert.match(li, /semirimorchio Sì/i); assert.match(li, /niente sgancio/i);
    await fill(p, { nome: 'Rossi', cognome: 'Mario', targa: 'ZZ999ZZ', semirimorchio: 'no' }); await p.click('#d-add'); assert.match(await p.locator('#dmsg').innerText(), /Esiste già/);
    await fill(p, { nome: 'Luca', cognome: 'Bianchi', targa: 'AB123CD' }); await p.click('#d-add'); assert.match(await p.locator('#dmsg').innerText(), /Targa già assegnata/);
    await fill(p, { targa: 'LB456EF', semirimorchio: 'no' }); await p.click('#d-add'); await p.waitForTimeout(250); assert.match(await p.locator('#list-d li', { hasText: 'Luca Bianchi' }).innerText(), /semirimorchio No/i);
    await p.locator('#list-d li:has-text("Mario Rossi") [data-ed]').locator('xpath=ancestor::details[1]/summary').click(); await p.click('#list-d li:has-text("Mario Rossi") [data-ed]'); assert.equal(await p.inputValue('#df [name=targa]'), 'AB123CD'); assert.equal(await p.inputValue('#df [name=semirimorchio]'), 'si');
    await fill(p, { targa: 'MR111RR', semirimorchio: 'no' }); await p.click('#d-add'); await p.waitForTimeout(250); li = await p.locator('#list-d li', { hasText: 'Mario Rossi' }).innerText(); assert.match(li, /MR111RR/); assert.match(li, /semirimorchio No/i); assert.equal(await p.locator('#list-d li', { hasText: 'Mario Rossi' }).count(), 1, 'nessun doppione');
    await p.reload(); await p.waitForSelector('#view h1'); await T.go('aut'); assert.match(await p.locator('#list-d').innerText(), /Mario Rossi[\s\S]*MR111RR/); assert.match(await p.locator('#list-d').innerText(), /Luca Bianchi/);
    p.once('dialog', d => d.accept()); await p.locator('#list-d li:has-text("Luca Bianchi") [data-del]').locator('xpath=ancestor::details[1]/summary').click(); await p.click('#list-d li:has-text("Luca Bianchi") [data-del]'); await p.waitForTimeout(250); assert.doesNotMatch(await p.locator('#list-d').innerText(), /Luca Bianchi/);
    await p.reload(); await p.waitForSelector('#view h1'); await T.go('aut'); assert.doesNotMatch(await p.locator('#list-d').innerText(), /Luca Bianchi/, 'eliminazione persistente'); assert.match(await p.locator('#list-d').innerText(), /Mario Rossi/);
    await p.click('#adv-drv summary'); assert.ok(await p.locator('#adv-drv [data-f=formati]').first().isVisible());
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nessun overflow'); assert.deepEqual(T.errs, []);
  } finally { await T.close(); }
});
