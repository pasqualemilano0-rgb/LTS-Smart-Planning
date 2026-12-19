import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** V4.7: inserimento guidato, bozza, anagrafica manuale e privacy in Chromium (desktop, Android e iPhone in emulazione; WebKit non disponibile). */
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
const flow = async (T, { dir = 'carico', mode = 'diretto', cliente = 'Cliente Prova', fill = true } = {}) => {
  const p = T.page; await T.nuovo(); await p.click(`.dir.${dir === 'carico' ? 'ex' : 'im'}`); await p.click(`[data-mode=${mode}]`); await T.next();
  await T.site(cliente, 'Nola', 'Via Roma 1'); assert.equal(await p.inputValue('#tf [name=cliente]'), cliente); await T.next();
  await p.fill('#tf [name=dataIt]', '5/1/2027'); await p.fill('#tf [name=ora]', '14:30'); await p.dispatchEvent('#tf [name=ora]', 'change'); await T.next();
  await p.fill('#tf [name=compagnia]', 'MSC'); await p.selectOption('#tf [name=formato]', '40'); if (dir === 'carico') await p.fill('#tf [name=booking]', 'BK123'); await p.fill('#tf [name=sigillo]', 'SL123456'); await T.next();
  if (fill) { await T.pick('ritiro'); if (mode !== 'sgancio') await T.pick('riconsegna'); }
  await T.next();
};
for (const dev of ['desktop', 'android', 'iphone']) {
  for (const [dir, mode] of [['carico', 'diretto'], ['scarico', 'dh'], ['scarico', 'sgancio']]) {
    test(`UI V4.7 [${dev}]: inserimento guidato ${dir === 'carico' ? 'EXPORT' : 'IMPORT'} ${mode}: dati, riepilogo e salvataggio`, { skip }, async () => {
      const T = await open(dev, dev === 'iphone' ? 'dark' : 'light'); try {
        const p = T.page; await T.nuovo();
        assert.equal(await p.locator('.dir.on').count(), 0, 'nessun import/export preselezionato');
        await flow(T, { dir, mode });
        const s = await T.text(); assert.match(s, /05\/01\/2027/); assert.match(s, /14:30/); assert.match(s, /SL123456/); assert.match(s, /Cliente Prova/);
        assert.doesNotMatch(s, /\b(AM|PM)\b/); assert.equal(await p.locator('.rt .tag.bad').count(), 0, 'nessun dato mancante: ' + s);
        await p.click('#add'); await p.waitForTimeout(300); assert.match(await T.text(), /Viaggio V0001 salvato/); assert.match(await T.text(), /Cliente Prova/);
        assert.equal(await p.locator('.draft').count(), 0, 'bozza chiusa dopo il salvataggio'); assert.deepEqual(T.errs, []);
      } finally { await T.close(); }
    });
  }
  test(`UI V4.7 [${dev}]: nessun terminal preimpostato, nessun porto come stabilimento o cliente, date e ore italiane`, { skip }, async () => {
    const T = await open(dev); try {
      const p = T.page; await T.nuovo(); await p.click('.dir.im'); await T.next();
      const opts = await p.$$eval('#tf [name=destinazione] option', os => os.map(o => o.textContent)); assert.ok(opts.every(o => !/porto|terminal|deposito/i.test(o)), opts.join());
      await p.fill('#tf [name=cliente]', 'Porto di Salerno'); await T.next();
      assert.equal(await p.inputValue('#tf [name=dataIt]'), new Date().toISOString().slice(0, 10).split('-').reverse().join('/'), 'data suggerita in formato italiano');
      await p.fill('#tf [name=ora]', '8:00 PM'); await p.dispatchEvent('#tf [name=ora]', 'change'); assert.match(await p.locator('#qerr').innerText(), /Orario non valido/);
      await p.fill('#tf [name=dataIt]', '31/02/2027'); await p.dispatchEvent('#tf [name=dataIt]', 'change'); assert.match(await p.locator('#qerr').innerText(), /Data non valida/);
      await p.fill('#tf [name=ora]', '7:05'); await p.dispatchEvent('#tf [name=ora]', 'change'); assert.equal(await p.inputValue('#tf [name=ora]'), '07:05');
      await T.next(); await T.next(); assert.equal(await p.inputValue('#tf [name=ritiro]'), ''); assert.equal(await p.inputValue('#tf [name=riconsegna]'), '');
      await T.next(); const s = await T.text(); assert.match(s, /non può essere un cliente/); assert.ok(await p.locator('.rt .tag.bad').count() > 0, 'dati mancanti evidenziati');
      await p.click('#add'); assert.match(await p.locator('#terr').innerText(), /non può essere un cliente/); assert.deepEqual(T.errs, []);
    } finally { await T.close(); }
  });
  test(`UI V4.7 [${dev}]: annullamento con bozza chiede conferma e la scarta correttamente`, { skip }, async () => {
    const T = await open(dev); try {
      const p = T.page; await T.nuovo(); await p.click('#vcancel'); await p.waitForTimeout(150); assert.equal(await p.locator('#tf').count(), 0, 'senza dati si esce subito');
      await T.nuovo(); await p.click('.dir.ex'); await T.next(); await p.fill('#tf [name=cliente]', 'Cliente Bozza'); await p.click('#vcancel');
      assert.equal(await p.locator('#vcfm').isVisible(), true); await p.click('#vc-no'); assert.equal(await p.locator('#vcfm').isVisible(), false); assert.equal(await p.inputValue('#tf [name=cliente]'), 'Cliente Bozza');
      await p.click('#vback'); await p.waitForTimeout(150); assert.equal(await p.locator('.draft').count(), 1, 'la bozza resta segnalata'); assert.match(await p.locator('.draft').innerText(), /Cliente Bozza/);
      await p.click('#dr-go'); await p.waitForSelector('#tf'); await p.click('.stp [data-go=cliente]'); assert.equal(await p.inputValue('#tf [name=cliente]'), 'Cliente Bozza');
      await p.click('#vcancel'); await p.click('#vc-yes'); await p.waitForTimeout(150); assert.equal(await p.locator('.draft').count(), 0); assert.match(await T.text(), /Bozza scartata/);
      await T.nuovo(); assert.equal(await p.inputValue('#tf [name=cliente]'), ''); assert.deepEqual(T.errs, []);
    } finally { await T.close(); }
  });
}
test('UI V4.7: anagrafica stabilimenti manuale: inserimento, modifica e uso nel viaggio', { skip }, async () => {
  const T = await open('desktop'); try {
    const p = T.page; await T.go('clienti'); await p.fill('#sf [name=cliente]', 'Cliente Manuale'); await p.fill('#sf [name=citta]', 'Salerno'); await p.fill('#sf [name=indirizzo]', 'Via Mare 2'); await p.click('#s-save'); await p.waitForTimeout(250);
    let s = await T.text(); assert.match(s, /Stabilimento aggiunto/); assert.match(s, /Cliente Manuale — Salerno — Via Mare 2/);
    await p.click('[data-site]'); await p.waitForTimeout(150); assert.equal(await p.inputValue('#sf [name=citta]'), 'Salerno'); await p.fill('#sf [name=citta]', 'Avellino'); await p.click('#s-save'); await p.waitForTimeout(250);
    s = await T.text(); assert.match(s, /Stabilimento aggiornato/); assert.match(s, /Cliente Manuale — Avellino/); assert.doesNotMatch(s, /— Salerno —/);
    await p.fill('#sf [name=cliente]', 'Porto di Napoli'); await p.click('#s-save'); assert.match(await p.locator('#se').innerText(), /non può essere un cliente/);
    await T.nuovo(); await p.click('.dir.ex'); await T.next(); await p.fill('#tf [name=cliente]', 'Cliente Manuale'); const o = await p.$$eval('#tf [name=destinazione] option', os => os.map(x => x.textContent)); assert.ok(o.some(x => /Avellino/.test(x)), o.join());
  } finally { await T.close(); }
});
test('UI V4.7: aggancio senza container sganciati non propone nulla e tema scuro/chiaro restano leggibili', { skip }, async () => {
  for (const scheme of ['light', 'dark']) {
    const T = await open('android', scheme); try {
      const p = T.page; await T.nuovo(); await p.click('[data-mode=aggancio]'); await T.next(); assert.match(await T.text(), /Nessun container sganciato da recuperare/);
      assert.equal(await p.locator('.stp button').count(), 4); assert.equal(await p.locator('.dirsel').isVisible(), false);
      const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor); assert.notEqual(bg, 'rgba(0, 0, 0, 0)'); assert.deepEqual(T.errs, []);
    } finally { await T.close(); }
  }
});
test('UI V4.7: menu semplificato: 4 voci principali e «Altro» ripiegato, nessun elenco piatto su mobile', { skip }, async () => {
  const T = await open('desktop'); try {
    const p = T.page; assert.equal(await p.locator('#tabs > button').count(), 4); assert.equal(await p.locator('#tabs details.alt').getAttribute('open'), null);
    await p.click('#tabs details.alt summary'); assert.ok(await p.locator('#tabs details.alt button').count() >= 5); assert.equal(await p.locator('#tabs h6').count(), 0);
  } finally { await T.close(); }
  const M = await open('iphone'); try {
    await M.page.click('#morebtn'); await M.page.waitForSelector('#more:not([hidden])'); const vis = await M.page.locator('#more button:visible').count(); assert.ok(vis <= 8, 'voci visibili iniziali: ' + vis);
  } finally { await M.close(); }
});
