import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { LTS_ENDPOINTS } from '../lts-client.mjs';
import { rig as rigD1, haMiniflareUI, UID, UID2 } from './ui-d1-rig.mjs';
/** V6.9: app candidata in Chromium su PC e smartphone emulati (Pixel 7, iPhone 13): lettore sp69, operatività condivisa D1 con ruoli, postazione piazzale senza account.
 *  Fixture isolate: Worker su D1 locale (Miniflare), LTS e RPC sp69 simulati. D1/Cron reali non coinvolti; senza D1_URL nessuna richiesta. */
const req = createRequire(import.meta.url); let pw = null; try { pw = req('playwright'); } catch {}
let browser = null, skip = !pw ? 'playwright assente' : !haMiniflareUI ? 'miniflare assente' : false; if (!skip) { try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; } }
const aperti = []; after(async () => { await browser?.close(); for (const a of aperti) await a(); });
const T = (n, f) => test(n, { skip, timeout: 240000 }, f);
const PC = { viewport: { width: 1366, height: 900 } }, MOBILE = () => pw.devices['Pixel 7'], IPHONE = () => ({ ...pw.devices['iPhone 13'], defaultBrowserType: undefined });
const RPC = 'https://' + new URL(LTS_ENDPOINTS.loginEndpoint).hostname + '/rest/v1/rpc/sp69_snapshot';
const cors = o => ({ 'access-control-allow-origin': o || '*', 'access-control-allow-headers': 'authorization, content-type, apikey', 'access-control-allow-methods': 'POST, OPTIONS' });
const msg = (p, sel = '#c69-msg') => p.textContent(sel);

T('predefinito: operatività condivisa e D1 spenti — nessuna richiesta, comandi disabilitati (PC e mobile)', async () => {
  for (const contesto of [PC, MOBILE()]) {
    const t = await rigD1(browser, aperti, { url: false, contesto }); await t.go('d1'); const x = await t.text();
    assert.match(x, /Operatività condivisa/); assert.match(x, /Non attivo/);
    for (const id of ['#c69-gest', '#c69-salva', '#c69-ev button[type=submit]']) assert.equal(await t.page.locator(id).isDisabled(), true, id);
    await t.page.waitForTimeout(1500); assert.equal(t.rete.n, 0); assert.deepEqual(t.errs, []);
  }
});

