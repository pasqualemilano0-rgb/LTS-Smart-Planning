import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** V4.8: apprendimento logistico continuo in Chromium (desktop, Android e iPhone in emulazione; WebKit non disponibile). */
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
const seed = async p => {
  await p.evaluate(async () => {
    const o = (i, x) => ({ id: 'M' + i + '-s', ts: Date.now(), origine: 'reale', ...x }), obs = [];
    for (let i = 0; i < 3; i++) obs.push(o(i, { tipo: 'permanenza', cliente: 'ALFA SRL', sito: 'S1', op: 'scarico', modo: '', data: '2027-01-05', arrivo: '08:00', partenza: '09:00', min: 60, formato: '40', dir: 'import', giorno: 2, fascia: 'mattina' }));
    for (let i = 0; i < 3; i++) obs.push(o(10 + i, { tipo: 'percorrenza', a: 'X', b: 'Y', previsti: 40, effettivi: 40, km: 30, pienoVuoto: 'pieno' }), o(20 + i, { tipo: 'percorrenza', a: 'Y', b: 'X', previsti: 40, effettivi: 40, km: 10, pienoVuoto: 'vuoto' }), o(30 + i, { tipo: 'combinazione', eseguita: true, firma: 'IMPORT + EXPORT|A>B', esito: 'inefficiente', kmVuoto: null, ctx: { tipoStrategia: 'riuso', compagnia: 'MSC', formato: '40', stabilimento: 'S1', terminal: null, deposito: null } }));
    obs.push({ ...o(98, { tipo: 'permanenza', cliente: 'SIMULATO' }), origine: 'simulazione' });
    await new Promise((res, rej) => { const r = indexedDB.open('lts-sp-memory-real', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(obs, 'obs'); t.oncomplete = () => { r.result.close(); res(); }; t.onerror = () => rej(t.error); }; r.onerror = () => rej(r.error); });
  });
  await p.reload(); await p.waitForSelector('#view h1');
};
for (const dev of ['desktop', 'android', 'iphone']) {
  test(`UI V4.8 [${dev}]: apprendimento: stato vuoto = non valutabile, nessun errore, nessun overflow`, { skip }, async () => {
    const T = await open(dev, dev === 'iphone' ? 'dark' : 'light'); try {
      const p = T.page; await T.go('memv'); await T.go('appr'); await p.waitForSelector('#ap-head');
      const s = await T.text(); assert.match(s, /Apprendimento logistico continuo/); assert.match(s, /non valutabile/); assert.match(s, /Nessuna strategia/); assert.doesNotMatch(s, /\b0 km\b/);
      assert.equal(await p.locator('#ap-save').count(), 0); assert.match(s, /Nessuna coppia di viaggi completati/);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'overflow orizzontale'); assert.deepEqual(T.errs, []);
    } finally { await T.close(); }
  });
  test(`UI V4.8 [${dev}]: apprendimento da dati reali: simulati esclusi, km pieno/vuoto e strategie inefficienti`, { skip }, async () => {
    const T = await open(dev); try {
      const p = T.page; await seed(p); await T.go('memv'); await T.go('appr'); await p.waitForSelector('#ap-head');
      const s = await T.text(); assert.match(s, /ALFA SRL/); assert.doesNotMatch(s, /SIMULATO/); assert.match(s, /A pieno: 90/); assert.match(s, /A vuoto: 30/); assert.match(s, /Quota a vuoto: 25 %/);
      assert.match(await p.locator('#ap-hist').innerText(), /inefficiente/); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)); assert.deepEqual(T.errs, []);
    } finally { await T.close(); }
  });
}
