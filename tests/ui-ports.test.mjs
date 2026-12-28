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
const flow = async (T, { dir = 'carico', mode = 'diretto', cliente = 'Cliente Prova', fill = true, data = '5/1/2027', sigillo = 'SL123456', stop = false } = {}) => {
  const p = T.page; await T.nuovo(); await p.click(`.dir.${dir === 'carico' ? 'ex' : 'im'}`); await p.click(`[data-mode=${mode}]`); await T.next();
  await T.site(cliente, 'Nola', 'Via Roma 1'); assert.equal(await p.inputValue('#tf [name=cliente]'), cliente); await T.next();
  await p.fill('#tf [name=dataIt]', data); await p.fill('#tf [name=ora]', '14:30'); await p.dispatchEvent('#tf [name=ora]', 'change'); await T.next();
  await p.fill('#tf [name=compagnia]', 'MSC'); await p.selectOption('#tf [name=formato]', '40'); if (dir === 'carico') await p.fill('#tf [name=booking]', 'BK123'); await p.fill('#tf [name=sigillo]', sigillo); await T.next();
  if (fill) { await T.pick('ritiro'); if (mode !== 'sgancio') await T.pick('riconsegna'); }
  if (!stop) await T.next();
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
    assert.equal(await p.locator('#tf [name=portoSel]').count(), 0, 'filtro porto nascosto con un solo porto');
    const names = n => p.$$eval(`#tf [name=${n}] option`, os => os.filter(o => o.value).map(o => o.textContent.replace(/^[^A-Za-z]+/, '')));
    const r1 = await names('ritiro'); assert.ok(r1.some(x => /CONATECO/.test(x)) && r1.some(x => /TFG/.test(x)), r1.join());
    
    await T.go('term'); await p.waitForSelector('#sec-p'); await p.waitForSelector('#sec-v');
    assert.match(await p.locator('#sec-p h2').innerText(), /PORTI.*pieni/); assert.match(await p.locator('#sec-v h2').innerText(), /TERMINAL.*vuoti/);
    for (const sec of ['#sec-p', '#sec-v']) assert.deepEqual(await p.$$eval(`${sec} .sform input:not([type=hidden])`, e => e.map(i => i.name)), ['nome', 'apertura', 'chiusura']);
    assert.equal(await p.locator('#adv-term').evaluate(e => e.open), false, 'avanzate chiuse');
    const li = await p.$$eval('#list-p li', e => e.map(x => x.innerText)); assert.ok(li.some(x => /CONATECO/.test(x) && /orari non indicati/.test(x)) && li.some(x => /TFG/.test(x)));
    await p.locator('#list-p [data-ed=T-CONATECO]').locator('xpath=ancestor::details[1]/summary').click(); await p.click('#list-p [data-ed=T-CONATECO]'); assert.equal(await p.inputValue('#pf [name=apertura]'), ''); await p.fill('#pf [name=apertura]', '06:00'); await p.click('#p-save');
    assert.match(await p.locator('#p-err').innerText(), /sia l’apertura sia la chiusura/);
    await p.fill('#pf [name=chiusura]', '22:00'); await p.click('#p-save'); await p.waitForTimeout(250);
    assert.match(await p.locator('#list-p').innerText(), /CONATECO[\s\S]*06:00 – 22:00/); assert.match(await p.locator('#list-p li', { hasText: 'TFG' }).innerText(), /orari non indicati/);
    await p.fill('#vf [name=nome]', 'Deposito Prova'); await p.fill('#vf [name=apertura]', '07:00'); await p.fill('#vf [name=chiusura]', '17:00'); await p.click('#v-save'); await p.waitForTimeout(250);
    assert.match(await p.locator('#list-v').innerText(), /Deposito Prova[\s\S]*07:00 – 17:00/); assert.ok(!/Deposito Prova/.test(await p.locator('#list-p').innerText()));
    await p.locator('#list-v [data-ed]').locator('xpath=ancestor::details[1]/summary').click(); await p.click('#list-v [data-ed]'); await p.fill('#vf [name=nome]', 'Deposito Nuovo'); await p.click('#v-save'); await p.waitForTimeout(250); assert.match(await p.locator('#list-v').innerText(), /Deposito Nuovo/);
    p.once('dialog', d => d.accept()); await p.locator('#list-v [data-del]').locator('xpath=ancestor::details[1]/summary').click(); await p.click('#list-v [data-del]'); await p.waitForTimeout(250); assert.ok(!/Deposito Nuovo/.test(await p.locator('#list-v').innerText()));
    p.once('dialog', d => d.accept()); await p.locator('#list-p [data-del=T-TFG]').locator('xpath=ancestor::details[1]/summary').click(); await p.click('#list-p [data-del=T-TFG]'); await p.waitForTimeout(250); assert.ok(!/TFG/.test(await p.locator('#list-p').innerText()));
    await p.reload(); await p.waitForSelector('#view h1'); await T.go('term'); assert.ok(!/TFG/.test(await p.locator('#list-p').innerText()), 'eliminazione persistente'); assert.match(await p.locator('#list-p').innerText(), /CONATECO/);
    await p.click('#adv-term summary'); await p.waitForSelector('#cards-term', { state: 'visible' });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); assert.deepEqual(T.errs, []);
  } finally { await T.close(); }
});