T('responsabile su PC crea la postazione; piazzale su smartphone senza account LTS: eventi confermati, offline con coda, ricariche senza doppioni, revoca immediata', async () => {
  const t = await rigD1(browser, aperti, { contesto: PC }); await t.db.prepare("INSERT INTO ruoli (spazio, utente_id, ruolo) VALUES ('lts', ?, 'admin')").bind(UID).run();
  await t.login(); await t.go('d1'); await t.page.click('#c69-gest'); await t.page.waitForSelector('#c69-pnuova');
  await t.page.fill('#c69-pnome', 'Piazzale Nord'); await t.page.click('#c69-pnuova'); const codice = (await t.page.textContent('#c69-codice')).trim(); assert.match(codice, /^[a-f0-9]{64}$/);
  const m = await t.nuovo(MOBILE()); await m.go('d1');
  await m.page.fill('#c69-seg', codice); await m.page.click('#c69-salva'); await m.page.waitForFunction(() => /abilitato/.test(document.querySelector('#c69-msg').textContent));
  const ev = async (tipo, container, conferma = false) => { await m.page.selectOption('#c69-ev select[name=tipo]', tipo); await m.page.fill('#c69-ev input[name=container]', container); if (conferma) await m.page.check('#c69-ev input[name=conferma]'); await m.page.click('#c69-ev button[type=submit]'); await m.page.waitForSelector('#c69:not([aria-busy])', { timeout: 20000 }); return msg(m.page); };
  const n0 = m.rete.n; assert.match(await ev('aggancio', 'MSCU1234566'), /conferma fisica/); assert.match(await ev('arrivo', 'MSC12'), /non valido/); assert.match(await ev('arrivo', 'MSCU1234567'), /cifra di controllo/); assert.equal(m.rete.n, n0, 'errori locali: nessuna richiesta');
  assert.match(await ev('aggancio', 'mscu 1234566', true), /^Evento registrato/); assert.match(await m.page.textContent('#c69-lista'), /MSCU1234566/);
  m.rete.offline = true; assert.match(await ev('arrivo', 'TGHU7654320'), /in coda: rete assente.*Nessun evento perso/);
  for (let i = 0; i < 40; i++) { await m.avvia(); }
  await m.go('d1'); m.rete.offline = false; await m.page.evaluate(() => dispatchEvent(new Event('online')));
  const conta = c => t.db.prepare("SELECT COUNT(*) AS n FROM osservazioni WHERE json_extract(body, '$.container') = ?").bind(c).first().then(r => r.n);
  await t.attendi(async () => (await conta('TGHU7654320')) === 1); await m.page.evaluate(() => dispatchEvent(new Event('online'))); await m.page.waitForTimeout(800);
  assert.deepEqual([await conta('TGHU7654320'), await conta('MSCU1234566')], [1, 1], 'nessun doppione dopo 40 ricariche e ripresa');
  assert.ok(m.rete.richieste.every(r => r.p !== '/v1/auth/login'), 'mai login LTS sul piazzale');
  const righe = await m.page.textContent('#c69-lista'); assert.doesNotMatch(righe, /€|compens|tariff|CLIENTE/i); assert.match(righe, /TGHU7654320/);
  // V6.9.1: il ritorno della rete non cancella il modulo in compilazione né ignora un evento inviato durante la ripresa.
  await m.page.selectOption('#c69-ev select[name=tipo]', 'sgancio'); await m.page.fill('#c69-ev input[name=sede]', 'Nord'); await m.page.fill('#c69-ev input[name=container]', 'CSQU3054383');
  await m.ctx.route('**/v1/pull**', async r => { await new Promise(x => setTimeout(x, 700)); await r.fallback(); }); const modulo = () => m.page.evaluate(() => [...['tipo', 'container', 'sede'].map(n => document.querySelector(`#c69-ev [name=${n}]`).value), document.activeElement.name]);
  let letto = m.page.waitForResponse(/v1\/pull/); await m.page.evaluate(() => dispatchEvent(new Event('online'))); await letto; await m.page.waitForTimeout(200); assert.deepEqual(await modulo(), ['sgancio', 'CSQU3054383', 'Nord', 'container']);
  letto = m.page.waitForRequest(/v1\/pull/); await m.page.evaluate(() => dispatchEvent(new Event('online'))); await letto; await m.page.click('#c69-ev button[type=submit]'); await t.attendi(async () => (await conta('CSQU3054383')) === 1); await m.page.waitForSelector('#c69:not([aria-busy])'); assert.match(await msg(m.page), /^Evento registrato/); await m.ctx.unroute('**/v1/pull**');
  // Revoca dal responsabile: la postazione smette subito di scrivere (gli eventi restano in coda, nessuna perdita).
  await t.go('d1'); await t.page.click('#c69-gest'); await t.page.waitForSelector('#c69 [data-revoca]');
  await t.page.locator('#c69 tr', { hasText: 'Piazzale Nord' }).locator('[data-revoca]').click(); await t.page.waitForFunction(() => /revocato/.test(document.querySelector('#c69-msg').textContent));
  assert.match(await ev('consegna', 'TGHU7654320'), /in coda: postazione revocata.*Nessun evento perso/); assert.equal(await conta('TGHU7654320'), 1);
  assert.deepEqual([...t.errs, ...m.errs], []);
});

