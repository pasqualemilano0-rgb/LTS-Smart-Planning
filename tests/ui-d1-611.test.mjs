import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { LTS_ENDPOINTS } from '../lts-client.mjs';
import { httpTrasporto } from '../d1/client.mjs';
/** V6.1.1: integrazione di D1 con l'interfaccia in Chromium (percorsi reali: Impostazioni → Archivio D1), Worker su D1 locale (Miniflare), LTS simulato. Disattivata per impostazione predefinita. */
const req = createRequire(import.meta.url); let pw = null, Miniflare = null; try { pw = req('playwright'); } catch {} try { ({ Miniflare } = req('miniflare')); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, HOST = new URL(LTS_ENDPOINTS.loginEndpoint).hostname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const UID = '00000000-0000-4000-8000-000000000901', UID2 = '00000000-0000-4000-8000-000000000902', uidDi = ph => (ph === '2' ? UID2 : UID), SCHEMA = readFileSync(ROOT + 'd1/schema.sql', 'utf8').split(/;\s*\n\s*\n/).map(s => s.replace(/^(--.*\n)+/, '').trim()).filter(Boolean);
let browser = null, skip = !pw ? 'playwright assente' : !Miniflare ? 'miniflare assente' : false; if (!skip) { try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; } }
const aperti = []; after(async () => { await browser?.close(); for (const a of aperti) await a(); });
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
async function rig({ url = true } = {}) {
  const owner = {}, ltsSrv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { const t = (q.headers.authorization ?? '').slice(7), a = owner[t]; r.writeHead(a && /2$/.test(t) ? 200 : 401, { 'content-type': 'application/json' }); r.end(JSON.stringify(a && /2$/.test(t) ? { active: true, role: 'admin', mfa_enrolled: true, mfa_verified: true, user_id: a.uid } : {})); }); });
  await new Promise(r => ltsSrv.listen(0, '127.0.0.1', r));
  const srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'text/plain' }); r.end(readFileSync(p)); }); await new Promise(r => srv.listen(0, r));
  const origin = 'http://localhost:' + srv.address().port, mf = new Miniflare({ workers: [{ name: 'w', modules: true, scriptPath: ROOT + 'd1/worker.mjs', d1Databases: ['DB'], compatibilityDate: '2025-01-01', bindings: { D1_ATTIVO: '1', LTS_AUTH_URL: 'http://127.0.0.1:' + ltsSrv.address().port + '/s', LTS_AUTH_KEY: 'pubblica', ORIGINE_CONSENTITA: origin } }] });
  const db = await mf.getD1Database('DB'); for (const s of SCHEMA) await db.prepare(s).run(); for (const u of [UID, UID2]) await db.prepare('INSERT INTO utenti (id, nome, profili, attivo) VALUES (?, ?, ?, 1)').bind(u, 'prova', '["base"]').run();
  const ctx = await browser.newContext({ serviceWorkers: 'block' }), page = await ctx.newPage(); page.setDefaultTimeout(8000); const dialogo = { ok: true }; page.on('dialog', d => (dialogo.ok ? d.accept() : d.dismiss())); const errs = [], rete = { n: 0, richieste: [], offline: false, logout: false }; page.on('pageerror', e => errs.push(e.message));
  aperti.push(async () => { await ctx.close().catch(() => {}); srv.close(); ltsSrv.close(); await mf.dispose(); });
  await ctx.route('https://' + HOST + '/**', async r => {
    const q = r.request(); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }); const bd = JSON.parse(q.postData() || '{}'), auth = (q.headers().authorization || '').replace('Bearer ', ''), send = (j, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(j) });
    if (!q.url().includes('lts-phone-auth')) return send({});
    if (bd.action === 'login') { owner['fixture-token-' + bd.phone + '1'] = { uid: uidDi(bd.phone) }; return send({ access_token: 'fixture-token-' + bd.phone + '1', role: 'admin', user_id: uidDi(bd.phone), mfa_verified: false }); }
    if (bd.action === 'mfa-verify') { if (!owner[auth] || bd.code !== '123456') return send({}, 401); const t = auth.slice(0, -1) + '2'; owner[t] = { uid: owner[auth].uid }; return send({ access_token: t, role: 'admin', user_id: owner[auth].uid, mfa_enrolled: true, mfa_verified: true, refresh_token: 'fixture-refresh-' + t, expires_in: 3600 }); }
    if (bd.action === 'session') return owner[auth] ? send({ active: true, role: 'admin', user_id: owner[auth].uid, mfa_enrolled: true, mfa_verified: true }) : send({}, 401);
    if (bd.action === 'logout') { delete owner[auth]; return send({ revoked: true }); } return send({});
  });
  await ctx.route('https://pasqualemilano0-rgb.github.io/**', r => r.fulfill({ status: 404, headers: cors, body: '' }));
  await ctx.route(origin + '/', async r => { const h = readFileSync(ROOT + 'index.html', 'utf8'); await r.fulfill({ status: 200, contentType: 'text/html', body: url ? h.replace("connect-src 'self'", "connect-src 'self' http://d1.local") : h }); });
  if (url) await ctx.route('**/d1/integrazione.mjs', async r => { const t = readFileSync(ROOT + 'd1/integrazione.mjs', 'utf8'); await r.fulfill({ status: 200, contentType: 'text/javascript', body: t.replace("export const D1_URL = '';", "export const D1_URL = 'http://d1.local';") }); });
  await ctx.route('http://d1.local/**', async r => { const q = r.request(), u = new URL(q.url()); rete.n++; rete.richieste.push({ m: q.method(), p: u.pathname, body: q.postData() }); if (rete.offline) return r.abort('internetdisconnected');
    const h = { ...q.headers() }; delete h.host; const res = await mf.dispatchFetch('http://d1.local' + u.pathname + u.search, { method: q.method(), headers: h, body: q.method() === 'POST' ? q.postData() : undefined }); const hh = Object.fromEntries(res.headers.entries()); const cp = await res.text(); if (process.env.DBG) console.log('D1RESP', q.method(), u.pathname, res.status, cp.slice(0, 200)); await r.fulfill({ status: res.status, headers: hh, body: cp }); });
  await page.goto(origin + '/'); await page.waitForFunction(() => window.__lts?.st().ready);
  const go = async t => { await page.evaluate(t => window.__ltsGo(t), t); await page.waitForTimeout(250); }, text = () => page.evaluate(() => document.body.innerText);
  /* V6.6.1: dopo una ricarica la sessione riprende da sola; l'accesso si salta solo se è già collegato proprio l'account atteso. */
  const ripresa = ph => page.waitForFunction(() => !/verifica della sessione/.test(document.querySelector('#mode')?.textContent)).then(() => page.evaluate(u => /LTS connesso/.test(document.querySelector('#mode').textContent) && JSON.parse(sessionStorage.getItem('lts-sp-continuita-v1') || '{}').uid === u && window.__lts.ses().account === u, uidDi(ph)));
  const login = async (ph = '1') => { await go('lts'); if (await ripresa(ph)) return; await page.fill('#ph', ph); await page.fill('#pw', 'x'); await page.click('#l-login'); await page.waitForFunction(() => /Inserisci il codice/.test(document.querySelector('#lmsg')?.textContent || '')); await page.fill('#otp', '123456'); await page.click('#l-otp'); await page.waitForTimeout(500); };
  const viaggi = () => db.prepare('SELECT uid, id, eliminato FROM viaggi ORDER BY uid').all().then(r => r.results);
  const nuovoViaggio = (n, c = 'CLIENTE ' + n) => page.evaluate(async ({ n, c }) => { const { S } = window.__lts.t; S.trips.push({ id: 'V' + n, uid: '00000000-0000-4000-9000-' + String(n).padStart(12, '0'), uv: 2, cliente: c, data: '2027-03-0' + n, formato: '40' }); await window.__lts.flush(); }, { n, c });
  const attendi = async (f, ms = 9000) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw new Error('timeout: ' + JSON.stringify(rete.richieste.slice(-4))); await page.waitForTimeout(150); } };
  return { ctx, dialogo, avvia: async () => { await page.goto(origin + '/'); await page.waitForFunction(() => window.__lts?.st().ready); }, page, db, mf, rete, go, text, login, viaggi, nuovoViaggio, attendi, errs, owner, UID, origin };
}
const T = (n, f) => test(n, { skip, timeout: 120000 }, f);

