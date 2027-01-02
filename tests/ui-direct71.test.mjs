import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { LTS_ENDPOINTS } from '../lts-client.mjs';
import { rig, haMiniflareUI } from './ui-d1-rig.mjs';
/** V7.1: accesso diretto nell'app su PC, Android (Pixel 7) e iPhone 13 emulati. Supabase Auth e RPC sp71 simulati, dati sintetici; D1 spento, nessun Cron.
 *  Pilot temporaneo online-only; le regressioni legacy usano esplicitamente le modalità OFF o non-pilot. */
const req = createRequire(import.meta.url); let pw = null; try { pw = req('playwright'); } catch {}
let browser = null, skip = !pw ? 'playwright assente' : !haMiniflareUI ? 'miniflare assente' : false; if (!skip) { try { browser = await pw.chromium.launch({ timeout: 15000, ...(process.env.LTS_QA_CHROMIUM_PATH ? { executablePath: process.env.LTS_QA_CHROMIUM_PATH, args: ['--no-sandbox'] } : {}) }); } catch { skip = 'Chromium assente'; } }
const aperti = []; after(async () => { await browser?.close(); for (const a of aperti) await a(); });
const HOST = new URL(LTS_ENDPOINTS.loginEndpoint).hostname, ROOT = new URL('..', import.meta.url).pathname;
const DEV = { PC: () => ({ viewport: { width: 1366, height: 900 } }), Android: () => pw.devices['Pixel 7'], iPhone: () => ({ ...pw.devices['iPhone 13'], defaultBrowserType: undefined }) };
const UID = '00000000-0000-4000-8000-000000000071', UIDB = '00000000-0000-4000-8000-000000000072';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, apikey', 'access-control-allow-methods': 'GET, POST, OPTIONS' };