T('postazioni: coda isolata per codice (cambio codice e «Dimentica» non riattribuiscono eventi); rifiuto 400 mai «registrato», conservato e riproponibile (Pixel 7)', async () => {
  const t = await rigD1(browser, aperti, { contesto: PC }); await t.db.prepare("INSERT INTO ruoli (spazio, utente_id, ruolo) VALUES ('lts', ?, 'admin')").bind(UID).run();
  await t.login(); await t.go('d1'); await t.page.click('#c69-gest'); await t.page.waitForSelector('#c69-pnuova'); const codici = [];
  for (const nome of ['Nord', 'Sud']) { await t.page.fill('#c69-pnome', nome); await t.page.click('#c69-pnuova'); await t.page.waitForFunction(n => document.querySelector('#c69-codice') && document.body.innerText.includes('«' + n + '»'), nome); codici.push((await t.page.textContent('#c69-codice')).trim()); }
  const m = await t.nuovo(MOBILE()); await m.go('d1'); const conta = c => t.db.prepare("SELECT COUNT(*) AS n FROM osservazioni WHERE json_extract(body, '$.container') = ?").bind(c).first().then(r => r.n);
  const usa = async cod => { await m.page.fill('#c69-seg', cod); await m.page.click('#c69-salva'); await m.page.waitForSelector('#c69:not([aria-busy])', { timeout: 20000 }); return msg(m.page); };
  const ev = async (tipo, container) => { await m.page.selectOption('#c69-ev select[name=tipo]', tipo); await m.page.fill('#c69-ev input[name=container]', container); await m.page.click('#c69-ev button[type=submit]'); await m.page.waitForSelector('#c69:not([aria-busy])', { timeout: 20000 }); return msg(m.page); };
  assert.match(await usa(codici[0]), /abilitato/); m.rete.offline = true; assert.match(await ev('arrivo', 'CSQU3054383'), /in coda: rete assente/);
  await m.page.click('#c69-oblio'); await m.page.waitForSelector('#c69:not([aria-busy])'); assert.match(await msg(m.page), /1 eventi non inviati restano conservati per quella postazione/);
  m.rete.offline = false; assert.match(await usa(codici[1]), /abilitato/); await m.page.evaluate(() => dispatchEvent(new Event('online'))); await m.page.waitForTimeout(800);
  for (let i = 0; i < 5; i++) await m.avvia(); await m.go('d1'); await m.page.waitForTimeout(800);
  assert.equal(await conta('CSQU3054383'), 0, 'evento di Nord mai inviato con il codice di Sud'); assert.equal(await m.page.locator('#c69-pend').count(), 0);
  assert.match(await ev('sgancio', 'TGHU7654320'), /^Evento registrato/);
  // Rifiuto del server (simulato su una sola richiesta): esito specifico, mai «registrato»; resta tra i rifiutati e si ripropone senza doppioni.
  let blocca = true; await m.ctx.route('http://d1.local/v1/push', r => (blocca ? (blocca = false, r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ errore: 'piazzale: valore non valido' }) })) : r.fallback()));
  const x = await ev('consegna', 'MSCU2222220'); assert.match(x, /NON registrato, rifiutato: piazzale: valore non valido/); assert.doesNotMatch(x, /^Evento registrato/);
  assert.match(await m.page.textContent('#c69-pend'), /MSCU2222220 — rifiutato: piazzale: valore non valido/); assert.equal(await conta('MSCU2222220'), 0);
  // Accesso e uscita LTS di un altro utente sullo stesso dispositivo: coda e rifiuti della postazione restano (archivio del dispositivo, non dell'account).
  await m.login('2'); await m.go('d1'); await m.page.waitForSelector('#c69 [data-ripr]'); await m.page.evaluate(() => window.__ltsGo('lts')); await m.page.waitForTimeout(300);
  assert.equal(await m.page.locator('#l-out').count(), 1, 'utente LTS collegato'); await m.page.click('#l-out'); await m.page.waitForTimeout(800);
  await m.avvia(); await m.go('d1'); await m.page.waitForSelector('#c69 [data-ripr]'); await m.page.click('#c69 [data-ripr]'); await m.page.waitForSelector('#c69:not([aria-busy])');
  assert.equal(await conta('MSCU2222220'), 1); assert.equal(await m.page.locator('#c69-pend').count(), 0); assert.equal(await conta('TGHU7654320'), 1);
  // Ritorno a Nord: il suo evento parte con il suo codice, una volta sola.
  assert.match(await usa(codici[0]), /abilitato/); await t.attendi(async () => (await conta('CSQU3054383')) === 1); await usa(codici[0]); assert.equal(await conta('CSQU3054383'), 1);
  assert.deepEqual([...t.errs, ...m.errs], []);
});