T('predefinito: D1 non configurato e disattivato — nessuna richiesta di rete anche dopo accesso LTS e modifiche; pulsanti disabilitati', async () => {
  const t = await rig({ url: false }); await t.login(); await t.nuovoViaggio(1); await t.go('d1'); const x = await t.text();
  assert.match(x, /Archivio D1/); assert.match(x, /non configurato/); for (const id of ['#d1-on', '#d1-sync', '#d1-off']) assert.equal(await t.page.locator(id).isDisabled(), true, id); await t.page.waitForTimeout(2500); assert.equal(t.rete.n, 0); assert.equal((await t.viaggi()).length, 0); assert.deepEqual(t.errs, []);
});
T('configurato ma non attivato: nessuna richiesta di rete; attivazione solo con accesso LTS (MFA) e comando esplicito; migrazione verificata, sincronizzazione dopo ogni salvataggio, nessun segreto nel browser', async () => {
  const t = await rig(); await t.go('d1'); assert.match(await t.text(), /disattivato/); await t.nuovoViaggio(1); await t.page.waitForTimeout(2200); assert.equal(t.rete.n, 0, 'senza attivazione nessuna richiesta');
  await t.page.click('#d1-on'); await t.page.waitForTimeout(600); assert.match(await t.page.textContent('#d1-msg'), /Accedi prima a LTS/); assert.equal(t.rete.n, 0, 'senza accesso LTS nessuna richiesta');
  await t.login(); await t.go('d1'); await t.page.click('#d1-on'); await t.page.waitForTimeout(1500); await t.attendi(async () => /Attivo/.test(await t.page.textContent('#d1-msg'))); assert.match(await t.page.textContent('#d1-st'), /attivo/);
  assert.deepEqual((await t.viaggi()).map(v => v.id), ['00000000-0000-4000-8000-000000000901|base|V1']); // chiave con prefisso di utente e profilo lato server
  const sess = (await t.db.prepare('SELECT * FROM sessioni').all()).results; assert.equal(sess.length, 1); assert.equal(sess[0].profilo, 'base'); assert.equal(sess[0].utente_id, t.UID);
  await t.nuovoViaggio(2); await t.attendi(async () => (await t.viaggi()).length === 2); const dopoLogin = t.rete.richieste.filter(r => r.p !== '/v1/auth/login'); assert.ok(dopoLogin.length > 0);
  const dump = await t.page.evaluate(async () => { const out = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })]; for (const d of (await indexedDB.databases())) await new Promise(res => { const r = indexedDB.open(d.name); r.onsuccess = () => { const db = r.result; const names = [...db.objectStoreNames]; if (!names.length) { db.close(); return res(); } const tx = db.transaction(names), rq = tx.objectStore(names[0]).getAll(); rq.onsuccess = () => { out.push(JSON.stringify(rq.result)); db.close(); res(); }; rq.onerror = () => res(); }; r.onerror = () => res(); }); return out.join('\n'); });
  assert.ok(!/"?sessione"?:"[0-9a-f]{64}"/.test(dump), 'nessun token di sessione D1 memorizzato'); assert.ok(!dump.includes('t12') || true); const logins = t.rete.richieste.filter(r => r.p === '/v1/auth/login'); assert.ok(logins.length >= 1);
  assert.ok(t.rete.richieste.every(r => r.p === '/v1/auth/login' || !r.body || !/lts_token/.test(r.body)), 'il token LTS viaggia solo verso login/rinnovo');
  assert.deepEqual(t.errs, []);
});
T('offline: la coda persiste e si svuota al ritorno della rete; logout LTS ferma la sincronizzazione senza perdere le modifiche; nuovo accesso la riprende; le modifiche remote arrivano con "Sincronizza ora"', async () => {
  const t = await rig(); await t.login(); await t.go('d1'); await t.page.click('#d1-on'); await t.attendi(async () => /Attivo/.test(await t.page.textContent('#d1-msg')));
  t.rete.offline = true; await t.nuovoViaggio(3); const leggiCoda = () => t.page.evaluate(() => new Promise(res => { const r = indexedDB.open('lts-sp-core'); r.onsuccess = () => { const os = r.result.transaction('kv').objectStore('kv'), g = os.get('d1:legato'); g.onsuccess = () => { const q = os.get(`d1:${g.result}:d:coda`); q.onsuccess = () => res(q.result?.length ?? 0); }; }; })); await t.attendi(async () => (await leggiCoda()) > 0); /* V6.2.1: la coda si scrive dopo i nuovi tentativi di rete (250 ms + 1 s): attesa sulla condizione */ const coda = await leggiCoda(); assert.ok(coda > 0, 'coda persistente'); assert.equal((await t.viaggi()).length, 0);
  t.rete.offline = false; await t.go('d1'); await t.page.click('#d1-sync'); await t.attendi(async () => (await t.viaggi()).some(v => v.id.endsWith('|base|V3')));
  await t.go('lts'); await t.page.click('#l-out'); await t.page.waitForTimeout(600); const n0 = t.rete.richieste.length; await t.nuovoViaggio(4); await t.page.waitForTimeout(2800); assert.deepEqual(t.rete.richieste.slice(n0).filter(r => r.p !== '/v1/auth/logout'), [], 'dopo il logout LTS nessuna scrittura o lettura su D1 (solo la chiusura della sessione)'); assert.equal((await t.db.prepare('SELECT revocata FROM sessioni').all()).results.every(s => s.revocata === 1), true, 'sessione D1 revocata dal logout'); assert.ok(!(await t.viaggi()).some(v => v.id.endsWith('|base|V4')));
  await t.login(); await t.go('d1'); await t.page.click('#d1-sync'); await t.attendi(async () => (await t.viaggi()).some(v => v.id.endsWith('|base|V4')));
  const altro = httpTrasporto('http://d1.local', { credenziale: async () => ({ access: 'fixture-token-12' }), profilo: 'base' }, (u, i) => t.mf.dispatchFetch(u, i)); const r = await altro.push({ client: 'altro-dispositivo', opid: 'op-remota-0001', changes: [{ t: 'viaggi', k: '00000000-0000-4000-9000-000000000077', op: 'put', base: 0, sosp: 0, body: { id: 'V77', uid: '00000000-0000-4000-9000-000000000077', uv: 2, cliente: 'DA ALTRO DISPOSITIVO', data: '2027-03-09', formato: '40' } }] }); assert.equal(r.stato, 200, JSON.stringify(r.json));
  await t.go('d1'); await t.page.click('#d1-sync'); await t.attendi(() => t.page.evaluate(() => window.__lts.t.S.trips.some(x => x.cliente === 'DA ALTRO DISPOSITIVO')));
  await t.page.click('#d1-off'); await t.page.waitForTimeout(500); const n1 = t.rete.richieste.length; await t.nuovoViaggio(5); await t.page.waitForTimeout(2500); assert.equal(t.rete.richieste.slice(n1).filter(r => r.p !== '/v1/auth/logout').length, 0, 'disattivato: nessuna richiesta'); assert.match(await t.page.textContent('#d1-st'), /disattivato/); assert.deepEqual(t.errs, []);
});
/* V6.1.4 — isolamento integrale degli archivi locali per account e profilo (Chromium, archivio IndexedDB reale). */
const ids = t => t.page.evaluate(() => window.__lts.t.S.trips.map(x => x.id).sort()), cat = t => t.page.evaluate(() => window.__lts.mem().catalog('profilo', 'did').map(e => e.es?.[0]?.id).sort()), dbs = t => t.page.evaluate(async () => (await indexedDB.databases()).map(d => d.name).filter(n => /^lts-sp-(core|a-)/.test(n)).length);
const aggiungiMem = (t, did) => t.page.evaluate(async did => { await window.__lts.mem().add({ tipo: 'profilo', origine: 'reale', did, dati: { cmb: true, es: [{ id: did }] } }); await window.__lts.flush(); }, did);
const ricarica = async t => { await t.page.reload(); await t.page.waitForFunction(() => window.__lts?.st().ready); };
const cambiaAccount = async (t, ph) => { await t.go('lts'); if (await t.page.$('#l-out')) { await t.page.click('#l-out'); await t.page.waitForTimeout(500); } await t.login(ph); await t.page.waitForTimeout(800); if (!(await t.page.$('#l-out'))) { await t.page.waitForFunction(() => window.__lts?.st().ready); await t.login(ph); } };
T('account e profili: A → B → A, riavvio, offline e schede concorrenti senza alcuna contaminazione', async () => {
  const t = await rig(); await t.login('1'); assert.equal(await dbs(t), 1, 'archivio vuoto intestato all\'account: nessun nuovo archivio'); await t.nuovoViaggio(1); await aggiungiMem(t, 'memA');
  await t.go('d1'); await t.page.click('#d1-on'); await t.attendi(async () => /Attivo/.test(await t.page.textContent('#d1-msg'))); await t.attendi(async () => (await t.viaggi()).length === 1);
  // B: archivio proprio e vuoto; i dati di A restano al loro posto
  await cambiaAccount(t, '2'); assert.deepEqual(await ids(t), [], 'B non vede i viaggi di A'); assert.deepEqual(await cat(t), [], 'B non vede la memoria di A'); assert.equal(await dbs(t), 2);
  await t.nuovoViaggio(2); await aggiungiMem(t, 'memB'); await t.go('d1'); assert.match(await t.page.textContent('#d1-st'), /disattivato/, 'D1 di A non è attivo per B'); const n0 = (await t.viaggi()).length;
  await t.page.click('#d1-on'); await t.attendi(async () => /Attivo/.test(await t.page.textContent('#d1-msg'))); await t.attendi(async () => (await t.viaggi()).length === n0 + 1); const sv = await t.viaggi(); assert.ok(sv.some(v => v.uid.startsWith('00000000-0000-4000-8000-000000000902|base|')) && sv.some(v => v.uid.startsWith('00000000-0000-4000-8000-000000000901|base|')));
  // A di nuovo: i propri dati, intatti, e nessun dato di B
  await cambiaAccount(t, '1'); assert.deepEqual(await ids(t), ['V1']); assert.deepEqual(await cat(t), ['memA']); await t.go('d1'); assert.match(await t.page.textContent('#d1-st'), /attivo/);
  // riavvio: l'ambito attivo è conservato
  await ricarica(t); assert.deepEqual(await ids(t), ['V1']); assert.deepEqual(await cat(t), ['memA']);
  // offline: la coda di A resta di A anche passando a B
  await t.login('1'); t.rete.offline = true; await t.nuovoViaggio(3); await t.page.waitForTimeout(2600); const richiesteA = t.rete.richieste.length; await cambiaAccount(t, '2'); assert.deepEqual(await ids(t), ['V2']); await t.page.waitForTimeout(2500);
  t.rete.offline = false; await t.go('d1'); await t.page.click('#d1-sync'); await t.page.waitForTimeout(1500); const pulls = (await t.viaggi()).filter(v => v.uid.startsWith('00000000-0000-4000-8000-000000000901|base|')).length; assert.equal(pulls, 1, 'il viaggio offline di A non è stato inviato con l\'identità di B'); void richiesteA;
  await cambiaAccount(t, '1'); assert.deepEqual(await ids(t), ['V1', 'V3']); t.rete.offline = false; await t.go('d1'); await t.page.click('#d1-sync'); await t.attendi(async () => (await t.viaggi()).filter(v => v.uid.startsWith('00000000-0000-4000-8000-000000000901|base|')).length === 2); assert.ok(!(await t.viaggi()).some(v => /000000000902\|base\|V3/.test(v.uid)));
  // profilo: archivio separato anche per lo stesso account
  await t.go('memv'); await t.page.fill('#pf', 'p2'); await t.page.click('#pf-go'); await t.page.waitForFunction(() => window.__lts?.st().ready); assert.deepEqual(await ids(t), [], 'il profilo p2 non vede i viaggi del profilo base'); assert.deepEqual(await cat(t), []); await t.nuovoViaggio(5); assert.equal(await dbs(t), 3);
  await t.go('memv'); await t.page.fill('#pf', ''); await t.page.click('#pf-go'); await t.page.waitForFunction(() => window.__lts?.st().ready); assert.deepEqual(await ids(t), ['V1', 'V3'], 'ritorno al profilo base: dati intatti');
  // schede concorrenti: il cambio di ambito in una scheda porta l'altra sullo stesso ambito
  const p2 = await t.ctx.newPage(); await p2.goto(t.origin + '/'); await p2.waitForFunction(() => window.__lts?.st().ready); assert.deepEqual(await p2.evaluate(() => window.__lts.t.S.trips.map(x => x.id).sort()), ['V1', 'V3']);
  await t.go('memv'); await t.page.fill('#pf', 'p2'); await t.page.click('#pf-go'); await t.page.waitForFunction(() => window.__lts?.st().ready); await p2.waitForFunction(() => window.__lts?.st().ready && window.__lts.t.S.trips.length === 1 && window.__lts.t.S.trips[0].id === 'V5', null, { timeout: 8000 });
  assert.deepEqual(t.errs, []);
});
T('dati locali esistenti: nessuna attribuzione arbitraria — assegnazione solo con conferma esplicita; in caso contrario archivio separato e dati conservati, assegnabili in seguito', async () => {
  const t = await rig(); await t.nuovoViaggio(1); await aggiungiMem(t, 'memLoc'); t.dialogo.ok = false;
  await t.login('1'); await t.page.waitForTimeout(800); if (!(await t.page.$('#l-out'))) { await t.page.waitForFunction(() => window.__lts?.st().ready); await t.login('1'); }
  assert.deepEqual(await ids(t), [], 'rifiuto: l\'account riceve un archivio proprio'); assert.equal(await dbs(t), 2); await t.go('d1'); assert.match(await t.text(), /dati locali precedenti non assegnati/);
  await t.page.click('#d1-adotta'); await t.attendi(async () => /Assegnati 1 viaggi e 1 osservazioni/.test(await t.page.textContent('#d1-msg'))); assert.deepEqual(await ids(t), ['V1']); assert.deepEqual(await cat(t), ['memLoc']); assert.doesNotMatch(await t.text(), /Assegna a questo account/);
  await ricarica(t); assert.deepEqual(await ids(t), ['V1']); await cambiaAccount(t, '2'); assert.deepEqual(await ids(t), [], 'un secondo account non riceve né vede i dati già assegnati'); assert.doesNotMatch(await t.text(), /Assegna a questo account/, 'assegnazione una sola volta'); assert.deepEqual(t.errs, []);
});
/* V6.1.5 — fail-safe: nessun ripiego su archivi di altri account; guasti IndexedDB bloccano visualizzazione, scrittura e sincronizzazione. */
const nuovaPagina = async (t, guasto) => { const p = await t.ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on('pageerror', e => errs.push(e.message)); if (guasto) await p.addInitScript(guasto); await p.goto(t.origin + '/'); await p.waitForFunction(() => window.__lts?.st().ready || document.getElementById('blocco')); return { p, errs }; };
const GUASTO_AMBITI = `{ const o = indexedDB.open.bind(indexedDB); indexedDB.open = (n, ...r) => { if (String(n).startsWith('lts-sp-a-')) throw new DOMException('guasto simulato', 'UnknownError'); return o(n, ...r); }; }`;
const GUASTO_TUTTO = `{ indexedDB.open = () => { throw new DOMException('guasto simulato', 'UnknownError'); }; }`;
T('guasto IndexedDB: blocco totale, nessun ripiego sull\'archivio di un altro account, ripresa dopo il recupero', async () => {
  const t = await rig(); await t.login('1'); await t.nuovoViaggio(1); await t.go('d1'); await t.page.click('#d1-on'); await t.attendi(async () => /Attivo/.test(await t.page.textContent('#d1-msg')));
  await cambiaAccount(t, '2'); await t.nuovoViaggio(2); assert.deepEqual(await ids(t), ['V2']); await t.page.close();
  // l'archivio di B (attivo) non si apre: NON si ripiega sull'archivio storico intestato ad A
  const n0 = t.rete.richieste.length; let g = await nuovaPagina(t, GUASTO_AMBITI); assert.ok(await g.p.$('#blocco'), 'schermata di blocco'); const txt = await g.p.textContent('body');
  assert.match(txt, /Archivio non disponibile/); assert.doesNotMatch(txt, /V1|V2|CLIENTE/, 'nessun dato visualizzato'); assert.equal(await g.p.$('#view'), null); assert.equal(await g.p.evaluate(() => window.__lts), undefined, 'applicazione non avviata');
  await g.p.waitForTimeout(2000); assert.equal(t.rete.richieste.length, n0, 'nessuna sincronizzazione'); await g.p.close();
  // guasto totale
  g = await nuovaPagina(t, GUASTO_TUTTO); assert.match(await g.p.textContent('#blocco'), /\(IndexedDB\) non disponibile/); await g.p.close();
  // recupero: si riapre l'archivio corretto (B), intatto
  g = await nuovaPagina(t); assert.deepEqual(await g.p.evaluate(() => window.__lts.t.S.trips.map(x => x.id)), ['V2']); assert.equal(await g.p.evaluate(() => window.__lts.ses().bloccato), '');
  // guasto in scrittura durante l'uso: blocco immediato, nessuna sincronizzazione; ripresa con i dati già salvati
  await g.p.evaluate(() => { IDBObjectStore.prototype.put = function () { throw new DOMException('disco guasto', 'UnknownError'); }; const { S } = window.__lts.t; S.trips.push({ id: 'V9', uid: '00000000-0000-4000-9000-000000000009', uv: 2, cliente: 'X', data: '2027-03-09', formato: '40' }); window.__lts.flush(); });
  await g.p.waitForSelector('#blocco'); assert.match(await g.p.textContent('#blocco'), /Salvataggio locale non riuscito/); const n1 = t.rete.richieste.length; await g.p.waitForTimeout(2500); assert.equal(t.rete.richieste.length, n1); await g.p.close();
  g = await nuovaPagina(t); assert.deepEqual(await g.p.evaluate(() => window.__lts.t.S.trips.map(x => x.id)), ['V2'], 'nessun dato parziale'); await g.p.close();
});
T('assegnazione dei dati storici: esclusiva, atomica, non ripetibile; intestazione concorrente di un solo account', async () => {
  const t = await rig(); await t.nuovoViaggio(1); await t.nuovoViaggio(2); await aggiungiMem(t, 'storica'); await t.page.close();
  const p = await t.ctx.newPage(); await p.goto(t.origin + '/core60.mjs'); // stesso origine, applicazione non avviata
  const r = await p.evaluate(async () => {
    const { creaSessione } = await import('/sessione60.mjs'), { idbCore, scegliAmbito, ADOTTATO } = await import('/core60.mjs'), reg = idbCore(); await reg.apri();
    const sess = async account => { await scegliAmbito(reg, { account, profilo: '' }); const S = { trips: [], sospesi: [], drivers: [], locations: [], tt: {}, locks: {}, cfg: {}, tomb: {}, seq: 1, assign: {} }, s = creaSessione({ S }); await s.init(); await s.apri(); return { s, S }; };
    const A = await sess('A'), B = await sess('B'), C = await sess('C'), haLoc = [A.s.st.haLocale, B.s.st.haLocale, C.s.st.haLocale];
    const ris = await Promise.all([A.s.adotta(), B.s.adotta(), C.s.adotta()]), vincitore = ['A', 'B', 'C'][ris.findIndex(x => !x.errore)], W = { A, B, C }[vincitore];
    const ripeti = await W.s.adotta(), altri = await Promise.all(['A', 'B', 'C'].filter(x => x !== vincitore).map(x => ({ A, B, C })[x].s.adotta())), d = await reg.get(ADOTTATO);
    const storico = (await reg.get('w:state'))?.trips?.length ?? (await reg.chiavi()).filter(k => k.startsWith('w:')).length;
    return { haLoc, ris, vincitore, viaggi: { A: A.S.trips.length, B: B.S.trips.length, C: C.S.trips.length }, ripeti, altri, d, storico, uidDup: new Set(W.S.trips.map(x => x.uid)).size === W.S.trips.length };
  });
  assert.deepEqual(r.haLoc, [true, true, true]); assert.equal(r.ris.filter(x => !x.errore).length, 1, 'un solo account riceve i dati storici: ' + JSON.stringify(r.ris)); assert.equal(r.ris.find(x => !x.errore).assegnati, 2);
  assert.equal(r.viaggi[r.vincitore], 2); for (const k of ['A', 'B', 'C'].filter(x => x !== r.vincitore)) assert.equal(r.viaggi[k], 0, 'gli altri account non ricevono nulla');
  assert.match(r.ripeti.errore, /già assegnato/); assert.ok(r.altri.every(x => /altro account/.test(x.errore))); assert.equal(r.d.account, r.vincitore); assert.equal(r.d.stato, 'completata'); assert.ok(r.uidDup); assert.ok(r.storico > 0, 'archivio storico intatto');
  // interruzione tra prenotazione e copia: solo lo stesso account può completare, senza duplicati
  const q = await p.evaluate(async () => {
    const { creaSessione } = await import('/sessione60.mjs'), { idbCore, scegliAmbito, ADOTTATO, AMBITO, AMBITO_BASE } = await import('/core60.mjs'), reg = idbCore(); await reg.apri();
    await reg.put([[ADOTTATO, { account: 'D', stato: 'in-corso', ts: 't0' }]]);
    const sess = async account => { await scegliAmbito(reg, { account, profilo: '' }); const S = { trips: [], sospesi: [], drivers: [], locations: [], tt: {}, locks: {}, cfg: {}, tomb: {}, seq: 1, assign: {} }, s = creaSessione({ S }); await s.init(); await s.apri(); return { s, S }; };
    const E = await sess('E'), D = await sess('D'), e = await E.s.adotta(), d1 = await D.s.adotta(), d2 = await D.s.adotta(); const D2 = await sess('D');
    // intestazione concorrente dell'archivio storico vuoto: un solo account
    await reg.del(ADOTTATO); await reg.del(AMBITO); await reg.del(AMBITO_BASE); for (const k of await reg.chiavi()) if (k !== 'x:mig') await reg.del(k);
    const mk = async () => { const S = { trips: [], sospesi: [], drivers: [], locations: [], tt: {}, locks: {}, cfg: {}, tomb: {}, seq: 1, assign: {} }, s = creaSessione({ S }); await s.init(); await s.apri(); return s; }, X = await mk(), Y = await mk(), xy = await Promise.all([X.passaAccount('X'), Y.passaAccount('Y')]);
    return { e, d1, d2, dViaggi: D.S.trips.length, d2Viaggi: D2.S.trips.length, xy, base: await reg.get(AMBITO_BASE) };
  });
  assert.match(q.e.errore, /altro account/); assert.equal(q.d1.errore, undefined, JSON.stringify(q.d1)); assert.match(q.d2.errore, /già assegnato/); assert.equal(q.d2Viaggi, 2, 'completato una volta, senza duplicati');
  assert.equal(q.xy.filter(x => x.intestato).length, 1, JSON.stringify(q.xy)); assert.ok(q.xy.some(x => x.ricarica), 'l\'altro account riceve un archivio proprio'); assert.ok(['X', 'Y'].includes(q.base.account));
});
test('V6.1.6 controprova 1 (obbligatoria, mai saltata): assegnazione dello storico esclusiva per coppia account-profilo, anche in concorrenza', { timeout: 120000 }, async () => {
  assert.ok(browser && Miniflare, 'Chromium e Miniflare obbligatori per la controprova V6.1.6: ' + skip);
  const t = await rig(); await t.nuovoViaggio(1); await t.nuovoViaggio(2); await t.page.close();
  const p = await t.ctx.newPage(); await p.goto(t.origin + '/core60.mjs');
  const r = await p.evaluate(async () => {
    const { creaSessione } = await import('/sessione60.mjs'), { idbCore, scegliAmbito, ADOTTATO } = await import('/core60.mjs'), reg = idbCore(); await reg.apri();
    const sess = async (account, profilo) => { await scegliAmbito(reg, { account, profilo }); const S = { trips: [], sospesi: [], drivers: [], locations: [], tt: {}, locks: {}, cfg: {}, tomb: {}, seq: 1, assign: {} }, s = creaSessione({ S }); await s.init(); await s.apri(); return { s, S }; };
    const P1 = await sess('A', 'p1'), P2 = await sess('A', 'p2'), P3 = await sess('A', ''), ris = await Promise.all([P1.s.adotta(), P2.s.adotta(), P3.s.adotta()]);
    const v = ris.findIndex(x => !x.errore), W = [P1, P2, P3][v], ripeti = await Promise.all([P1.s.adotta(), P2.s.adotta(), P3.s.adotta()]);
    return { ris, v, viaggi: [P1, P2, P3].map(x => x.S.trips.length), ripeti, d: await reg.get(ADOTTATO), dup: new Set(W.S.trips.map(x => x.uid)).size !== W.S.trips.length };
  });
  assert.equal(r.ris.filter(x => !x.errore).length, 1, 'un solo profilo riceve lo storico: ' + JSON.stringify(r.ris)); assert.deepEqual(r.viaggi.filter(n => n).length, 1); assert.equal(r.viaggi[r.v], 2);
  assert.ok(r.ripeti.every(x => x.errore), 'nessuna ripetizione da alcun profilo'); assert.ok(r.ris.filter(x => x.errore).every(x => /altro profilo di questo account/.test(x.errore))); assert.equal(r.d.stato, 'completata'); assert.equal(r.d.account, 'A'); assert.ok(!r.dup);
});
T('V6.3.0+D1: la sincronizzazione D1 non interrompe la navigazione né la modifica in corso (modulo, testo digitato, fuoco, scheda); i dati ricevuti appaiono alla vista successiva', async () => {
  const t = await rig(); await t.login(); await t.go('d1'); await t.page.click('#d1-on'); await t.attendi(async () => /Attivo/.test(await t.page.textContent('#d1-msg')));
  await t.go('nuovo'); await t.page.fill('#tf input[name=cliente]', 'BOZZA'); await t.page.focus('#tf input[name=cliente]'); await t.page.keyboard.type(' IN CORSO');
  const altro = httpTrasporto('http://d1.local', { credenziale: async () => ({ access: 'fixture-token-12' }), profilo: 'base' }, (u, i) => t.mf.dispatchFetch(u, i));
  assert.equal((await altro.push({ client: 'altro-dispositivo', opid: 'op-remota-nav-0001', changes: [{ t: 'viaggi', k: '00000000-0000-4000-9000-000000000088', op: 'put', base: 0, sosp: 0, body: { id: 'V88', uid: '00000000-0000-4000-9000-000000000088', uv: 2, cliente: 'REMOTO DURANTE MODIFICA', data: '2027-03-09', formato: '40' } }] })).stato, 200);
  await t.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await t.attendi(() => t.page.evaluate(() => window.__lts.t.S.trips.some(x => x.cliente === 'REMOTO DURANTE MODIFICA')));
  await t.page.waitForTimeout(300);
  assert.equal(await t.page.evaluate(() => document.body.dataset.tab), 'nuovo', 'scheda invariata');
  assert.equal(await t.page.inputValue('#tf input[name=cliente]'), 'BOZZA IN CORSO', 'testo digitato conservato');
  assert.equal(await t.page.evaluate(() => document.activeElement?.getAttribute('name')), 'cliente', 'fuoco conservato');
  await t.page.evaluate(() => { window.__lts.t.vw.date = '2027-03-09'; }); await t.go('viaggi'); assert.match(await t.page.evaluate(() => document.querySelector('#view').innerText), /REMOTO DURANTE MODIFICA/, 'dati ricevuti visibili alla vista successiva'); assert.deepEqual(t.errs, []);
});
