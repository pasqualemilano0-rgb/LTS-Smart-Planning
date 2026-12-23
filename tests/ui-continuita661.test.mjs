import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { LTS_ENDPOINTS } from '../lts-client.mjs';
/** V6.6.1 nel browser: ricariche, scadenze, rete intermittente, due schede, account diversi e bozza. LTS simulato con rotazione dei token e revoca per riuso; dati sintetici. */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, HOST = new URL(LTS_ENDPOINTS.loginEndpoint).hostname, U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let browser = null, srv = null, url = '', skip = false;
if (!pw) skip = 'playwright assente'; else { try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'browser assente'; } }
if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')), p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'text/plain' }); r.end(readFileSync(p)); }); await new Promise(r => srv.listen(0, r)); srv.unref(); url = 'http://localhost:' + srv.address().port + '/'; }
after(async () => { await browser?.close(); srv?.close(); });
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST, OPTIONS' }, DEV = { PC: {}, Android: pw?.devices['Pixel 7'], iPhone: pw?.devices['iPhone 14'] };
const KS = 'lts-sp-continuita-v1', opz = { skip, timeout: 110000 };
async function banco(dev = {}) {
  const ctx = await browser.newContext({ locale: 'it-IT', serviceWorkers: 'block', ...dev }), s = { n: 0, ttl: 3600, sess: new Map(), acc: new Map(), log: [], guasto: null, errs: [], attendi: null };
  const ruota = (x, uid) => { x.padre = x.corrente; x.corrente = 'rinnovo-' + ++s.n; const t = 'acc-' + s.n; s.acc.set(t, { x, fino: Date.now() + s.ttl * 1000 }); s.sess.set(x.corrente, x); return { role: 'admin', user_id: uid, mfa_enrolled: true, mfa_verified: true, access_token: t, refresh_token: x.corrente, expires_in: s.ttl }; };
  await ctx.route('https://' + HOST + '/**', async r => {
    const q = r.request(); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }).catch(() => {}); const b = JSON.parse(q.postData() || '{}'), ep = q.url().split('/').pop(), send = (j, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(j) }).catch(() => {}), bt = (await q.allHeaders()).authorization?.slice(7); s.log.push(b.action === 'list' || b.action === 'read' ? ep : b.action);
    const g = s.guasto?.(b.action, ep); if (g === 'rete') return r.abort().catch(() => {}); if (g > 0) return send({}, g);
    if (b.action === 'login') return send({ role: 'admin', user_id: 'u' + b.phone, mfa_enrolled: true, mfa_verified: false, access_token: 'aal1-u' + b.phone }); if (b.action === 'mfa-verify') { const uid = bt.slice(5); return send(ruota({ uid, viva: true }, uid)); }
    if (b.action === 'refresh') { const x = s.sess.get(b.refresh_token); if (!x?.viva || ![x.corrente, x.padre].includes(b.refresh_token)) { if (x) x.viva = false; return send({}, 401); } const j = ruota(x, x.uid); if (s.attendi) await s.attendi(); if (g === 'persa') return r.abort().catch(() => {}); return send(j); }
    const a = s.acc.get(bt); if (!a?.x.viva || a.fino <= Date.now()) return send({}, 401); if (b.action === 'logout') { a.x.viva = false; return send({ revoked: true }); } if (b.action === 'session') return send({ active: true, role: 'admin', user_id: a.x.uid, mfa_enrolled: true, mfa_verified: true });
    if (ep === 'lts-shared-maps') return send({ customers: ['ALFA', 'BETA'].map(n => ({ name: n, city: 'NOLA', address: 'VIA ' + n, mapsUrl: '', source: 'manual' })) }); if (ep === 'lts-company-tariffs') return send({ tariffs: [{ id: U(1), client: 'ALFA', city: 'NOLA', cents: 5000, revision: 1 }], extraRates: [] }); if (ep === 'lts-admin-records') return send(b.action === 'list' ? { drivers: [{ id: U(11), name: 'Autista Uno', status: 'active', counts: {} }] } : { archive: { state: { customers: [] } } }); return send({});
  });
  await ctx.route('https://pasqualemilano0-rgb.github.io/**', r => r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{}' }).catch(() => {}));
  const apri = async () => { const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.dlg = []; p.on('dialog', d => { p.dlg.push(d.message()); (p.rifiuta ? d.dismiss() : d.accept()).catch(() => {}); }); p.on('pageerror', e => s.errs.push(e.message)); await p.goto(url); await pronta(p); return p; };
  return { s, ctx, apri, chiudi: () => ctx.close() };
}
const pronta = p => p.waitForFunction(() => window.__lts?.st().ready), go = (p, t) => p.evaluate(t => window.__ltsGo(t), t), pill = (p, re) => p.waitForFunction(r => new RegExp(r).test(document.querySelector('#mode')?.textContent), re.source), connesso = p => pill(p, /LTS connesso/), dati = p => p.waitForFunction(() => window.__lts.t.S.live && window.__lts.t.S.locations.some(l => l.cliente === 'ALFA')), ricarica = async p => { await p.reload(); await pronta(p); };
const accedi = async (p, n = '1') => { await go(p, 'lts'); await p.fill('#ph', n); await p.fill('#pw', 'x'); await p.click('#l-login'); await p.fill('#otp', '123456'); await p.click('#l-otp'); await p.waitForTimeout(150); await pronta(p); await connesso(p); await dati(p); };
const cred = p => p.evaluate(k => JSON.parse(sessionStorage.getItem(k)), KS), altera = (p, f) => p.evaluate(([k, f]) => { const v = JSON.parse(sessionStorage.getItem(k)); Object.assign(v, f); sessionStorage.setItem(k, JSON.stringify(v)); }, [KS, f]);
const CAMPI = { compagnia: 'MSC Mediterranean Shipping Company', dataIt: '12/01/2037', ora: '09:30', container: 'TSTU3000018', booking: 'BK77', sigillo: 'SIG123', note: 'nota prova', valore: '77' };
const compila = async p => {
  await go(p, 'nuovo'); await p.click('#tf .dir.ex'); await p.evaluate(() => { document.querySelector('#advf').open = true; }); await p.fill('#tf [name=cliente]', 'ALFA'); await p.press('#tf [name=cliente]', 'Tab'); const sede = await p.evaluate(() => window.__lts.t.S.locations.find(l => l.cliente === 'ALFA').id), porto = await p.evaluate(() => window.__lts.t.S.locations.find(l => l.tipo === 'porto').id);
  await p.selectOption('#tf [name=destinazione]', sede); await p.selectOption('#tf [name=formato]', '40'); await p.selectOption('#tf [name=riconsegna]', porto).catch(() => {}); for (const [k, v] of Object.entries(CAMPI)) await p.fill(`#tf [name=${k}]`, v); await p.focus('#tf [name=note]'); return { ...CAMPI, cliente: 'ALFA', destinazione: sede, formato: '40', operazione: 'carico' };
};
const valori = (p, k) => p.evaluate(k => { const f = document.querySelector('#tf'); return f && Object.fromEntries(k.map(n => [n, f.elements[n]?.value])); }, k), uguale = async (p, v) => { await p.waitForFunction(b => document.querySelector('#tf [name=booking]')?.value === b, v.booking); assert.deepEqual(await valori(p, Object.keys(v)), v); };

