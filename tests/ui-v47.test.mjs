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
const flow = async (T, { dir = 'carico', mode = 'diretto', cliente = 'Cliente Prova', fill = true, data = '5/1/2027', sigillo = 'SL123456' } = {}) => {
  const p = T.page; await T.nuovo(); await p.click(`.dir.${dir === 'carico' ? 'ex' : 'im'}`); await p.click(`[data-mode=${mode}]`); await T.next();
  await T.site(cliente, 'Nola', 'Via Roma 1'); assert.equal(await p.inputValue('#tf [name=cliente]'), cliente); await T.next();
  await p.fill('#tf [name=dataIt]', data); await p.fill('#tf [name=ora]', '14:30'); await p.dispatchEvent('#tf [name=ora]', 'change'); await T.next();
  await p.fill('#tf [name=compagnia]', 'MSC'); await p.selectOption('#tf [name=formato]', '40'); if (dir === 'carico') await p.fill('#tf [name=booking]', 'BK123'); await p.fill('#tf [name=sigillo]', sigillo); await T.next();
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

// ---- V4.7.1 ----
const S0 = 'CSQU3054383';
const mkSite = async (T, cli, citta) => { await T.go('clienti'); await T.page.fill('#sf [name=cliente]', cli); await T.page.fill('#sf [name=citta]', citta); await T.page.fill('#sf [name=indirizzo]', 'Via Prova 1'); await T.page.click('#s-save'); await T.page.waitForTimeout(200); };
const mkTerminal = async (T, nome) => { T.page.once('dialog', d => d.accept(nome)); await T.go('term'); await T.page.click('#t-new'); await T.page.waitForTimeout(250); };
const mkCont = async (T, { numero, dir, presso, dest }) => {
  const p = T.page; await T.go('cont');
  await p.fill('#cf [name=numero]', numero); await p.fill('#cf [name=compagnia]', 'MSC'); await p.selectOption('#cf [name=direzione]', dir); await p.selectOption('#cf [name=pienoVuoto]', dir === 'import' ? 'vuoto' : 'pieno');
  await p.selectOption('#cf [name=stato]', 'sganciato_cliente');
  await p.selectOption('#cf [name=sganciatoPresso]', { label: presso }); await p.selectOption('#cf [name=riconsegnaA]', { label: dest });
  await p.click('#csv'); await p.waitForTimeout(300); const e = await p.locator('#cerr').innerText().catch(() => ''); assert.equal(e, '', 'container non salvato: ' + e);
};
const aggancio = async (T, numero, extra = async () => {}) => {
  const p = T.page; await T.nuovo(); await p.click('[data-mode=aggancio]'); await T.next();
  await p.selectOption('#tf [name=cs]', numero); await p.waitForTimeout(150); await extra(); await T.next();
  await p.fill('#tf [name=dataIt]', '12/01/2027'); await p.fill('#tf [name=ora]', '09:15'); await p.dispatchEvent('#tf [name=ora]', 'change'); await T.next();
};
for (const [dir, numero, dest, term] of [['import', S0, 'Terminal Prova', true], ['export', S0, 'Porto di Salerno', false]]) {
  test(`UI V4.7.1 [${dir}]: aggancio ${dir.toUpperCase()}: ruoli, riconsegna per direzione e salvataggio reale simulato`, { skip }, async () => {
    const T = await open(dir === 'import' ? 'android' : 'desktop'); try {
      const p = T.page; await mkSite(T, 'Cliente Agg', 'Nola'); if (term) await mkTerminal(T, dest);
      await mkCont(T, { numero, dir, presso: 'Cliente Agg — Nola — Via Prova 1', dest });
      await aggancio(T, numero);
      const s = await T.text(); assert.match(s, new RegExp(dir === 'import' ? 'IMPORT' : 'EXPORT')); assert.match(s, /12\/01\/2027/); assert.match(s, /09:15/); assert.match(s, /Cliente Agg — Nola/); assert.match(s, new RegExp(dest));
      assert.equal(await p.locator('.rt .tag.bad').count(), 0, s); assert.equal(await p.locator('#terr').innerText(), '');
      await p.click('#add'); await p.waitForTimeout(300); assert.match(await T.text(), /Viaggio R0001 salvato/);
      await p.evaluate(() => document.querySelector('.vhb')?.click()); await p.waitForTimeout(150); const l = await T.text(); assert.match(l, /Cliente Agg/); assert.match(l, new RegExp(numero)); assert.deepEqual(T.errs, []);
    } finally { await T.close(); }
  });
}
test('UI V4.7.1: aggancio EXPORT: un deposito non è ammesso come consegna; la riconsegna segue il container', { skip }, async () => {
  const T = await open('desktop'); try {
    const p = T.page; await mkSite(T, 'Cliente Agg', 'Nola'); await T.go('cont');
    await p.fill('#cf [name=numero]', S0); await p.fill('#cf [name=compagnia]', 'MSC'); await p.selectOption('#cf [name=direzione]', 'export'); await p.selectOption('#cf [name=stato]', 'sganciato_cliente'); await p.selectOption('#cf [name=sganciatoPresso]', { label: 'Cliente Agg — Nola — Via Prova 1' }); await p.click('#csv'); await p.waitForTimeout(300);
    let o = []; await aggancio(T, S0, async () => { o = await p.$$eval('#tf [name=riconsegna] option', os => os.map(x => x.textContent)); await p.selectOption('#tf [name=riconsegna]', { label: 'Porto di Napoli' }); });
    assert.ok(o.every(x => !/deposito|Cliente/i.test(x)) && o.some(x => /Porto di Salerno/.test(x)), o.join()); await p.click('#add'); await p.waitForTimeout(300); assert.match(await T.text(), /Viaggio R0001 salvato/);
  } finally { await T.close(); }
});
test('UI V4.7.1: autisti inseriti a mano, con controlli', { skip }, async () => {
  const T = await open('desktop'); try {
    const p = T.page; await T.go('imp'); await p.click('#d-add'); assert.match(await p.locator('#dmsg').innerText(), /nome e cognome/);
    await p.fill('#df [name=nome]', 'Mario Rossi'); await p.fill('#df [name=formati]', '99'); await p.click('#d-add'); assert.match(await p.locator('#dmsg').innerText(), /Formati ammessi/);
    await p.fill('#df [name=formati]', '20, 40'); await p.fill('#df [name=compagnie]', 'MSC'); await p.click('#d-add'); await p.waitForTimeout(200);
    assert.match(await T.text(), /Autista Mario Rossi aggiunto/); assert.equal(await p.locator('[data-f=nome]').first().inputValue(), 'Mario Rossi'); assert.equal(await p.locator('[data-f=formati]').first().inputValue(), '20,40');
    await p.fill('#df [name=nome]', ' mario  ROSSI '); await p.fill('#df [name=formati]', '40'); await p.click('#d-add'); assert.match(await p.locator('#dmsg').innerText(), /Esiste già/);
  } finally { await T.close(); }
});
test('UI V4.7.1: cliente e stabilimento incongruenti bloccati; il cambio cliente toglie lo stabilimento altrui', { skip }, async () => {
  const T = await open('desktop'); try {
    const p = T.page; await mkSite(T, 'Alfa Srl', 'Nola'); await mkSite(T, 'Beta Srl', 'Caserta');
    await T.nuovo(); await p.click('.dir.im'); await T.next(); await p.fill('#tf [name=cliente]', 'Alfa Srl'); await p.dispatchEvent('#tf [name=cliente]', 'change');
    const sel = () => p.$eval('#tf [name=destinazione]', e => e.selectedOptions[0]?.textContent || '');
    let o = await p.$$eval('#tf [name=destinazione] option:not([disabled])', os => os.map(x => x.textContent)); assert.ok(o.some(x => /Alfa/.test(x)) && !o.some(x => /Beta/.test(x)), o.join()); assert.match(await sel(), /Alfa/, 'unico stabilimento del cliente proposto');
    await p.fill('#tf [name=cliente]', 'Beta Srl'); await p.dispatchEvent('#tf [name=cliente]', 'change'); assert.match(await sel(), /Beta/); assert.doesNotMatch(await sel(), /Alfa/);
    await p.fill('#tf [name=cliente]', 'Gamma Srl'); await p.dispatchEvent('#tf [name=cliente]', 'change'); assert.equal(await p.inputValue('#tf [name=destinazione]'), '', 'nessuno stabilimento di altri clienti');
    o = await p.$$eval('#tf [name=destinazione] option:not([disabled])', os => os.map(x => x.textContent)); assert.ok(!o.some(x => /Alfa|Beta/.test(x)), o.join());
    await p.click('[data-go=riepilogo]'); await p.click('#add'); assert.match(await p.locator('#terr').innerText(), /Dati mancanti/);
  } finally { await T.close(); }
});
test('UI V4.7.1: il cambio import/export e modalità azzera i campi residui non coerenti e lo segnala', { skip }, async () => {
  const T = await open('desktop'); try {
    const p = T.page; await mkTerminal(T, 'Terminal Prova'); await T.nuovo(); await p.click('.dir.ex'); await T.next(); await T.next(); await T.next();
    await p.fill('#tf [name=booking]', 'BK777'); await T.next(); const v = await p.$$eval('#tf [name=ritiro] option', os => os.find(o => /Terminal Prova/.test(o.textContent)).value);
    await p.selectOption('#tf [name=ritiro]', v); await p.selectOption('#tf [name=portoSel]', 'SA'); await p.selectOption('#tf [name=riconsegna]', 'SA');
    await p.click('[data-go=modo]'); await p.click('.dir.im'); await p.waitForTimeout(150); assert.match(await T.text(), /Campi azzerati.*Booking/);
    await p.click('[data-go=container]'); assert.equal(await p.inputValue('#tf [name=booking]'), '', 'booking azzerato'); assert.equal(await p.locator('#tf [name=booking]').isVisible(), false); await p.click('[data-go=terminal]'); assert.equal(await p.inputValue('#tf [name=ritiro]'), v); assert.equal(await p.inputValue('#tf [name=riconsegna]'), 'SA');
    await p.click('[data-go=modo]'); await p.click('[data-mode=sgancio]'); await p.waitForTimeout(150); assert.match(await T.text(), /Campi azzerati.*Riconsegna/); await p.click('[data-go=terminal]'); assert.equal(await p.locator('#tf [name=riconsegna]').count(), 0); assert.equal(await p.inputValue('#tf [name=ritiro]'), v);
  } finally { await T.close(); }
});
test('UI V4.7.1: sigillo salvato, visibile nel dettaglio e modificabile con controllo', { skip }, async () => {
  const T = await open('desktop'); try {
    const p = T.page; await flow(T, { dir: 'scarico', mode: 'sgancio' }); await p.click('#add'); await p.waitForTimeout(300);
    await p.evaluate(() => document.querySelector('.vhb').click()); await p.waitForTimeout(150); assert.match(await p.locator('.vdet').innerText(), /SIGILLO\s*SL123456/i);
    await p.click('[data-act=edit]'); await p.fill('[data-qe] [name=sigillo]', 'x'); await p.evaluate(() => document.querySelector('[data-qe]').requestSubmit()); await p.waitForTimeout(150); assert.match(await p.locator('[data-qerr]').innerText(), /Sigillo non valido/);
    await p.fill('[data-qe] [name=sigillo]', 'NEW-7788'); await p.evaluate(() => document.querySelector('[data-qe]').requestSubmit()); await p.waitForTimeout(200);
    await p.evaluate(() => { const b = document.querySelector('.vhb'); if (b.getAttribute('aria-expanded') !== 'true') b.click(); }); assert.match(await p.locator('.vdet').innerText(), /NEW-7788/); assert.doesNotMatch(await T.text(), /SL123456/);
    await p.click('[data-act=edit]'); await p.fill('[data-qe] [name=sigillo]', ''); await p.evaluate(() => document.querySelector('[data-qe]').requestSubmit()); await p.waitForTimeout(200); assert.doesNotMatch(await T.text(), /NEW-7788/);
    await p.fill('#vq', 'SL123'); assert.deepEqual(T.errs, []);
  } finally { await T.close(); }
});
test('UI V4.7.1: riepilogo con «Non valutabile» in assenza di dati e mobile compatto', { skip }, async () => {
  for (const dev of ['iphone', 'android']) {
    const T = await open(dev); try {
      const p = T.page; await flow(T, { dir: 'carico', mode: 'diretto' });
      const vf = await p.locator('.vf').innerText(); assert.match(vf, /Tariffa[\s\S]*Non valutabile/); assert.match(vf, /Percorrenza[\s\S]*Non valutabile/); assert.match(vf, /Nave e accettazione[\s\S]*Non valutabile/);
      assert.equal(await p.locator('.vf .tag.ok').count(), 0, 'nessun esito positivo senza dati'); assert.match(await p.locator('.note.opt').innerText(), /Facoltativi non indicati/);
      const h = await p.$$eval('.rt tr', r => r.map(x => x.getBoundingClientRect().height)); assert.ok(Math.max(...h) < 80, 'righe compatte: ' + h.join());
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nessuno scorrimento orizzontale');
    } finally { await T.close(); }
  }
});
test('UI V4.7.1: nessun pulsante duplicato visibile', { skip }, async () => {
  const T = await open('desktop'); try {
    const p = T.page, vis = (t, scope = 'body') => p.locator(`${scope} button:visible`, { hasText: t }).count();
    assert.equal(await vis('Nuovo viaggio'), 1, 'home'); assert.equal(await vis('Genera programmazione'), 1, 'home');
    await T.go('viaggi'); assert.equal(await vis('Nuovo viaggio'), 1, 'viaggi'); assert.equal(await vis('Genera programmazione'), 1, 'viaggi');
    await T.go('turni'); assert.equal(await vis('Genera'), 1, 'turni');
    await T.nuovo(); assert.equal(await vis('Nuovo viaggio'), 0, 'nuovo'); assert.equal(await vis('Genera programmazione'), 0, 'nuovo');
  } finally { await T.close(); }
});

// ---- V4.7.2 ----
for (const dev of ['desktop', 'android', 'iphone']) {
  test(`UI V4.7.2 [${dev}]: aggancio salva il nome del cliente (non l'id), un secondo aggancio dello stesso container è bloccato`, { skip }, async () => {
    const T = await open(dev); try {
      const p = T.page; await mkSite(T, 'Cliente Agg', 'Nola'); await mkTerminal(T, 'Terminal Prova');
      await mkCont(T, { numero: S0, dir: 'import', presso: 'Cliente Agg — Nola — Via Prova 1', dest: 'Terminal Prova' });
      await aggancio(T, S0); await p.click('#add'); await p.waitForTimeout(300);
      const l = await T.text(); assert.match(l, /Cliente Agg/); assert.doesNotMatch(l, /M:[0-9a-z]+/);
      await aggancio(T, S0); assert.match(await T.text(), /già nel viaggio R0001/); await p.click('#add'); assert.match(await p.locator('#terr').innerText(), /già nel viaggio R0001/);
      assert.deepEqual(T.errs, []);
    } finally { await T.close(); }
  });
  test(`UI V4.7.2 [${dev}]: compenso negativo rifiutato e messaggi non obsoleti nel percorso`, { skip }, async () => {
    const T = await open(dev); try {
      const p = T.page; await flow(T, { dir: 'scarico', mode: 'sgancio' });
      await p.evaluate(() => { document.querySelector('#advf').open = true; }); await p.fill('#tf [name=valore]', '-5'); await p.click('#add'); assert.match(await p.locator('#terr').innerText(), /Compenso non valido/);
      await p.fill('#tf [name=valore]', '80'); await p.click('#add'); await p.waitForTimeout(300); assert.match(await T.text(), /Viaggio V0001 salvato/);
      await T.nuovo(); await p.click('.dir.ex'); await p.click('[data-mode=sgancio]'); await T.next(); await T.next(); await T.next();
      await p.click('[data-go=modo]'); await p.click('[data-mode=diretto]'); await p.click('.dir.im'); await p.click('.dir.ex'); assert.equal(await p.locator('.flash').count(), 0, 'nessuna nota senza campi azzerati');
    } finally { await T.close(); }
  });
}
test('UI V4.7.2: modifica rapida del viaggio con date italiane e ora a 24 ore, controlli di validità', { skip }, async () => {
  const T = await open('desktop'); try {
    const p = T.page; await flow(T, { dir: 'scarico', mode: 'sgancio' }); await p.click('#add'); await p.waitForTimeout(300);
    await p.evaluate(() => document.querySelector('.vhb').click()); await p.click('[data-act=edit]');
    assert.equal(await p.inputValue('[data-qe] [name=dataIt]'), '05/01/2027'); assert.equal(await p.locator('[data-qe] input[type=date], [data-qe] input[type=time]').count(), 0);
    const sub = async () => { await p.evaluate(() => document.querySelector('[data-qe]').requestSubmit()); await p.waitForTimeout(150); };
    await p.fill('[data-qe] [name=dataIt]', '31/02/2027'); await sub(); assert.match(await p.locator('[data-qerr]').innerText(), /Data non valida/);
    await p.fill('[data-qe] [name=dataIt]', '10/02/2027'); await p.fill('[data-qe] [name=ora]', '8:00 PM'); await sub(); assert.match(await p.locator('[data-qerr]').innerText(), /Orario non valido/);
    await p.fill('[data-qe] [name=ora]', '7:05'); await p.fill('[data-qe] [name=valore]', '-1'); await sub(); assert.match(await p.locator('[data-qerr]').innerText(), /Compenso non valido/);
    await p.fill('[data-qe] [name=valore]', '50'); await sub(); assert.match(await T.text(), /Viaggio V0001 modificato/);
    await p.click('#vall').catch(() => {}); await p.evaluate(() => { const i = document.querySelector('#vdate'); i.value = '2027-02-10'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(200); assert.match(await T.text(), /07:05/);
  } finally { await T.close(); }
});

// ---- V4.7.3 ----
test('UI V4.7.3-1: percorrenze: nel riepilogo sono verificati tutti i tratti del viaggio', { skip }, async () => {
  const T = await open('desktop'); try {
    const p = T.page; await flow(T, { dir: 'scarico', mode: 'diretto' }); let vf = await p.locator('.vf').innerText();
    assert.match(vf, /Percorrenza[\s\S]*Non valutabile[\s\S]*ritiro→cliente, cliente→riconsegna/);
    await p.click('[data-go=modo]'); await p.click('.dir.im'); await p.click('[data-mode=sgancio]'); await T.next(); await p.fill('#tf [name=cliente]', 'Cliente S'); await T.site('Cliente S', 'Nola', 'Via 1'); await T.next(); await p.fill('#tf [name=ora]', '09:00'); await T.next(); await p.fill('#tf [name=compagnia]', 'MSC'); await p.selectOption('#tf [name=formato]', '40'); await T.next(); await T.pick('ritiro'); await T.next();
    vf = await p.locator('.vf').innerText(); assert.match(vf, /Non valutabile: tempo non registrato per ritiro→cliente/); assert.doesNotMatch(vf, /cliente→riconsegna/);
  } finally { await T.close(); }
});
test('UI V4.7.3-2: nave: nessun esito positivo con accettazione o cut-off mancanti', { skip }, async () => {
  const T = await open('desktop'); try {
    const p = T.page; await flow(T, { dir: 'carico', mode: 'diretto' }); await p.click('[data-go=container]');
    await p.evaluate(() => { document.querySelector('#bkc details.adv').open = true; });
    const save = async (a, z) => { await p.fill('#ac-a', a); await p.fill('#ac-z', z); await p.fill('#ac-n', 'MSC Test'); await p.click('#ac-save'); await p.waitForTimeout(250); await p.click('[data-go=riepilogo]'); const t = await p.locator('.vf li', { hasText: 'Nave' }).innerText(); await p.click('[data-go=container]'); await p.evaluate(() => { document.querySelector('#bkc details.adv').open = true; }); return t; };
    let t = await save('', '2027-01-04T10:00'); assert.match(t, /Non valutabile/); assert.match(t, /apertura accettazione mancante/); assert.doesNotMatch(t, /\bok\b/);
    t = await save('2027-01-03T08:00', ''); assert.match(t, /Non valutabile.*cut-off mancante/s);
    t = await save('2027-01-03T08:00', '2027-01-04T10:00'); assert.match(t, /MSC Test/); assert.doesNotMatch(t, /Non valutabile/);
  } finally { await T.close(); }
});
for (const dev of ['desktop', 'android', 'iphone']) test(`UI V4.7.3-3 [${dev}]: ricerca per sigillo valida anche cambiando data, filtro e vista`, { skip }, async () => {
  const T = await open(dev); try {
    const p = T.page; await flow(T, { dir: 'scarico', mode: 'sgancio' }); await p.click('#add'); await p.waitForTimeout(300);
    const n = () => p.locator('.vc:visible').count(), sleep = () => p.waitForTimeout(200);
    await p.fill('#vq', 'SL123456'); await sleep(); assert.equal(await n(), 1);
    await p.evaluate(() => { const i = document.querySelector('#vdate'); i.value = '2027-01-06'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(); assert.equal(await n(), 0, 'altra data: nessun viaggio');
    await p.evaluate(() => { const i = document.querySelector('#vdate'); i.value = '2027-01-05'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(); assert.equal(await p.inputValue('#vq'), 'SL123456'); assert.equal(await n(), 1, 'data tornata: ricerca per sigillo ancora valida');
    await p.getByRole('button', { name: 'Tutti', exact: true }).first().click(); await sleep(); assert.equal(await n(), 1, 'vista Tutti');
    await p.click('[data-f="q:import"]'); await sleep(); assert.equal(await n(), 1, 'filtro IMPORT'); await p.click('[data-f="q:export"]'); await sleep(); assert.equal(await n(), 0, 'filtro EXPORT');
    await p.click('[data-f="q:export"]'); await sleep(); await p.fill('#vq', 'zz-nessuno'); await sleep(); assert.equal(await n(), 0); assert.deepEqual(T.errs, []);
  } finally { await T.close(); }
});
test('UI V4.7.3-4: modifica rapida: niente booking dopo EXPORT→IMPORT, niente riconsegna dopo lo sgancio', { skip }, async () => {
  const T = await open('desktop'); try {
    const p = T.page; await flow(T, { dir: 'carico', mode: 'diretto' }); await p.click('#add'); await p.waitForTimeout(300);
    const open1 = async () => { await p.evaluate(() => { const b = document.querySelector('.vhb'); if (b.getAttribute('aria-expanded') !== 'true') b.click(); }); await p.click('[data-act=edit]'); };
    const sub = async () => { await p.evaluate(() => document.querySelector('[data-qe]').requestSubmit()); await p.waitForTimeout(250); };
    await p.evaluate(() => document.querySelector('.vhb').click()); assert.match(await p.locator('.vdet').innerText(), /BOOKING\s*BK123/i); await p.click('[data-act=edit]');
    await p.selectOption('[data-qe] [name=operazione]', 'scarico'); await sub(); assert.match(await T.text(), /azzerati.*Booking/); await open1(); assert.match(await p.locator('.vdet').innerText(), /BOOKING\s*—/i); assert.doesNotMatch(await T.text(), /BK123/);
    assert.doesNotMatch(await p.locator('.vdet').innerText(), /RICONSEGNA\s*da definire/i);
    await p.selectOption('[data-qe] [name=tipo]', 'sgancio'); await sub(); assert.match(await T.text(), /azzerati.*Riconsegna/); await open1(); assert.match(await p.locator('.vdet').innerText(), /RICONSEGNA\s*da definire/i);
    assert.deepEqual(T.errs, []);
  } finally { await T.close(); }
});

// ---- V4.7.4 ----
for (const dev of ['desktop', 'android', 'iphone']) test(`UI V4.7.4 [${dev}]: cancellando o modificando la ricerca dopo cambio di data, filtro o vista tornano tutti i risultati pertinenti`, { skip }, async () => {
  const T = await open(dev); try {
    const p = T.page, sleep = () => p.waitForTimeout(200), n = () => p.locator('.vc:visible').count(), q = async v => { await p.fill('#vq', v); await sleep(); }, date = async d => { await p.evaluate(d => { const i = document.querySelector('#vdate'); i.value = d; i.dispatchEvent(new Event('change', { bubbles: true })); }, d); await sleep(); };
    for (const [c, d, s, dir] of [['Cli A', '5/1/2027', 'SIGA1111', 'scarico'], ['Cli B', '5/1/2027', 'SIGB2222', 'carico'], ['Cli C', '6/1/2027', 'SIGC3333', 'scarico']]) { await flow(T, { dir, mode: 'sgancio', cliente: c, data: d, sigillo: s }); await p.click('#add'); await p.waitForTimeout(300); }
    const tutti = async () => { await p.getByRole('button', { name: 'Tutti', exact: true }).first().click(); await sleep(); };
    await tutti(); assert.equal(await n(), 3);
    await q('SIGA'); assert.equal(await n(), 1); await q(''); assert.equal(await n(), 3, 'ricerca cancellata');
    await q('SIG'); assert.equal(await n(), 3); await q('SIGB'); assert.equal(await n(), 1); await q('SIGC3'); assert.equal(await n(), 1); await q('SIGC'); await q('SIG'); assert.equal(await n(), 3, 'ricerca modificata');
    await p.getByRole('button', { name: 'Giorno', exact: true }).click(); await sleep(); await date('2027-01-05'); assert.equal(await n(), 2);
    await q('SIGC'); assert.equal(await n(), 0); await date('2027-01-06'); assert.equal(await n(), 1); await q(''); assert.equal(await n(), 1, 'giorno 06: solo C'); await date('2027-01-05'); assert.equal(await n(), 2, 'giorno 05: A e B');
    await q('SIGB'); await date('2027-01-06'); assert.equal(await n(), 0); await q(''); assert.equal(await n(), 1); await q('SIGA'); assert.equal(await n(), 0); await q('SIG'); assert.equal(await n(), 1); await q('');
    await date('2027-01-05'); await q('SIGA'); await p.click('[data-f="q:export"]'); await sleep(); assert.equal(await n(), 0); await q(''); assert.equal(await n(), 1, 'filtro EXPORT: solo B'); await q('SIGB'); assert.equal(await n(), 1); await q('SIGA'); assert.equal(await n(), 0);
    await p.click('[data-f=""]'); await sleep(); assert.equal(await n(), 1); await q(''); assert.equal(await n(), 2, 'filtro tolto: A e B');
    await q('SIGA'); await p.getByRole('button', { name: 'Settimana', exact: true }).click(); await sleep(); assert.equal(await n(), 1); await q(''); assert.equal(await n(), 3, 'vista settimana'); assert.equal(await p.inputValue('#vq'), ''); assert.deepEqual(T.errs, []);
  } finally { await T.close(); }
});