T('PC e iPhone nello stesso spazio: ruolo dal server, viaggi condivisi, stesso container conteso da due dispositivi → un solo viaggio vivo, nessuna perdita locale', async () => {
  const t = await rigD1(browser, aperti, { contesto: PC });
  for (const [u, r] of [[UID, 'admin'], [UID2, 'programmatore']]) await t.db.prepare("INSERT INTO ruoli (spazio, utente_id, ruolo) VALUES ('lts', ?, ?)").bind(u, r).run();
  const i = await t.nuovo(IPHONE()); const attiva = async (d, ph) => { await d.login(ph); await d.go('d1'); await d.page.fill('#d1-spz', 'lts'); await d.page.dispatchEvent('#d1-spz', 'change'); await d.page.waitForFunction(() => /Spazio condiviso/.test(document.querySelector('#d1-msg').textContent)); await d.page.click('#d1-on'); await d.attendi(async () => /Attivo/.test(await d.page.textContent('#d1-msg'))); };
  await attiva(t, '1'); await attiva(i, '2');
  const crea = (d, n, container) => d.page.evaluate(async ({ n, container }) => { const { S } = window.__lts.t; S.trips.push({ id: 'V' + n, uid: '00000000-0000-4000-9000-' + String(n).padStart(12, '0'), uv: 2, cliente: 'CLIENTE ' + n, data: '2027-03-05', formato: '40', container }); await window.__lts.flush(); }, { n, container });
  await crea(t, 1, 'MSCU3333336'); await t.attendi(async () => (await t.viaggi()).some(v => v.uid.startsWith('S:lts|')));
  await i.page.click('#d1-sync'); await i.attendi(() => i.page.evaluate(() => window.__lts.t.S.trips.some(x => x.container === 'MSCU3333336')));
  await Promise.all([crea(t, 7, 'MSCU5555559'), crea(i, 8, 'MSCU5555559')]); await t.page.waitForTimeout(3000); await Promise.all([t.page.click('#d1-sync'), i.page.click('#d1-sync')]); await t.page.waitForTimeout(2500);
  const vivi = (await t.db.prepare("SELECT uid FROM viaggi WHERE eliminato = 0 AND json_extract(body, '$.container') = 'MSCU5555559'").all()).results; assert.equal(vivi.length, 1, 'un solo viaggio vivo per container');
  for (const [d, n] of [[t, 7], [i, 8]]) assert.equal(await d.page.evaluate(n => window.__lts.t.S.trips.some(x => x.id === 'V' + n), n), true, 'nessuna perdita locale');
  assert.deepEqual([...t.errs, ...i.errs], []);
});

T('lettore sp69 nell’app: memoria permanente aggregata e stato obsoleto dichiarato (PC e mobile)', async () => {
  for (const contesto of [PC, MOBILE()]) {
    let fase = 'ok', chiamate = 0;
    const t = await rigD1(browser, aperti, { url: false, contesto, prima: async ({ ctx }) => ctx.route(RPC, r => {
      const q = r.request(); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors(q.headers().origin) }); chiamate++;
      const v = JSON.parse(q.postData() || '{}').p_version;
      return r.fulfill({ status: 200, headers: cors(q.headers().origin), json: fase === 'ok' || v !== 4
        ? { version: 4, enabled: true, lastOk: new Date().toISOString(), lastAttempt: new Date().toISOString(), anomaly: null, next: null, unchanged: false, rows: [{ kind: 'site', key: 'site:maps:1', data: { name: 'Cliente cloud', city: 'Napoli', address: 'Via A' } }, { kind: 'driver', key: 'driver:1', data: { id: '00000000-0000-4000-8000-000000000111', name: 'Autista Cloud', status: 'active', archivio: false } }],
          memory: { viaggi: 18200, autisti: 24, autistiInattivi: 1, viaggiInattivi: 728, giorniConDati: 365, autistaGiorni: 8000, clienti: 60, localita: 25, importoRegistrato: 61403800, importiMancanti: 12, senzaImporto: 3, mediaGiornoAutista: 7675, giorniObiettivo: 100, giornateIncomplete: 12, mesiObiettivo: 10, autistaMesi: 290, mesiIncompleti: 5, dal: '2025-01-01', al: '2025-12-31', perGiornoSettimana: [1, 1, 1, 1, 1, 1, 1], minutiDedotti: 0 } }
        : { version: 4, enabled: true, lastOk: new Date(Date.now() - 3600e3).toISOString(), lastAttempt: new Date().toISOString(), anomaly: 'INCOMPLETO', unchanged: true, rows: [], next: null } });
    }) });
    await t.login(); assert.equal(chiamate, 0, 'nessuna lettura cloud senza comando'); await t.page.click('#l-cloud-mode'); await t.page.waitForSelector('#l-apply'); await t.page.click('#l-apply');
    await t.page.getByText('Dati recuperati', { exact: true }).waitFor(); const x = await t.text();
    assert.match(x, /Memoria permanente \(cloud\)/); assert.match(x, /18200/); assert.match(x, /2025-01-01 → 2025-12-31/);
    fase = 'obsoleto'; await t.page.click('#l-cloud-read'); await t.page.waitForFunction(() => /marcato obsoleto/.test(document.body.innerText)); assert.match(await t.text(), /Attenzione/);
    assert.deepEqual(t.errs, []);
  }
});