test('100 ricariche della stessa scheda: collegata senza nuovo accesso, anche con token scaduti', opz, async () => {
  const b = await banco(); try { const p = await b.apri(); await accedi(p); b.s.log.length = 0;
    for (let i = 0; i < 100; i++) { if (i % 10 === 5) { for (const a of b.s.acc.values()) a.fino = 0; } await p.reload({ waitUntil: 'domcontentloaded' }); if (i % 4) await connesso(p); } await connesso(p); await dati(p);
    assert.equal(b.s.log.filter(x => /login|mfa/.test(x)).length, 0); assert.ok(b.s.log.filter(x => x === 'refresh').length <= 20, 'rotazioni solo alla scadenza'); assert.deepEqual(b.s.errs, []); assert.equal(await p.evaluate(() => window.__lts.t.S.locations.filter(l => l.cliente === 'ALFA').length), 1);
  } finally { await b.chiudi(); }
});
for (const [nome, dev] of Object.entries(DEV)) test(`${nome}: modulo intatto durante rinnovo, rete assente e standby; bozza ripresa dopo la ricarica, salvata una sola volta`, opz, async () => {
  const b = await banco(dev); try { b.s.ttl = 4; const p = await b.apri(); await accedi(p); const v = await compila(p); await p.evaluate(() => { document.querySelector('#tf').dataset.segno = '1'; });
    const intatto = async () => { await uguale(p, v); assert.deepEqual(await p.evaluate(() => [document.querySelector('#tf').dataset.segno, document.activeElement.name]), ['1', 'note']); };
const n0 = b.s.n; for (let i = 0; i < 120 && b.s.n === n0; i++) await p.waitForTimeout(50); assert.ok(b.s.n > n0, 'rinnovo durante la compilazione'); b.s.ttl = 3600; await p.waitForTimeout(300); await intatto(); assert.equal((await cred(p)).refresh, 'rinnovo-' + b.s.n);
    await b.ctx.setOffline(true); await p.waitForTimeout(100); await intatto(); await b.ctx.setOffline(false); await p.waitForTimeout(200); await intatto();
    const grezzo = await p.evaluate(() => JSON.stringify({ ...sessionStorage })); assert.match(grezzo, /BK77/); assert.doesNotMatch(grezzo, /ALFA|NOLA/); await ricarica(p); await connesso(p); await uguale(p, v); assert.equal(await p.evaluate(() => document.activeElement.name), 'note'); assert.match(await p.innerText('#view'), /Bozza ripresa/);
    await p.evaluate(() => { const S = window.__lts.t.S, r = S.locations.find(l => l.tipo === 'porto').id; for (const a of S.locations) for (const z of S.locations) if (a !== z) (S.tt[a.id] ||= {})[z.id] = 30; for (const n of ['ritiro', 'riconsegna']) { const e = document.querySelector(`#tf [name=${n}]`); if (!e.value) { if (![...e.options].some(o => o.value === r)) e.add(new Option(r, r)); e.value = r; } } document.querySelector('#add').click(); });
    assert.deepEqual(await p.evaluate(() => [document.querySelector('#terr')?.textContent ?? '', window.__lts.t.S.trips.map(t => [t.booking, t.valore])]), ['', [['BK77', 77]]]); await p.evaluate(() => window.__lts.flush()); await ricarica(p); await connesso(p); await dati(p); await p.waitForTimeout(200); assert.deepEqual(await p.evaluate(() => [window.__lts.t.S.trips.length, sessionStorage.getItem('lts-sp-bozze-v1'), !!document.querySelector('#tf')]), [1, null, false]); assert.deepEqual(b.s.errs, []);
  } finally { await b.chiudi(); }
});
test('avvio con LTS irraggiungibile, 429 e 503: nessun dato riservato, ripresa automatica senza accesso', opz, async () => {
  const b = await banco(); try { const p = await b.apri(); await accedi(p); const v = await compila(p);
    b.s.guasto = () => 'rete'; await ricarica(p); await pill(p, /ripresa automatica/); assert.doesNotMatch(await p.content(), /ALFA|BK77/); await go(p, 'lts'); assert.equal(await p.locator('#l-rip').count(), 1); assert.equal(await p.locator('#ph,#otp').count(), 0); b.s.guasto = null; await p.evaluate(() => dispatchEvent(new Event('online'))); await connesso(p); await uguale(p, v);
    for (const c of [429, 503]) { b.s.guasto = () => c; await ricarica(p); await pill(p, /ripresa automatica/); const n = b.s.log.length; await p.evaluate(() => { for (let i = 0; i < 20; i++) dispatchEvent(new Event('online')); }); await p.waitForTimeout(400); assert.ok(b.s.log.length - n <= 1, 'nessuna raffica'); assert.ok(await cred(p)); assert.doesNotMatch(await p.content(), /ALFA/); }
    b.s.guasto = null; await ricarica(p); await connesso(p); await uguale(p, v); b.s.guasto = a => (a === 'refresh' ? 'persa' : null); for (const a of b.s.acc.values()) a.fino = 0; await ricarica(p); await pill(p, /ripresa automatica/); b.s.guasto = null; await ricarica(p); await connesso(p); await uguale(p, v); assert.deepEqual(b.s.errs, []);
  } finally { await b.chiudi(); }
});
test('ricarica durante il rinnovo: la rotazione già avvenuta non perde la sessione', opz, async () => {
  const b = await banco(); try { const p = await b.apri(); await accedi(p); for (const a of b.s.acc.values()) a.fino = 0; let libera; b.s.attendi = () => new Promise(r => { libera = r; }); await ricarica(p); for (let i = 0; i < 60 && !libera; i++) await p.waitForTimeout(50); assert.ok(libera); b.s.attendi = null; await ricarica(p); libera(); await connesso(p); assert.equal((await cred(p)).refresh, 'rinnovo-' + b.s.n); await ricarica(p); await connesso(p); assert.equal(b.s.log.filter(x => x === 'login').length, 1); } finally { await b.chiudi(); }
});
test('revoca durante la compilazione: dati bloccati, bozza solo allo stesso account; uscita ed esito definitivo dopo la ricarica', opz, async () => {
  const b = await banco(); try { const p = await b.apri(); await accedi(p); const v = await compila(p); for (const x of b.s.sess.values()) x.viva = false; await p.evaluate(() => { const o = Date.now; Date.now = () => o() + 400000; dispatchEvent(new Event('pageshow')); }); await pill(p, /sessione terminata/); assert.equal(await cred(p), null); assert.doesNotMatch(await p.content(), /ALFA|BETA/);
    await ricarica(p); await pill(p, /non connesso/); assert.doesNotMatch(await p.content(), /ALFA|BK77/); await accedi(p); await uguale(p, v);
    await ricarica(p); await connesso(p); await uguale(p, v); for (const x of b.s.sess.values()) x.viva = false; await ricarica(p); await pill(p, /sessione terminata/); assert.equal(await cred(p), null);
    await accedi(p, '2'); assert.doesNotMatch(await p.evaluate(() => JSON.stringify([{ ...sessionStorage }, document.body.innerHTML])), /BK77/, 'account diverso: bozza eliminata'); assert.equal((await cred(p)).uid, 'u2'); assert.equal(await p.evaluate(() => window.__lts.ses().account), 'u2');
    await go(p, 'lts'); await p.click('#l-out'); await pill(p, /non connesso/); assert.deepEqual(await p.evaluate(() => Object.keys(sessionStorage)), []); await ricarica(p); await p.waitForTimeout(300); await pill(p, /non connesso/); assert.deepEqual(b.s.errs, []);
  } finally { await b.chiudi(); }
});
test('cambio archivio al primo accesso: collegata dopo la ricarica, bozza conservata, dati locali separati', opz, async () => {
  const b = await banco(); try { const p = await b.apri(); await p.evaluate(async () => { const S = window.__lts.t.S; S.trips.push({ id: 'V0001', cliente: 'LOCALE', data: '2037-01-01', ora: '08:00', operazione: 'scarico', tipo: 'diretto' }); S.seq = 2; await window.__lts.flush(); }); await go(p, 'nuovo'); await p.click('#tf .dir.ex'); await p.fill('#tf [name=cliente]', 'MIO CLIENTE'); await p.fill('#tf [name=booking]', 'BKLOC'); p.rifiuta = true; await p.press('#tf [name=booking]', 'Tab');
    await accedi(p); assert.equal(p.dlg.length, 1); assert.equal(await p.evaluate(() => window.__lts.ses().account), 'u1'); assert.equal(await p.evaluate(() => window.__lts.t.S.trips.length), 0, 'archivio proprio'); assert.equal(b.s.log.filter(x => x === 'login').length, 1); await go(p, 'nuovo'); assert.equal(await p.inputValue('#tf [name=booking]'), 'BKLOC'); assert.equal(await p.inputValue('#tf [name=cliente]'), 'MIO CLIENTE'); assert.deepEqual(b.s.errs, []);
  } finally { await b.chiudi(); }
});
test('due schede: copia duplicata senza accesso, account diversi senza ricariche a catena, modulo non ridisegnato', opz, async () => {
  const b = await banco(); try { const p = await b.apri(); await accedi(p); const v = await compila(p), copia = await p.evaluate(() => ({ ...sessionStorage }));
    const q = await b.ctx.newPage(); q.setDefaultTimeout(9000); q.on('dialog', d => d.accept().catch(() => {})); await q.addInitScript(c => { if (!sessionStorage.getItem('fatto')) { for (const [k, x] of Object.entries(c)) sessionStorage.setItem(k, x); sessionStorage.setItem('fatto', '1'); } }, copia); const n = b.s.log.length; await q.goto(url); await pronta(q); await q.waitForFunction(k => !sessionStorage.getItem(k), KS); await pill(q, /non connesso/); assert.equal(b.s.log.length, n, 'nessuna chiamata dalla copia'); assert.equal(await q.evaluate(() => sessionStorage.getItem('lts-sp-bozze-v1')), null);
    await accedi(q); await q.evaluate(async () => { const S = window.__lts.t.S; S.trips.push({ id: 'V0009', cliente: 'X', data: '2037-01-01', ora: '08:00', operazione: 'scarico', tipo: 'diretto' }); await window.__lts.flush(); }); await p.bringToFront(); await p.evaluate(() => { const i = document.querySelector('#tf [name=note]'); i.focus(); i.value = 'nota a metà'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#tf').dataset.segno = '1'; }); v.note = 'nota a metà'; await p.evaluate(() => window.__lts.aggiorna()); await p.waitForFunction(() => window.__lts.t.S.trips.length === 1); await uguale(p, v); assert.deepEqual(await p.evaluate(() => [document.querySelector('#tf').dataset.segno, document.activeElement.name]), ['1', 'note'], 'modulo non ricostruito'); assert.equal(await p.evaluate(() => window.__lts.t.S.trips.length), 1); await ricarica(p); await connesso(p); await uguale(p, v);
    let nav = 0; for (const x of [p, q]) x.on('framenavigated', () => { nav++; }); await q.bringToFront(); await go(q, 'lts'); await q.click('#l-out'); await q.waitForTimeout(200); await accedi(q, '2'); await p.waitForTimeout(1500); assert.ok(nav <= 3, 'ricariche ' + nav); assert.equal(await cred(p), null, 'credenziale dell’altro account eliminata'); assert.equal((await cred(q)).uid, 'u2'); assert.doesNotMatch(await p.evaluate(() => JSON.stringify([{ ...sessionStorage }, document.body.innerHTML])), /BK77|ALFA/); await connesso(q);
  } finally { await b.chiudi(); }
});
test('modifica di un viaggio: solo i campi cambiati tornano dopo la ricarica; storage negato dichiarato', opz, async () => {
  const b = await banco(); try { const p = await b.apri(); await accedi(p); await p.evaluate(async () => { const { S } = window.__lts.t, c = S.locations.find(l => l.cliente === 'ALFA').id, o = S.locations.find(l => l.tipo === 'porto').id; S.trips.push({ id: 'V0001', cliente: 'ALFA', compagnia: 'MSC', formato: '40', data: '2037-01-12', ora: '09:00', operazione: 'carico', tipo: 'diretto', ritiro: o, destinazione: c, riconsegna: o, valore: 50, booking: 'B1' }); S.seq = 2; await window.__lts.flush(); const { vw } = window.__lts.t; vw.mode = 'tutti'; vw.open.add('V0001'); vw.edit = 'V0001'; window.__ltsGo('viaggi'); });
    await p.waitForSelector('[data-qe]', { state: 'attached' }); const nome = await p.evaluate(() => { const i = document.querySelector('[data-qe]').elements.note; i.value = 'B2'; i.dispatchEvent(new Event('input', { bubbles: true })); return i.name; }); assert.doesNotMatch(await p.evaluate(() => sessionStorage.getItem('lts-sp-bozze-v1')), /ALFA|"50"/); await ricarica(p); await connesso(p); await p.waitForFunction(n => document.querySelector('[data-qe]')?.elements[n]?.value === 'B2', nome); assert.equal(await p.evaluate(() => window.__lts.t.S.trips[0].note), undefined, 'non salvata da sola'); await p.evaluate(() => document.querySelector('[data-qe]').requestSubmit()); assert.deepEqual(await p.evaluate(() => window.__lts.t.S.trips.map(t => [t.note, t.valore])), [['B2', 50]]);
    const q = await b.ctx.newPage(); q.setDefaultTimeout(9000); q.on('pageerror', e => b.s.errs.push(e.message)); await q.addInitScript(() => Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('negato', 'SecurityError'); } })); await q.goto(url); await pronta(q); await accedi(q); await go(q, 'lts'); assert.match(await q.innerText('#sync'), /non consente di mantenere la sessione/); await q.reload(); await pronta(q); await pill(q, /non connesso/); assert.deepEqual(b.s.errs, []);
  } finally { await b.chiudi(); }
});
test('archivio locale temporaneamente non pronto dopo l’accesso: collegamento completato da solo, mai dichiarato prima', opz, async () => {
  const b = await banco(); try { const p = await b.apri(); await p.evaluate(() => { const o = IDBDatabase.prototype.transaction, st = window.setTimeout; window.__rotto = false; IDBDatabase.prototype.transaction = function (...a) { if (window.__rotto) throw new DOMException('occupato', 'InvalidStateError'); return o.apply(this, a); }; window.setTimeout = (f, ms, ...a) => st(f, ms === 30000 ? 1500 : ms, ...a); });
    await go(p, 'lts'); await p.fill('#ph', '1'); await p.fill('#pw', 'x'); await p.click('#l-login'); await p.fill('#otp', '123456'); await p.evaluate(() => { window.__rotto = true; }); await p.click('#l-otp'); await p.waitForTimeout(500); assert.doesNotMatch(await p.innerText('#mode'), /LTS connesso/); await p.evaluate(() => { window.__rotto = false; }); await connesso(p); await dati(p); assert.equal(await p.evaluate(() => window.__lts.ses().account), 'u1');
  } finally { await b.chiudi(); }
});
test('senza ricarica: dopo la revoca la bozza torna completa allo stesso account; scartata o dopo l’uscita non torna', opz, async () => {
  const b = await banco(); try { const p = await b.apri(), revoca = async () => { for (const x of b.s.sess.values()) x.viva = false; await p.evaluate(() => { const o = Date.now; Date.now = () => o() + 400000; dispatchEvent(new Event('pageshow')); }); await pill(p, /sessione terminata/); }, bozze = () => p.evaluate(() => sessionStorage.getItem('lts-sp-bozze-v1'));
    await accedi(p); const v = await compila(p); await revoca(); assert.doesNotMatch(await p.content(), /ALFA/); await accedi(p); await uguale(p, v);
    await revoca(); assert.ok(await bozze()); await go(p, 'viaggi'); await p.evaluate(() => document.querySelector('#dr-del').click()); assert.equal(await bozze(), null, 'scartata'); await accedi(p); await p.waitForTimeout(200); assert.equal(await p.locator('#tf').count(), 0);
    await compila(p); assert.ok(await bozze()); await go(p, 'lts'); await p.click('#l-out'); await pill(p, /non connesso/); assert.deepEqual(await p.evaluate(() => Object.keys(sessionStorage)), [], 'uscita: nessuna bozza'); assert.deepEqual(b.s.errs, []);
  } finally { await b.chiudi(); }
});
test('viaggio completato e salvato dopo la revoca: al nuovo accesso la bozza non lo duplica', opz, async () => {
  const b = await banco(); try { const p = await b.apri(); await p.evaluate(async () => { const S = window.__lts.t.S; S.locations.push({ id: 'MIA', nome: 'MIO CLIENTE', cliente: 'MIO CLIENTE', citta: 'NOLA', tipo: 'cliente' }); await window.__lts.flush(); }); await accedi(p); await compila(p);
    for (const x of b.s.sess.values()) x.viva = false; await p.evaluate(() => { const o = Date.now; Date.now = () => o() + 400000; dispatchEvent(new Event('pageshow')); }); await pill(p, /sessione terminata/); assert.ok(await p.evaluate(() => sessionStorage.getItem('lts-sp-bozze-v1')));
    await go(p, 'nuovo'); await p.fill('#tf [name=cliente]', 'MIO CLIENTE'); await p.press('#tf [name=cliente]', 'Tab');
    await p.evaluate(() => { const S = window.__lts.t.S, r = S.locations.find(l => l.tipo === 'porto').id; for (const a of S.locations) for (const z of S.locations) if (a !== z) (S.tt[a.id] ||= {})[z.id] = 30; for (const [n, x] of [['destinazione', 'MIA'], ['ritiro', r], ['riconsegna', r]]) { const e = document.querySelector(`#tf [name=${n}]`); if (![...e.options].some(o => o.value === x)) e.add(new Option(x, x)); e.value = x; } document.querySelector('#add').click(); });
    assert.deepEqual(await p.evaluate(() => [document.querySelector('#terr')?.textContent ?? '', window.__lts.t.S.trips.map(t => t.booking)]), ['', ['BK77']]); assert.equal(await p.evaluate(() => sessionStorage.getItem('lts-sp-bozze-v1')), null); await accedi(p); await p.waitForTimeout(200); assert.deepEqual(await p.evaluate(() => [window.__lts.t.S.trips.length, !!document.querySelector('#tf')]), [1, false]); assert.deepEqual(b.s.errs, []);
  } finally { await b.chiudi(); }
});
test('timer V6.6.1 (clock virtuale, nessun evento artificiale): controllo a 300 s senza ridisegnare il modulo; revoca server rilevata da sola, bozza conservata; nessuna raffica', opz, async () => {
  const b = await banco(); try {
    const p = await b.apri(); await p.clock.install(); await ricarica(p); await accedi(p); const v = await compila(p);
    await p.evaluate(() => { document.querySelector('#tf').__stesso = 1; }); b.s.log.length = 0;
    await p.clock.runFor(299000); assert.deepEqual(b.s.log, [], 'nessuna richiesta prima di 300 s');
    await p.clock.runFor(2000); await p.waitForFunction(() => true); await p.waitForTimeout(200); assert.deepEqual(b.s.log, ['session'], 'controllo a 300 s');
    assert.deepEqual([await p.evaluate(() => document.querySelector('#tf')?.__stesso), await p.evaluate(() => document.activeElement?.name)], [1, 'note'], 'modulo non ridisegnato, fuoco conservato'); await uguale(p, v); await connesso(p);
    for (const x of b.s.sess.values()) x.viva = false; b.s.log.length = 0;
    await p.clock.runFor(301000); await pill(p, /sessione terminata/); assert.ok(b.s.log.includes('session'), b.s.log.join());
    assert.equal(await cred(p), null); assert.ok(await p.evaluate(() => sessionStorage.getItem('lts-sp-bozze-v1')), 'bozza conservata'); assert.doesNotMatch(await p.content(), /ALFA|BETA/);
    const n = b.s.log.length; await p.clock.runFor(3600000); await p.waitForTimeout(200); assert.equal(b.s.log.length, n, 'nessuna richiesta dopo la revoca');
    await accedi(p); await uguale(p, v); assert.deepEqual(b.s.errs, []);
  } finally { await b.chiudi(); }
});
/** Clock virtuale a passi di 5 s: le richieste avviate completano prima del loro timeout virtuale. */
const scorri = async (p, ms) => { for (let t = 0; t < ms; t += 5000) { await p.clock.runFor(Math.min(5000, ms - t)); await p.waitForTimeout(30); } await p.waitForTimeout(150); };
test('timer V6.6.1: 503 e 429 sul controllo periodico rispettano l’attesa anche con riconnessioni ripetute; rete assente nessuna richiesta, ripresa al ritorno', opz, async () => {
  const b = await banco(); try {
    const p = await b.apri(); await p.clock.install(); await ricarica(p); await accedi(p); await compila(p);
    for (const g of [503, 429]) {
      b.s.guasto = a => a === 'session' ? g : null; b.s.log.length = 0; for (let t = 0; t < 301000 && !b.s.log.length; t += 5000) await scorri(p, 5000); await scorri(p, 1000); assert.deepEqual(b.s.log, ['session'], g + ': una richiesta entro 300 s');
      for (let i = 0; i < 5; i++) { await p.context().setOffline(true); await p.waitForTimeout(30); await p.context().setOffline(false); await p.waitForTimeout(30); }
      await scorri(p, 50000); assert.deepEqual(b.s.log, ['session'], g + ': backoff rispettato anche con 5 riconnessioni reali'); await connesso(p);
      b.s.guasto = null; await scorri(p, 10000); assert.ok(b.s.log.length >= 2 && b.s.log.length <= 3, g + ': ' + b.s.log.join()); await connesso(p);
    }
    await p.context().setOffline(true); b.s.log.length = 0; await p.clock.runFor(900000); await p.waitForTimeout(200); assert.deepEqual(b.s.log, [], 'offline: nessuna richiesta');
    await p.context().setOffline(false); await p.clock.runFor(1000); await p.waitForTimeout(300); assert.ok(b.s.log.length <= 2, b.s.log.join()); await connesso(p);
    const fino = async n => { for (let t = 0; t < 400000 && b.s.log.length < n; t += 5000) await scorri(p, 5000); await scorri(p, 1000); };
    b.s.log.length = 0; b.s.guasto = a => a === 'session' ? 'rete' : null; await fino(1); b.s.guasto = null; await fino(2); assert.deepEqual(b.s.log, ['session', 'session'], 'errore di rete poi recupero');
    b.s.guasto = a => a === 'session' ? 429 : null; await fino(3); for (let i = 0; i < 5; i++) { await p.context().setOffline(true); await p.waitForTimeout(30); await p.context().setOffline(false); await p.waitForTimeout(30); }
    await scorri(p, 50000); assert.equal(b.s.log.length, 3, 'controprova: dopo rete e recupero il 429 resta in attesa nonostante le riconnessioni'); await connesso(p); assert.deepEqual(b.s.errs, []);
  } finally { await b.chiudi(); }
});
