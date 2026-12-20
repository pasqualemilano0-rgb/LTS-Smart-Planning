import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** V5.3 interfaccia semplice: inserimento in una sola schermata, sede automatica, programmazione con un solo pulsante, strumenti avanzati raccolti (Chromium in emulazione). */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let browser = null, srv = null, url = '', skip = false;
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }); await new Promise(r => srv.listen(0, r)); srv.unref(); url = 'http://localhost:' + srv.address().port + '/'; }
}
after(async () => { await browser?.close(); srv?.close(); });
const DEV = { desktop: { viewport: { width: 1366, height: 820 } }, android: pw?.devices['Pixel 7'], iphone: pw?.devices['iPhone 13'] };
const open = async dev => { const ctx = await browser.newContext({ ...DEV[dev], locale: 'it-IT', serviceWorkers: 'block' }), p = await ctx.newPage(); p.setDefaultTimeout(8000); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.goto(url); await p.waitForSelector('#view h1'); return { ctx, p }; };
const go = async (p, t) => { await p.evaluate(t => window.__ltsGo(t), t); await p.waitForTimeout(150); };
const click = (p, s) => p.evaluate(s => document.querySelector(s).click(), s);
const sede = async (p, cli) => { await p.click('#ns-open'); await p.fill('#ns-c', cli); await p.fill('#ns-t', 'Nola'); await p.fill('#ns-a', 'Via Roma 1'); await p.click('#ns-save'); await p.waitForTimeout(200); };
for (const dev of ['desktop', 'android', 'iphone']) test(`UI semplice [${dev}]: viaggio in una sola schermata, un solo Salva, sede automatica`, { skip }, async () => {
  const { ctx, p } = await open(dev); try {
    await click(p, '#newbtn'); await p.waitForSelector('#tf');
    assert.equal(await p.locator('.stp, #vnext, #vprev').count(), 0, 'nessun passo');
    for (const s of ['modo', 'cliente', 'quando', 'container', 'terminal', 'riepilogo']) assert.equal(await p.locator(`[data-s=${s}]`).isHidden(), false, s + ' visibile');
    await p.click('.dir.ex'); await sede(p, 'Cliente Uno');
    const n = await p.locator('#add').count(); assert.equal(n, 1);
    await p.fill('#tf [name=dataIt]', '5/1/2027'); await p.fill('#tf [name=ora]', '14:30'); await p.fill('#tf [name=compagnia]', 'MSC'); await p.selectOption('#tf [name=formato]', '40'); await p.fill('#tf [name=booking]', 'BK1');
    for (const k of ['ritiro', 'riconsegna']) { const v = await p.$$eval(`#tf [name=${k}] option`, os => os.filter(o => o.value).map(o => o.value)); await p.selectOption(`#tf [name=${k}]`, v[0]); }
    assert.match(await p.locator('[data-s=riepilogo]').innerText(), /05\/01\/2027/, 'riepilogo aggiornato in tempo reale');
    await p.click('#add'); await p.waitForTimeout(300); assert.match(await p.locator('main').innerText(), /Viaggio V0001 salvato/);
    await click(p, '#newbtn'); await p.waitForSelector('#tf'); await p.fill('#tf [name=cliente]', 'Cliente Uno'); await p.dispatchEvent('#tf [name=cliente]', 'change');
    assert.ok(await p.inputValue('#tf [name=destinazione]'), 'stabilimento scelto automaticamente');
    assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
test('UI semplice: un solo pulsante programma e suggerisce gli autisti; strumenti avanzati raccolti', { skip }, async () => {
  const { ctx, p } = await open('desktop'); try {
    await go(p, 'imp'); for (const [k, v] of Object.entries({ nome: 'Mario', cognome: 'Rossi', targa: 'AB123CD', semirimorchio: 'no' })) await p.fill(`#df [name=${k}]`, v).catch(() => p.selectOption(`#df [name=${k}]`, v)); await click(p, '#d-add'); await p.waitForTimeout(250);
    await click(p, '#newbtn'); await p.waitForSelector('#tf'); await p.click('.dir.ex'); await sede(p, 'Cliente Due');
    const d = new Date(); await p.fill('#tf [name=dataIt]', `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`); await p.fill('#tf [name=ora]', '10:00'); await p.fill('#tf [name=compagnia]', 'MSC'); await p.selectOption('#tf [name=formato]', '40'); await p.fill('#tf [name=booking]', 'BK2');
    for (const k of ['ritiro', 'riconsegna']) { const v = await p.$$eval(`#tf [name=${k}] option`, os => os.filter(o => o.value).map(o => o.value)); await p.selectOption(`#tf [name=${k}]`, v[0]); }
    await p.click('#add'); await p.waitForTimeout(300);
    await click(p, '#genbtn'); await p.waitForTimeout(500);
    const t = await p.locator('main').innerText(); assert.match(t, /Programmazione generata/); assert.ok(await p.locator('#as53').count() === 1);
    assert.equal(await p.locator('#adv-tools').evaluate(e => e.open), false, 'strumenti avanzati chiusi'); assert.equal(await p.locator('#adv-tools #pd53').count(), 1); assert.equal(await p.locator('#adv-tools #md53').count(), 1);
    assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
const nuovoV = async (p, cli, ora = '10:00') => { await click(p, '#newbtn'); await p.waitForSelector('#tf'); await p.click('.dir.ex'); await sede(p, cli); const d = new Date(); await p.fill('#tf [name=dataIt]', `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`); await p.fill('#tf [name=ora]', ora); await p.fill('#tf [name=compagnia]', 'MSC'); await p.selectOption('#tf [name=formato]', '40'); await p.fill('#tf [name=booking]', 'BK' + ora.slice(0, 2)); for (const k of ['ritiro', 'riconsegna']) { const v = await p.$$eval(`#tf [name=${k}] option`, os => os.filter(o => o.value).map(o => o.value)); await p.selectOption(`#tf [name=${k}]`, v[0]); } await p.click('#add'); await p.waitForTimeout(300); };
for (const dev of ['desktop', 'android', 'iphone']) test(`UI Ultimate [${dev}]: Home essenziale, settimana per autista, compensi con obiettivo, indicatore, nessun dato dimostrativo`, { skip }, async () => {
  const { ctx, p } = await open(dev); try {
    assert.equal(await p.locator('#torre-home').count(), 0); assert.equal(await p.locator('.hstat .hs').count(), 5);
    assert.match(await p.locator('#mode').innerText(), /LTS .*memoria (salvata|solo sessione)/); assert.doesNotMatch(await p.locator('main').innerText(), /demo|dimostrativ|esempio/i);
    await go(p, 'imp'); for (const [k, v] of Object.entries({ nome: 'Mario', cognome: 'Rossi', targa: 'AB123CD', semirimorchio: 'no' })) await p.fill(`#df [name=${k}]`, v).catch(() => p.selectOption(`#df [name=${k}]`, v)); await click(p, '#d-add'); await p.waitForTimeout(250);
    await nuovoV(p, 'Cliente Tre'); await click(p, '#genbtn'); await p.waitForTimeout(600);
    assert.equal(await p.locator('#wk53').count(), 1); const w = await p.locator('#wk53').innerText(); assert.match(w, /Mario Rossi/); assert.match(w, /Cliente Tre|non assegnati/);
    const before = await p.locator('#wk53 h2').innerText(); await p.click('[data-wk="7"]'); assert.notEqual(await p.locator('#wk53 h2').innerText(), before);
    await go(p, 'compensi'); assert.match(await p.locator('main').innerText(), /obiettivo €[\s\S]*Mario Rossi[\s\S]*980/i);
    for (const t of ['dash', 'viaggi', 'turni', 'compensi']) { await go(p, t); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'overflow ' + t); assert.doesNotMatch(await p.locator('main').innerText(), /demo|dimostrativ/i, t); }
    assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
test('UI Ultimate: ricerca universale trova viaggi e clienti inseriti', { skip }, async () => {
  const { ctx, p } = await open('desktop'); try {
    await nuovoV(p, 'Cliente Quattro', '09:00'); await p.fill('#q', 'Quattro'); await p.waitForTimeout(250); assert.match(await p.locator('#sr').innerText(), /Quattro/);
    assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
test('UI compagnie: nessun pulsante, campo unico con riconoscimento di nomi e sigle, ordine per frequenza, nuove compagnie ammesse', { skip }, async () => {
  const { ctx, p } = await open('desktop'); try {
    await click(p, '#newbtn'); await p.waitForSelector('#tf');
    assert.equal(await p.locator('[data-cc], [aria-label="Compagnie rapide"]').count(), 0, 'nessun pulsante compagnia'); assert.equal(await p.locator('#tf [name=compagnia]').count(), 1);
    const set = async v => { await p.fill('#tf [name=compagnia]', v); await p.dispatchEvent('#tf [name=compagnia]', 'change'); return p.inputValue('#tf [name=compagnia]'); };
    assert.equal(await set('maersk'), 'Maersk'); assert.equal(await set('MSCU'), 'MSC Mediterranean Shipping Company'); assert.equal(await set('cma'), 'CMA CGM'); assert.match(await set('cosc'), /^COSCO/);
    assert.equal(await set('Zeta Line'), 'Zeta Line'); assert.equal(await p.locator('#cmp-new').isHidden(), false); assert.equal(await set('Maersk'), 'Maersk'); assert.equal(await p.locator('#cmp-new').isHidden(), true);
    await p.click('.dir.ex'); await sede(p, 'Cliente Cinque'); const d = new Date(); await p.fill('#tf [name=dataIt]', `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`); await p.fill('#tf [name=ora]', '08:00'); await set('COSCO'); await p.selectOption('#tf [name=formato]', '40'); await p.fill('#tf [name=booking]', 'BK5');
    for (const k of ['ritiro', 'riconsegna']) { const v = await p.$$eval(`#tf [name=${k}] option`, os => os.filter(o => o.value).map(o => o.value)); await p.selectOption(`#tf [name=${k}]`, v[0]); }
    await p.click('#add'); await p.waitForTimeout(300); await click(p, '#newbtn'); await p.waitForSelector('#tf');
    assert.match(await p.$$eval('#comp option', o => o[0].value), /^COSCO/, 'la più usata è la prima'); assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