for (const dev of ['desktop', 'iphone']) for (const dir of ['scarico', 'carico']) test(`UI direzione [${dev}] ${dir === 'scarico' ? 'IMPORT' : 'EXPORT'}: pieni e vuoti secondo la direzione, unico terminal vuoto preselezionato`, { skip }, async () => {
  const T = await open(dev); try {
    const p = T.page; await T.go('term'); await p.fill('#vf [name=nome]', 'Deposito Prova'); await p.click('#v-save'); await p.waitForTimeout(250);
    const lab = n => p.$$eval(`#tf [name=${n}] option`, os => os.filter(o => o.value).map(o => o.textContent.replace(/^[^A-Za-z]+/, '').replace(/ ·.*/, '')));
    await flow(T, { dir, fill: false, stop: true });
    const [vuoti, pieni] = dir === 'scarico' ? ['riconsegna', 'ritiro'] : ['ritiro', 'riconsegna'];
    assert.deepEqual(await lab(vuoti), ['Deposito Prova']); assert.equal(await p.inputValue(`#tf [name=${vuoti}]`), 'S-DEPOSITO-PROVA');
    const r = await lab(pieni); assert.ok(r.includes('CONATECO') && r.includes('TFG') && !r.includes('Deposito Prova'));
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); assert.deepEqual(T.errs, []);
  } finally { await T.close(); }
});

for (const dev of ['desktop', 'android', 'iphone']) test(`UI regressione [${dev}]: omonimi Porti/Terminal vuoti senza sovrascritture e chiusura 24:00 conservata`, { skip }, async () => {
  const T = await open(dev); try {
    const p = T.page; await T.go('term');
    await p.fill('#vf [name=nome]', 'TFG'); await p.fill('#vf [name=apertura]', '07:00'); await p.fill('#vf [name=chiusura]', '17:00'); await p.click('#v-save'); await p.waitForTimeout(250);
    assert.match(await p.locator('#list-p').innerText(), /TFG/); assert.match(await p.locator('#list-v').innerText(), /TFG[\s\S]*07:00 – 17:00/, 'omonima salvata come terminal vuoto');
    assert.doesNotMatch(await p.locator('#list-p li', { hasText: 'TFG' }).innerText(), /07:00/, 'il porto TFG non è stato sovrascritto');
    await p.fill('#pf [name=nome]', 'Nuovo Porto'); await p.fill('#pf [name=apertura]', '06:00'); await p.fill('#pf [name=chiusura]', '00:00'); await p.click('#p-save'); await p.waitForTimeout(250);
    await p.fill('#vf [name=nome]', 'Nuovo Porto'); await p.fill('#vf [name=apertura]', '08:00'); await p.fill('#vf [name=chiusura]', '12:00'); await p.click('#v-save'); await p.waitForTimeout(250);
    const chk = async () => { assert.match(await p.locator('#list-p li', { hasText: 'Nuovo Porto' }).innerText(), /06:00 – 24:00/); assert.match(await p.locator('#list-v li', { hasText: 'Nuovo Porto' }).innerText(), /08:00 – 12:00/); assert.equal(await p.locator('#list-p li', { hasText: 'TFG' }).count(), 1); assert.equal(await p.locator('#list-v li', { hasText: 'TFG' }).count(), 1); };
    await chk(); await p.reload(); await p.waitForSelector('#view h1'); await T.go('term'); await chk();
    await p.locator('#list-p li:has-text("Nuovo Porto") [data-ed]').locator('xpath=ancestor::details[1]/summary').click(); await p.click('#list-p li:has-text("Nuovo Porto") [data-ed]'); assert.equal(await p.inputValue('#pf [name=apertura]'), '06:00'); assert.equal(await p.inputValue('#pf [name=chiusura]'), '00:00', 'la chiusura 24:00 si rilegge nel campo');
    await p.click('#p-save'); await p.waitForTimeout(250); assert.equal(await p.locator('#p-err').innerText(), ''); assert.match(await p.locator('#list-p li', { hasText: 'Nuovo Porto' }).innerText(), /06:00 – 24:00/);
    await p.locator('#list-p li:has-text("Nuovo Porto") [data-ed]').locator('xpath=ancestor::details[1]/summary').click(); await p.click('#list-p li:has-text("Nuovo Porto") [data-ed]'); await p.fill('#pf [name=apertura]', '05:30'); await p.click('#p-save'); await p.waitForTimeout(250); assert.match(await p.locator('#list-p li', { hasText: 'Nuovo Porto' }).innerText(), /05:30 – 24:00/);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); assert.deepEqual(T.errs, []);
  } finally { await T.close(); }
});