function supabase() {
  const S = { tok: new Map(), ambiti: { [UID]: ['clienti', 'autisti', 'tariffe', 'storico'], [UIDB]: ['clienti'] }, gen: 1, n: 0, log: [], giu: false, enabled: true };
  const utenti = { 'pianifica@prova.test': UID, 'altro@prova.test': UIDB };
  const rows = { [UID]: [{ key: 'driver:' + UID, kind: 'driver', data: { id: UID, name: 'Autista Prova', status: 'active' } }, { key: 'extra:adr', kind: 'extra', data: { serviceKey: 'adr', cents: 1000 } },
    { key: 'site:manual:1', kind: 'site', data: { name: 'Cliente Prova', city: 'Nola' } }, { key: 'tariff:1', kind: 'tariff', data: { id: 't1', client: 'CLIENTE PROVA', city: 'NOLA', cents: 5000 } }],
    [UIDB]: [{ key: 'site:manual:2', kind: 'site', data: { name: 'Cliente Bravo', city: 'Acerra' } }] };
  const nuovo = (uid, aal) => { const t = 'header.' + Buffer.from(JSON.stringify({iss:'https://'+HOST+'/auth/v1',role:'authenticated',sub:uid,aal})).toString('base64url')+'.tok-'+ ++S.n; S.tok.set(t, { uid, aal }); S.tok.set('r' + t, { uid, aal, ref: true }); return { access_token: t, refresh_token: 'r' + t, expires_in: 3600, user: { id: uid, factors: [{ id: 'f1', factor_type: 'totp', status: 'verified' }] } }; };
  S.rows=rows;
  const kind = { site: 'clienti', driver: 'autisti', tariff: 'tariffe', extra: 'tariffe' };
  return { S, async route(r) {
    const q = r.request(), u = new URL(q.url()); if (!u.pathname.startsWith('/auth/v1/') && !u.pathname.startsWith('/rest/v1/rpc/sp71')) return r.fallback();
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    if (S.giu) return r.abort('internetdisconnected');
    const b = JSON.parse(q.postData() || '{}'), t = (q.headers().authorization || '').slice(7), x = S.tok.get(t), send = (j, status = 200) => r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(j) });
    S.log.push(u.pathname + u.search);
    if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') return utenti[b.email] && b.password === 'segreta' ? send(nuovo(utenti[b.email], 'aal1')) : send({}, 400);
    if (u.pathname === '/auth/v1/token') { const y = S.tok.get(b.refresh_token); if (!y?.ref) return send({}, 400); S.tok.delete(b.refresh_token); return send(nuovo(y.uid, y.aal)); }
    if (u.pathname === '/auth/v1/user') return x && !x.ref ? send({id:x.uid,factors:[{id:'f1',factor_type:'totp',status:'verified'}]}) : send({},401);
    if (u.pathname.endsWith('/challenge')) return x ? send({ id: 'c1' }) : send({}, 401);
    if (u.pathname.endsWith('/verify')) return x && b.code === '123456' ? send(nuovo(x.uid, 'aal2')) : send({}, 422);
    if (u.pathname === '/auth/v1/logout') { S.tok.delete(t); return send({}); }
    if (!x || x.ref) return send({}, 401); const sc = S.ambiti[x.uid] ?? []; if (x.aal !== 'aal2' || !sc.length) return send({}, 403);
    const all=rows[x.uid].filter(y=>sc.includes(kind[y.kind])), unchanged=!b.p_after&&b.p_version===S.gen, start=b.p_after?all.findIndex(y=>y.key===b.p_after)+1:0;
    const righe = !S.enabled || unchanged ? [] : all.slice(start,start+8);
    return send({ version: S.gen, enabled: S.enabled, lastOk: new Date().toISOString(), lastAttempt: new Date().toISOString(), anomaly: null, rows: righe, next: !unchanged&&S.enabled&&start+8<all.length?righe.at(-1).key:null, unchanged, scopes: sc,
      memory: !b.p_after&&sc.includes('storico') ? { viaggi: S.full?759:42, autisti: 1, autistiInattivi: 0, viaggiInattivi: 0, giorniConDati: 5, autistaGiorni: 5, clienti: 1, localita: 1, importiMancanti: 0, senzaImporto: 0, giorniObiettivo: 0, giornateIncomplete: 0, mesiObiettivo: 0, autistaMesi: 1, mesiIncompleti: 0, minutiDedotti: 0, importoRegistrato: 1, mediaGiornoAutista: 1, dal: '2027-01-01', al: '2027-01-05', perGiornoSettimana: [1, 1, 1, 1, 1, 0, 0] } : null });
  } };
}
async function banco(contesto, attivo = true, controllato = false) {
  const sb = supabase(), t = await rig(browser, aperti, { url: false, contesto, prima: async ({ ctx }) => {
    await ctx.route('**/direct71.mjs', async r => r.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(ROOT + 'direct71.mjs', 'utf8').replace('export const ATTIVO71 = true;', 'export const ATTIVO71 = '+attivo+';').replace('export const PILOTA71 = true;', 'export const PILOTA71 = '+controllato+';').replace(/export const FINE71 = '[^']+';/, 'export const FINE71 = '+JSON.stringify(new Date(Date.now()+3600000).toISOString())+';') }));
    await ctx.route('https://' + HOST + '/**', r => sb.route(r));
  } });
  const scheda = p => {
    const attendi = re => p.waitForFunction(re => new RegExp(re).test(document.querySelector('#a71-msg')?.textContent ?? ''), re.source);
    const go = async v => { await p.evaluate(v => window.__ltsGo(v), v); await p.waitForTimeout(250); };
    const entra = async (email = 'pianifica@prova.test', fine = /Snapshot aggiornato/) => { await go('d1'); await p.fill('#a71-email', email); await p.fill('#a71-pw', 'segreta'); await p.click('#a71-login button'); await attendi(/codice Authenticator/);
      await p.fill('#a71-code', '123456'); await p.click('#a71-mfa button'); if (fine) await attendi(fine); };
    /** Sorgente unica dell'app: Home, clienti, autisti, tariffe, memoria. */
    const app = () => p.evaluate(() => { const { S } = window.__lts.t; return { live: !!S.live?.idx, sedi: S.locations.filter(l => l.fonte === 'lts').map(l => l.cliente || l.nome).sort(), autisti: S.drivers.filter(d => d.fonte === 'lts').map(d => d.nome), tariffe: S.live?.idx?.tariffs?.length ?? S.live?.idx?.tariffe?.length ?? null, viaggi: S.trips.map(x => x.id) }; });
    const pronta = () => p.waitForFunction(() => window.__lts?.st().ready);
    const leggi = async (re = /Snapshot aggiornato/) => { await p.evaluate(() => { document.querySelector('#a71-msg').textContent = ''; }); await p.click('#a71-leggi'); await attendi(re); await p.waitForFunction(() => !document.querySelector('#a71[aria-busy]')); };
    return { p, attendi, go, entra, app, leggi, ricarica: async () => { await p.reload(); await pronta(); await p.waitForTimeout(400); }, n: id => p.textContent(id).then(s => s.trim()), text: () => p.evaluate(() => document.body.innerText) };
  };
  return { ...t, sb, a: scheda(t.page), scheda, pronta: p => p.waitForFunction(() => window.__lts?.st().ready) };
}
const T = (n, f) => test(n, { skip, timeout: 240000 }, f);

T('configurazione spenta: nessuna richiesta a Supabase Auth o sp71, comandi disabilitati (PC)', async () => {
  const t = await banco(DEV.PC(), false); await t.go('d1'); assert.match(await t.text(), /Accesso diretto Smart Planning[\s\S]*Non attivo/);
  assert.equal(await t.page.locator('#a71-email').isDisabled(), true); await t.page.waitForTimeout(800); assert.deepEqual([t.sb.S.log, t.errs], [[], []]);
});

for (const [nome, dev] of Object.entries(DEV)) T(`${nome}: Direct Sync senza LTS Admin alimenta l’app; ricarica/offline; ambiti; uscita, revoca, cambio account e schede concorrenti segregati; bozza intatta`, async () => {
  const t = await banco(dev()), a = t.a; await a.entra();
  assert.deepEqual([await a.n('#a71-gen'), await a.n('#a71-n-site'), await a.n('#a71-n-driver'), await a.n('#a71-n-tariff'), await a.n('#a71-storico')], ['1', '1', '1', '1 · 1', '42']);
  assert.ok(t.rete.richieste.every(r => !/lts-phone-auth/.test(r.p)), 'nessun accesso amministratore LTS');
  const pieno = { live: true, sedi: ['Cliente Prova'], autisti: ['Autista Prova'] }, vuoto = { live: false, sedi: [], autisti: [] }, sel = x => ({ live: x.live, sedi: x.sedi, autisti: x.autisti });
  assert.deepEqual(sel(await a.app()), pieno, 'clienti e autisti nella sorgente unica');
  await a.go('clienti'); assert.match(await a.text(), /Cliente Prova/); await a.go('lts'); assert.match(await a.text(), /Memoria permanente \(cloud\)[\s\S]*42/); await a.go('dash'); assert.doesNotMatch(await a.text(), /LTS non connesso/);
  // Dati locali dell'account e ricariche: la sessione della scheda riprende (rinnovo), i dati tornano senza nuovo accesso.
  await t.nuovoViaggio(1); for (let i = 0; i < 2; i++) { await a.ricarica(); await a.go('d1'); await a.attendi(/Snapshot aggiornato/); }
  assert.deepEqual([sel(await a.app()), (await a.app()).viaggi], [pieno, ['V1']]);
  // Ricarica con Supabase irraggiungibile, poi rete assente: dati salvati di questo account, da riconfermare.
  t.sb.S.giu = true; await a.ricarica(); await a.go('d1'); await t.ctx.setOffline(true); await a.go('dash'); await a.go('d1'); assert.match(await a.text(), /Rete assente[\s\S]*da riconfermare/); assert.deepEqual(sel(await a.app()), pieno);
  await t.ctx.setOffline(false); t.sb.S.giu = false; await a.leggi();
  // Ambiti ridotti a generazione invariata: tariffe, autisti e storico tolti subito dall'app.
  t.sb.S.ambiti[UID] = ['clienti']; await a.leggi();
  assert.deepEqual([await a.n('#a71-n-driver'), await a.n('#a71-n-tariff'), await a.n('#a71-storico'), await a.n('#a71-ambiti')], ['0', '0 · 0', '—', 'Clienti e sedi']);
  assert.deepEqual(sel(await a.app()), { ...pieno, autisti: [] }); await a.go('lts'); assert.doesNotMatch(await a.text(), /Memoria permanente \(cloud\)/);
  t.sb.S.ambiti[UID] = ['clienti', 'autisti', 'tariffe', 'storico']; await a.go('d1'); await a.leggi(); assert.deepEqual(sel(await a.app()), pieno);
  // Scheda concorrente senza sessione: nessun dato Direct Sync di A.
  const p2 = await t.ctx.newPage(); await p2.goto(t.origin + '/'); const b = t.scheda(p2); await t.pronta(p2); await b.go('d1');
  assert.equal(await p2.locator('#a71-vuoto').count(), 1); assert.deepEqual(sel(await b.app()), vuoto);
  // Bozza aperta durante uscita: intatta. Uscita: dati di A tolti dall'app, conservati per A.
  await a.go('nuovo'); await a.p.click('#tf .dir.ex'); await a.p.evaluate(() => { document.querySelector('#advf').open = true; }); await a.p.fill('#tf [name=booking]', 'BK71');
  await a.go('d1'); await a.p.click('#a71-esci'); await a.attendi(/Uscito/); assert.deepEqual(sel(await a.app()), vuoto); assert.equal(await a.p.locator('#a71-vuoto').count(), 1);
  assert.doesNotMatch(await a.p.evaluate(() => sessionStorage.getItem('lts-sp-bozze-v1') || ''), /BK71/, 'uscita esplicita: nessuna bozza Direct persistita');
  await a.go('nuovo'); await a.p.evaluate(() => { const d = document.querySelector('#advf'); if (d) d.open = true; }); assert.equal(await a.p.inputValue('#tf [name=booking]'), 'BK71', 'bozza intatta');
  await a.ricarica(); await a.go('d1'); assert.equal(await a.p.locator('#a71-vuoto').count(), 1, 'dopo uscita e ricarica: nessun dato di A'); assert.deepEqual(sel(await a.app()), vuoto);
  // Cambio account: B (senza cache, solo clienti) nella seconda scheda; archivio del dispositivo passa a B, la scheda 1 si ricarica senza dati di A.
const ric = [p2.waitForEvent('load'), a.p.waitForEvent('load')]; await b.entra('altro@prova.test', null); await Promise.all(ric); await t.pronta(p2); await b.go('d1'); await b.attendi(/Snapshot aggiornato/);
  assert.deepEqual(sel(await b.app()), { live: true, sedi: ['Cliente Bravo'], autisti: [] }); assert.deepEqual((await b.app()).viaggi, [], 'viaggi di A non visibili a B');
  await t.pronta(a.p); await a.p.waitForTimeout(300); await a.go('d1'); assert.deepEqual([sel(await a.app()), (await a.app()).viaggi], [vuoto, []], 'scheda 1 senza sessione: archivio di B, nessun dato di A né di B');
  // A rientra: ritrova i suoi dati locali e lo snapshot; B revocato in seguito non vede più nulla.
  const ric2 = [p2.waitForEvent('load'), a.p.waitForEvent('load')]; await a.entra('pianifica@prova.test', null); await Promise.all(ric2); await t.pronta(a.p); await a.go('d1'); await a.attendi(/Snapshot aggiornato/); assert.deepEqual([sel(await a.app()), (await a.app()).viaggi], [pieno, ['V1']]);
  await t.pronta(p2); await b.go('d1'); assert.equal(await p2.locator('#a71-vuoto').count(), 1, 'scheda di B: archivio di A ⇒ sessione di B chiusa'); assert.match(await b.text(), /archivio di un altro account/);
  // Revoca di A (403): dati tolti dall'app e nascosti anche dopo la ricarica; dati locali conservati.
  t.sb.S.ambiti[UID] = []; t.sb.S.gen = 2; await a.go('d1'); await a.leggi(/Accesso revocato/); assert.deepEqual(sel(await a.app()), vuoto);
  await a.ricarica(); await a.go('d1'); assert.equal(await a.p.locator('#a71-vuoto').count(), 1); assert.deepEqual((await a.app()).viaggi, ['V1']);
  const idb = await a.p.evaluate(() => new Promise(res => { const r = indexedDB.open('lts-sp-direct71'); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').getAll(); q.onsuccess = () => res(JSON.stringify(q.result)); }; }));
  assert.doesNotMatch(idb, /tok\d|segreta|"access|refresh/, 'nessuna credenziale in IndexedDB'); assert.deepEqual(t.errs, []);
});

T('PC, due schede dello stesso account: 403 nella seconda nasconde subito anche la prima (avviso tra schede), bozza intatta, riabilitazione solo con nuovo accesso autorizzato', async () => {
  const t = await banco(DEV.PC()), a = t.a; await a.entra(); await t.nuovoViaggio(1);
  const p2 = await t.ctx.newPage(); await p2.goto(t.origin + '/'); await t.pronta(p2); const b = t.scheda(p2); await b.entra();
  const pieno = { live: true, sedi: ['Cliente Prova'], autisti: ['Autista Prova'] }, vuoto = { live: false, sedi: [], autisti: [] }, sel = x => ({ live: x.live, sedi: x.sedi, autisti: x.autisti });
  assert.deepEqual([sel(await a.app()), sel(await b.app())], [pieno, pieno]);
  // Bozza aperta nella prima scheda.
  await a.go('nuovo'); await a.p.click('#tf .dir.ex'); await a.p.evaluate(() => { document.querySelector('#advf').open = true; }); await a.p.fill('#tf [name=booking]', 'BK72'); await a.p.fill('#tf [name=cliente]', 'Cliente Prova');
  const ridotta = await a.p.evaluate(() => sessionStorage.getItem('lts-sp-bozze-v1')); assert.match(ridotta, /direct71/); assert.doesNotMatch(ridotta, /Cliente Prova|segreta|refresh/);
  const n = t.sb.S.log.length; t.sb.S.ambiti[UID] = []; t.sb.S.gen = 2; await b.go('d1'); await b.leggi(/Accesso revocato/);
  await a.p.waitForFunction(() => !window.__lts.t.S.live); assert.deepEqual(sel(await a.app()), vuoto, 'prima scheda: dati ritirati senza una propria richiesta');
  assert.equal(t.sb.S.log.slice(n).filter(x => /sp71/.test(x)).length, 1, 'una sola richiesta: quella della seconda scheda');
  assert.equal(await a.p.inputValue('#tf [name=booking]'), 'BK72', 'bozza intatta'); assert.notEqual(await a.p.inputValue('#tf [name=cliente]'), 'Cliente Prova', 'nome importato ritirato dalla vista dopo revoca'); assert.deepEqual((await a.app()).viaggi, ['V1']);
  await a.go('d1'); assert.equal(await a.p.locator('#a71-login').count(), 1, 'sessione della prima scheda chiusa'); assert.equal(await a.p.locator('#a71-vuoto').count(), 1);
  await a.ricarica(); await a.go('d1'); assert.equal(await a.p.locator('#a71-vuoto').count(), 1, 'dopo la ricarica: ancora nascosti');
  // Nuova autorizzazione: solo il nuovo accesso riabilita; la seconda scheda resta senza dati finché non rientra.
  t.sb.S.ambiti[UID] = ['clienti']; await a.entra('pianifica@prova.test', null); await a.p.waitForFunction(() => document.querySelector('#tf [name=booking]')?.value === 'BK72'); assert.equal(await a.p.inputValue('#tf [name=cliente]'), 'Cliente Prova', 'bozza ricomposta solo dopo nuovo accesso dello stesso account'); await a.go('d1'); await a.attendi(/Snapshot aggiornato/); assert.deepEqual(sel(await a.app()), { ...pieno, autisti: [] }); await b.go('d1'); assert.equal(await p2.locator('#a71-vuoto').count(), 1);
  assert.deepEqual(t.errs, []);
});

T('PC: dopo la sola password nessuna credenziale nella scheda; ricarica con Supabase irraggiungibile senza snapshot precedente; MFA completata la ripristina', async () => {
  const t = await banco(DEV.PC()), a = t.a; await a.entra(); await a.go('d1'); await a.p.click('#a71-esci'); await a.attendi(/Uscito/);
  const chiave = () => a.p.evaluate(() => sessionStorage.getItem('lts-sp-direct71-v1')), sel = x => ({ live: x.live, sedi: x.sedi });
  await a.p.fill('#a71-email', 'pianifica@prova.test'); await a.p.fill('#a71-pw', 'segreta'); await a.p.click('#a71-login button'); await a.attendi(/codice Authenticator/);
  assert.equal(await chiave(), null, 'nessuna credenziale prima dell’Authenticator');
  t.sb.S.giu = true; const n = t.sb.S.log.length; await a.ricarica(); await a.go('d1');
  assert.deepEqual([await a.p.locator('#a71-login').count(), await a.p.locator('#a71-vuoto').count(), sel(await a.app()), t.sb.S.log.length], [1, 1, { live: false, sedi: [] }, n]);
  t.sb.S.giu = false; await a.entra(); assert.match(await chiave(), /"aal":"aal2"/); t.sb.S.giu = true; await a.ricarica(); await a.go('d1');
  assert.match(await a.text(), /da riconfermare/); assert.deepEqual(sel(await a.app()), { live: true, sedi: ['Cliente Prova'] }); assert.deepEqual(t.errs, []);
});

for (const [nome, dev] of Object.entries(DEV)) T(`${nome}: bozza Direct Sync riprende nella stessa scheda dopo ricarica online e rete assente`, async () => {
  const t = await banco(dev()), a = t.a; await a.entra();
  const booking = async () => { await a.go('nuovo'); await a.p.evaluate(() => { const d = document.querySelector('#advf'); if (d) d.open = true; }); return a.p.inputValue('#tf [name=booking]'); };
  await a.go('nuovo'); await a.p.click('#tf .dir.ex'); await a.p.evaluate(() => { document.querySelector('#advf').open = true; }); await a.p.fill('#tf [name=booking]', 'BK-71-RELOAD');
  await a.ricarica(); await a.go('d1'); await a.attendi(/Snapshot aggiornato/); assert.equal(await booking(), 'BK-71-RELOAD', 'bozza dopo ricarica online');
  t.sb.S.giu = true; await a.ricarica(); await a.go('d1'); assert.match(await a.text(), /da riconfermare/); assert.equal(await booking(), 'BK-71-RELOAD', 'bozza dalla cache dello stesso account nella scheda');
  t.sb.S.giu = false; await a.go('d1'); await a.leggi(); assert.equal(await booking(), 'BK-71-RELOAD');
});

T('PC: modifica Direct Sync ripristinata per UID, senza salvare due volte né trasferire la bozza a un altro account', async () => {
  const t = await banco(DEV.PC()), a = t.a; await a.entra(); await t.nuovoViaggio(1);
  await a.p.evaluate(async () => { const { S, vw } = window.__lts.t, c = S.locations.find(l => l.cliente === 'Cliente Prova').id, o = S.locations.find(l => l.tipo === 'porto').id; Object.assign(S.trips.find(t => t.id === 'V1'), { cliente: 'Cliente Prova', compagnia: 'MSC', formato: '40', data: '2037-01-12', ora: '09:00', operazione: 'carico', tipo: 'diretto', ritiro: o, destinazione: c, riconsegna: o, valore: 50, booking: 'B1' }); await window.__lts.flush(); vw.mode = 'tutti'; vw.open.add('V1'); vw.edit = 'V1'; window.__ltsGo('viaggi'); });
  await a.p.locator('[data-qe] [name=note]').fill('NOTA-DIRECT-71'); await a.ricarica(); await a.p.waitForFunction(() => document.querySelector('[data-qe] [name=note]')?.value === 'NOTA-DIRECT-71');
  assert.notEqual(await a.p.evaluate(() => window.__lts.t.S.trips.find(t => t.id === 'V1')?.note), 'NOTA-DIRECT-71', 'modifica non committata prima di Salva');
  await a.p.evaluate(() => document.querySelector('[data-qe]').requestSubmit()); await a.p.waitForFunction(() => window.__lts.t.S.trips.find(t => t.id === 'V1')?.note === 'NOTA-DIRECT-71');
  await a.go('d1'); await a.p.click('#a71-esci'); await a.attendi(/Uscito/); await a.ricarica(); await a.go('d1'); assert.equal(await a.p.locator('[data-qe]').count(), 0);
  const ric = a.p.waitForEvent('load'); await a.entra('altro@prova.test', null); await ric; await t.pronta(a.p); await a.go('d1'); await a.attendi(/Snapshot aggiornato/); assert.deepEqual((await a.app()).viaggi, []); assert.doesNotMatch(await a.p.evaluate(() => sessionStorage.getItem('lts-sp-bozze-v1') || ''), /NOTA-DIRECT-71/);
});

T('Android: stop autorevole con tutte le sorgenti in uso ritira cache, non cancella la bozza, rimane spento dopo ricarica', async () => {
  const t=await banco(DEV.Android()), a=t.a; await a.entra(); await t.nuovoViaggio(1);
  assert.deepEqual([await a.n('#a71-n-site'),await a.n('#a71-n-driver'),await a.n('#a71-n-tariff'),await a.n('#a71-storico')],['1','1','1 · 1','42']);
  t.sb.S.enabled=false;await a.go('d1');await a.leggi(/Direct Sync non attivo/);
  const x=await a.app();assert.deepEqual([x.live,x.sedi,x.autisti,x.viaggi],[false,[],[],['V1']]);
  await a.ricarica();await a.go('d1');assert.equal(await a.p.locator('#a71-vuoto').count(),1);
  const idb=await a.p.evaluate(()=>new Promise(res=>{const r=indexedDB.open('lts-sp-direct71');r.onsuccess=()=>{const q=r.result.transaction('kv').objectStore('kv').getAll();q.onsuccess=()=>res(q.result)}}));
  assert.ok(idb.every(v=>v.bloccato&&v.dati===null));assert.deepEqual(t.errs,[]);
});

T('Android: PWA integrale con 344 record sintetici, 43 pagine, storico aggregato e rollback', async () => {
 const t=await banco(DEV.Android(),true,true), a=t.a; t.sb.S.full=true;
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 t.sb.S.rows[UID]=[
 ...Array.from({length:17},(_,i)=>({key:'driver:'+id(i+100),kind:'driver',data:{id:id(i+100),name:'Autista '+i,status:'active',archivio:true}})),
 ...Array.from({length:8},(_,i)=>({key:'extra:'+i,kind:'extra',data:{serviceKey:['facchinaggioBilico','facchinaggioReefer','reefer','adr','pernotto','sabatoPorto','sabatoTrasferta','preOrario'][i],cents:1000,revision:1,updatedAt:'2027-01-02T00:00:00Z'}})),
 ...Array.from({length:159},(_,i)=>({key:'site:manual:'+id(i+1000),kind:'site',data:{name:'Cliente '+i,city:'Nola',address:'Via prova '+i,mapsUrl:'',fonte:'manual',omonimo:false}})),
 ...Array.from({length:160},(_,i)=>({key:'tariff:'+id(i+2000),kind:'tariff',data:{id:id(i+2000),client:'CLIENTE '+i,city:'NOLA',cents:5000,revision:1,updatedAt:'2027-01-02T00:00:00Z'}}))
 ];
 await a.entra();
 assert.deepEqual([await a.n('#a71-n-site'),await a.n('#a71-n-driver'),await a.n('#a71-n-tariff'),await a.n('#a71-storico')],['159','17','160 · 8','759']);
 assert.equal(t.sb.S.log.filter(x=>x==='/rest/v1/rpc/sp71_snapshot').length,43);
 const before=await a.app();assert.equal(before.live,true);assert.equal(before.sedi.length,159);assert.equal(before.autisti.length,17);
 await t.nuovoViaggio(1);t.sb.S.enabled=false;await a.go('d1');await a.leggi(/Direct Sync non attivo/);
 const after=await a.app();assert.deepEqual([after.live,after.sedi,after.autisti,after.viaggi],[false,[],[],['V1']]);
 assert.deepEqual(t.errs,[]);
});

T('Android pilot reale (emulazione): offline ritira snapshot, conserva viaggio locale e chiude credenziale',async()=>{
 const t=await banco(DEV.Android(),true,true),a=t.a;await a.entra();await t.nuovoViaggio(1);
 assert.equal((await a.app()).live,true);await t.ctx.setOffline(true);
 await a.go('d1');await a.attendi(/Rete assente/);
 const after=await a.app();assert.deepEqual([after.live,after.sedi,after.autisti,after.viaggi],[false,[],[],['V1']]);
 assert.equal(await a.p.evaluate(()=>sessionStorage.getItem('lts-sp-direct71-v1')),null);
 const idb=await a.p.evaluate(()=>new Promise(res=>{const r=indexedDB.open('lts-sp-direct71');r.onsuccess=()=>{const q=r.result.transaction('kv').objectStore('kv').getAll();q.onsuccess=()=>res(q.result)}}));assert.ok(idb.every(v=>v.bloccato&&v.dati===null));
 await t.ctx.setOffline(false);await a.ricarica();await a.go('d1');assert.equal(await a.p.locator('#a71-vuoto').count(),1);assert.deepEqual((await a.app()).viaggi,['V1']);assert.deepEqual(t.errs,[]);
});
