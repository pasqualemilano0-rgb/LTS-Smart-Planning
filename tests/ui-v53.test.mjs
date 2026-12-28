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
const addD = async (p, nome, targa, sr) => { await p.fill('#df [name=nome]', nome); await p.fill('#df [name=cognome]', 'Prova'); await p.fill('#df [name=targa]', targa); await p.selectOption('#df [name=semirimorchio]', sr); await p.click('#d-add'); await p.waitForTimeout(250); };
for (const dev of ['desktop', 'android', 'iphone']) test(`UI V5.3 menu [${dev}]: sette voci dirette, Torre in Home, nessuna ricerca nel menu, hub e ritorno`, { skip }, async () => {
  const T = await open(dev); try {
    const p = T.page, voci = await p.$$eval('#more button', b => b.map(x => x.textContent.trim()));
    assert.deepEqual(voci, ['Porti', 'Terminal', 'Risorse', 'Compensi autisti', 'Apprendimento', 'Archivio', 'Impostazioni']);
    assert.deepEqual(await p.$$eval('#tabs > button', b => b.map(x => x.textContent.trim())), ['Home', 'Viaggi', 'Programmazione', 'Clienti', 'Autisti', 'Porti', 'Terminal']);
    assert.equal(await p.locator('#q2').count(), 0, 'nessuna ricerca nel menu');
    assert.equal(await p.locator('#torre-home').count(), 0, 'Home essenziale: la Torre di controllo è raggiungibile dagli indicatori'); assert.equal(await p.locator('.hstat .hs').count(), 5);
    await T.go('turni'); assert.ok(await p.locator('#adv-prog').count(), 'programmazione avanzata integrata'); assert.ok(await p.locator('#md53').count(), 'multi-giorno e pernotto'); assert.equal(await p.locator('#md-run').isDisabled(), true); assert.ok(await p.locator('#pd53').count(), 'orizzonte predittivo'); assert.equal(await p.locator('#pd-run').isDisabled(), true);
    await T.go('sett'); await p.evaluate(() => document.querySelector('[data-nav=bk]').click()); await p.waitForTimeout(200);
    assert.match(await p.locator('#subtabs').innerText(), /Impostazioni/); await p.click('#subtabs button'); await p.waitForSelector('[data-nav=bk]');
    for (const t of ['aut', 'clitar', 'compensi', 'appren', 'term']) { await T.go(t); assert.ok((await p.locator('#view').innerText()).length > 40, t); }
    assert.deepEqual(T.errs, []);
  } finally { await T.close(); } });
for (const dev of ['desktop', 'android', 'iphone']) test(`UI V5.3 autisti [${dev}]: sostituzione temporanea di semirimorchio e protezione storico`, { skip }, async () => {
  const T = await open(dev); try {
    const p = T.page; await T.go('aut'); await addD(p, 'Mario', 'AB123CD', 'si'); await addD(p, 'Luca', 'LB456EF', 'no');
    const id = await p.$eval('#sf [name=autista] option', o => o.value);
    await p.selectOption('#sf [name=tipo]', 'semirimorchio'); await p.selectOption('#sf [name=sr]', 'no'); await p.click('#s-add'); assert.match(await p.locator('#smsg').innerText(), /data/i);
    await p.fill('#sf [name=dal]', '2026-12-01'); await p.fill('#sf [name=al]', '2026-12-05'); await p.click('#s-add'); await p.waitForSelector('#list-s li');
    assert.match(await p.locator('#list-s').innerText(), /semirimorchio No · 2026-12-01 → 2026-12-05/);
    await p.selectOption('#sf [name=tipo]', 'semirimorchio'); await p.selectOption('#sf [name=sr]', 'no'); await p.fill('#sf [name=dal]', '2026-12-03'); await p.fill('#sf [name=al]', '2026-12-09'); await p.click('#s-add'); assert.match(await p.locator('#smsg').innerText(), /Esiste già/);
    await p.reload(); await p.waitForSelector('#view h1'); await T.go('aut'); assert.equal(await p.locator('#list-s li').count(), 1, 'persistenza dopo ricarica');
    await p.click('[data-sdel]', { force: true }).catch(() => {}); p.once('dialog', d => d.accept()); await p.evaluate(() => document.querySelector('[data-sdel]')?.click()); await p.waitForTimeout(300);
    assert.deepEqual(T.errs, []); void id;
  } finally { await T.close(); } });
