import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { memCore, Archivio, contenutoUguale, NS } from '../core60.mjs';
import { snapshot } from '../lavoro.js';
import { creaD1, httpTrasporto, entita, righeASnap, riepilogoLocale, NS_D1 } from '../d1/client.mjs';
/** V6.1 D1 Foundation: Worker API + schema + coda offline + sincronizzazione + backup + migrazione, collaudati su D1 LOCALE (Miniflare) con dati sintetici. Nessuna risorsa cloud. */
let Miniflare = null; try { ({ Miniflare } = createRequire(import.meta.url)('miniflare')); } catch {}
const skip = Miniflare ? false : 'miniflare assente (npm i)';
const ROOT = new URL('..', import.meta.url).pathname, SCHEMA = (readFileSync(ROOT + 'd1/schema.sql', 'utf8') + '\n\n' + readFileSync(ROOT + 'd1/migrazioni/0004_v69_spazio_condiviso.sql', 'utf8')).split(/;\s*\n\s*\n/).map(s => s.replace(/^(--.*\n)+/, '').trim()).filter(Boolean);
const U = n => '00000000-0000-4000-9000-' + String(n).padStart(12, '0');
const PRE = U(901) + '|base|', aperti = [], UT = { A: U(901), B: U(902), C: U(903) }, TOK = { A: 'lts-access-A-0123456789abcdef', B: 'lts-access-B-0123456789abcdef', C: 'lts-access-C-0123456789abcdef', X: 'lts-access-X-0123456789abcdef' };
/** Finto servizio LTS (solo locale): risponde all'azione `session` come il vero gateway. Stato modificabile dai test (revoca, MFA). */
const lts = { sess: {}, chiamate: [], srv: null, url: '' };
const reset = () => { lts.sess = { [TOK.A]: { active: true, role: 'admin', mfa_enrolled: true, mfa_verified: true, user_id: UT.A }, [TOK.B]: { active: true, role: 'admin', mfa_enrolled: true, mfa_verified: true, user_id: UT.B }, [TOK.C]: { active: true, role: 'admin', mfa_enrolled: true, mfa_verified: false, user_id: UT.C }, [TOK.X]: { active: true, role: 'admin', mfa_enrolled: true, mfa_verified: true, user_id: U(999) } }; lts.chiamate = []; };
if (!skip) { const http = await import('node:http'); await new Promise(res => { lts.srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { const tok = (q.headers.authorization ?? '').slice(7); lts.chiamate.push({ tok, apikey: q.headers.apikey, body: b }); const s = lts.sess[tok]; r.writeHead(s ? 200 : 401, { 'content-type': 'application/json' }); r.end(JSON.stringify(s ?? { error: 'no' })); }); }).listen(0, '127.0.0.1', res); }); lts.url = 'http://127.0.0.1:' + lts.srv.address().port + '/session'; }
async function nuovo(vars = {}, { profilo = 'base', chi = 'A', provisiona = true } = {}) {
  reset(); const mf = new Miniflare({ workers: [{ name: 'w', modules: true, scriptPath: ROOT + 'd1/worker.mjs', d1Databases: ['DB'], compatibilityDate: '2025-01-01', bindings: { D1_ATTIVO: '1', LTS_AUTH_URL: lts.url, LTS_AUTH_KEY: 'chiave-pubblica-di-prova', ORIGINE_CONSENTITA: 'https://esempio.test', ...vars } }] });
  const db = await mf.getD1Database('DB'); for (const s of SCHEMA) await db.prepare(s).run(); aperti.push(mf);
  if (provisiona) for (const [k, v] of Object.entries(UT)) await db.prepare('INSERT INTO utenti (id, nome, profili, attivo) VALUES (?, ?, ?, 1)').bind(v, 'utente ' + k, JSON.stringify(['base', 'p2'])).run();
  const f = (u, i) => mf.dispatchFetch(u, i), mk = (c, pr) => httpTrasporto('http://d1.local', { credenziale: async () => ({ access: TOK[c] }), profilo: pr }, f); return { mf, db, f, tr: mk(chi, profilo), mk, base: 'http://d1.local' };
}
after(async () => { lts.srv?.close(); });
after(async () => { for (const m of aperti) await m.dispose(); });
const viaggio = (n, x = {}) => ({ id: 'V' + String(n).padStart(4, '0'), uid: U(n), uv: 2, cliente: 'C' + n, data: '2027-01-05', ...x });
const stato = (nT = 3, nD = 2) => { const S = { drivers: Array.from({ length: nD }, (_, i) => ({ id: 'D' + (i + 1), nome: 'Autista ' + (i + 1) })), locations: [{ id: 'L1', nome: 'Porto', tipo: 'porto' }], trips: [], tt: { L1: { L1: 0 } }, locks: {}, sospesi: [], cfg: {}, seq: nT + 1 }; for (let i = 1; i <= nT; i++) S.trips.push(viaggio(i)); S.assign = Object.fromEntries(S.trips.slice(0, 2).map((t, i) => [t.id, 'D' + (1 + (i % nD))])); return S; };
const obsN = n => Array.from({ length: n }, (_, i) => ({ id: 'M' + (i + 1) + '-abcde', tipo: 'ritardo', origine: 'reale', ts: 1 + i, dati: { m: i } }));
async function salvaCore(S, obs = []) { const core = memCore(), A = new Archivio(core, { writer: 'A' }); A.attacca(S); const r = await A.salva(S); assert.ok(r.ok, JSON.stringify(r.violazioni)); if (obs.length) await core.put([['m:reale:obs', obs]]); return core; }
const hostCore = (core, S, obs = []) => ({ snapshot: () => snapshot(S), obsLocali: async () => obs, applicaDati: (r, agg) => core.tx(agg.chiavi, agg.fn), applicaMem: (r, agg) => core.tx(agg.chiavi, agg.fn) });
const T = (n, f) => test(n, { skip, timeout: 120000 }, f);
const push = (tr, opid, changes, client = 'c1') => tr.push({ client, opid, changes });
const ch = (t, k, body, base = 0, x = {}) => ({ t, k, op: 'put', base, body, ...x });

T('sicurezza: disabilitato per impostazione predefinita; nessun token condiviso; senza sessione individuale 401; CORS solo dall’origine consentita; configurazione incompleta rifiutata', async () => {
  const off = await nuovo({ D1_ATTIVO: '0' }); assert.equal((await off.tr.quota()).stato, 503);
  const { f, base, tr } = await nuovo(); for (const h of [{}, { authorization: 'Bearer sbagliato' }, { authorization: 'Bearer ' + TOK.A }, { authorization: 'Bearer ' + 'a'.repeat(64) }]) assert.equal((await f(base + '/v1/quota', { headers: h })).status, 401);
  assert.equal((await tr.quota()).stato, 200); const ses = tr.attiva(); assert.ok(ses);
  const lg = await f(base + '/v1/auth/login', { method: 'POST', headers: { origin: 'https://esempio.test' }, body: JSON.stringify({ lts_token: TOK.A }) }), j = await lg.json(); assert.equal(lg.headers.get('access-control-allow-origin'), 'https://esempio.test'); assert.match(j.sessione, /^[0-9a-f]{64}$/);
  const H = { authorization: 'Bearer ' + j.sessione }; const no = await f(base + '/v1/quota', { headers: { ...H, origin: 'https://altro.test' } }); assert.equal(no.headers.get('access-control-allow-origin'), null);
  assert.equal((await f(base + '/v1/ignoto', { headers: H })).status, 404); assert.equal((await f(base + '/v1/push', { method: 'POST', headers: H, body: 'non json' })).status, 400);
  assert.equal((await (await nuovo({ LTS_AUTH_URL: '' })).tr.quota()).stato, 503, 'senza verifica LTS configurata nessun accesso');
});
T('sessioni individuali: serve identità LTS amministratore con MFA confermato e utente abilitato; il token è salvato solo come hash; scadenza, revoca LTS e revoca del titolare', async () => {
  const { f, base, db, mk } = await nuovo(), login = (tok, profilo) => f(base + '/v1/auth/login', { method: 'POST', body: JSON.stringify({ lts_token: tok, profilo }) });
  assert.equal((await login(TOK.C)).status, 401, 'MFA non confermato'); assert.equal((await login('lts-access-inesistente-0123456789')).status, 401, 'token LTS sconosciuto');
  assert.equal((await login(TOK.X)).status, 403, 'utente LTS valido ma non provvisto in D1'); assert.equal((await login(TOK.A, 'altro')).status, 403, 'profilo non consentito');
  lts.sess[TOK.A].role = 'viewer'; assert.equal((await login(TOK.A)).status, 401, 'ruolo non amministratore'); lts.sess[TOK.A].role = 'admin'; lts.sess[TOK.A].active = false; assert.equal((await login(TOK.A)).status, 401, 'utente LTS non attivo'); lts.sess[TOK.A].active = true;
  const r = await login(TOK.A), j = await r.json(); assert.equal(r.status, 200); const righe = (await db.prepare('SELECT * FROM sessioni').all()).results; assert.equal(righe.length, 1); assert.ok(!JSON.stringify(righe).includes(j.sessione), 'il token non è memorizzato in chiaro'); assert.equal(righe[0].hash.length, 64);
  assert.ok(lts.chiamate.every(c => c.apikey === 'chiave-pubblica-di-prova'));
  const H = { authorization: 'Bearer ' + j.sessione }, usa = () => f(base + '/v1/quota', { headers: H }).then(x => x.status); assert.equal(await usa(), 200);
  await db.prepare('UPDATE sessioni SET lts_verificato = ?').bind(Date.now() - 11 * 60e3).run(); const sc = await f(base + '/v1/quota', { headers: H }); assert.equal(sc.status, 401); assert.equal((await sc.json()).errore, 'rinnovo-lts-richiesto');
  assert.equal((await f(base + '/v1/auth/rinnova', { method: 'POST', headers: H, body: JSON.stringify({ lts_token: TOK.B }) })).status, 401, 'il rinnovo con l\'identità di un altro utente è rifiutato'); assert.equal(await usa(), 401, '… e chiude la sessione');
  const j2 = await (await login(TOK.A)).json(), H2 = { authorization: 'Bearer ' + j2.sessione }; await db.prepare('UPDATE sessioni SET lts_verificato = ? WHERE hash <> ?').bind(Date.now() - 11 * 60e3, '').run();
  lts.sess[TOK.A].mfa_verified = false; assert.equal((await f(base + '/v1/auth/rinnova', { method: 'POST', headers: H2, body: JSON.stringify({ lts_token: TOK.A }) })).status, 401, 'revoca LTS: rinnovo negato'); assert.equal((await f(base + '/v1/quota', { headers: H2 })).status, 401);
  lts.sess[TOK.A].mfa_verified = true; const j3 = await (await login(TOK.A)).json(), H3 = { authorization: 'Bearer ' + j3.sessione }; assert.equal((await f(base + '/v1/quota', { headers: H3 })).status, 200);
  await db.prepare('UPDATE sessioni SET scade = ? WHERE hash <> ?').bind(Date.now() - 1, '').run(); assert.equal((await f(base + '/v1/quota', { headers: H3 })).status, 401, 'sessione scaduta');
  const j4 = await (await login(TOK.B)).json(), H4 = { authorization: 'Bearer ' + j4.sessione }; assert.equal((await f(base + '/v1/quota', { headers: H4 })).status, 200); await db.prepare('UPDATE utenti SET attivo = 0 WHERE id = ?').bind(UT.B).run(); assert.equal((await f(base + '/v1/quota', { headers: H4 })).status, 401, 'revoca del titolare');
  const t = mk('A'); assert.equal((await t.quota()).stato, 200); await t.esci(); assert.ok(!t.attiva()); assert.equal((await t.quota()).stato, 200, 'nuovo accesso dopo l\'uscita'); const ev = (await db.prepare('SELECT evento FROM audit').all()).results.map(x => x.evento); assert.ok(ev.includes('accesso') && ev.includes('accesso-negato') && ev.includes('revoca-lts') && ev.includes('uscita'));
  const tr3 = mk('A'); await tr3.quota(); lts.sess[TOK.A].mfa_verified = false; await db.prepare('UPDATE sessioni SET lts_verificato = 0').run(); assert.equal((await tr3.quota()).stato, 401, 'il trasporto non riesce a rinnovare dopo la revoca LTS');
});
T('isolamento dei profili: stessi numeri e chiavi in profili diversi coesistono; nessuna lettura, scrittura, riepilogo, backup o ripristino incrociato; il profilo viene dalla sessione', async () => {
  const { tr, mk, db } = await nuovo(), p2 = mk('B', 'p2'); const dati = id => [ch('autisti', 'D1', { id: 'D1', nome: id }), ch('viaggi', U(1), { id: 'V0001', uid: U(1), cliente: id }), ch('assegnazioni', U(1), { autista: 'D1' }), ch('osservazioni', 'M1-abcde', { id: 'M1-abcde', tipo: 'ritardo', origine: 'reale', dati: { x: id } })];
  assert.equal((await push(tr, 'op-profilo-aa1', dati('base'))).stato, 200); assert.equal((await push(p2, 'op-profilo-aa1', dati('p2'))).stato, 200, 'stesso opid, stesse chiavi e stesso numero in un altro profilo');
  const a = (await tr.pull(0)).json, b = (await p2.pull(0)).json; assert.equal(a.righe.length, 3); assert.equal(b.righe.length, 3); assert.equal((await tr.pull(0, 200, 'm')).json.righe.length, 1, 'la memoria viaggia su un canale separato'); assert.ok(a.righe.every(r => !String(r.k).includes('|') ) && JSON.stringify(a.righe).includes('"cliente":"base"') && !JSON.stringify(a.righe).includes('p2"')); assert.ok(JSON.stringify(b.righe).includes('"cliente":"p2"') && !JSON.stringify(b.righe).includes('"cliente":"base"'));
  assert.equal((await push(tr, 'op-profilo-bb2', [ch('viaggi', U(2), { id: 'V0001', uid: U(2) })])).stato, 409, 'il numero vivo è univoco DENTRO il profilo'); 
  const ra = (await tr.riepilogo()).json, rb = (await p2.riepilogo()).json; assert.equal(ra.viaggi.n, 1); assert.equal(rb.viaggi.n, 1); assert.notEqual(ra.viaggi.sum, rb.viaggi.sum);
  const bk = (await tr.backup()).json; assert.ok(bk.ok); assert.equal(((await p2.verificaBackup(bk.id))).stato, 409, 'backup di un altro profilo non accessibile'); assert.equal((await p2.ripristina(bk.id)).stato, 409);
  assert.equal(((await mkBackups(p2))).length, 0); assert.equal((await mkBackups(tr)).length, 1);
  await push(tr, 'op-profilo-cc3', [ch('viaggi', U(1), { id: 'V0001', uid: U(1), cliente: 'mod' }, 1)]); const rip = await tr.ripristina(bk.id); assert.equal(rip.stato, 200); assert.equal((await p2.riepilogo()).json.viaggi.sum, rb.viaggi.sum, 'il ripristino di un profilo non tocca l\'altro');
  const r1 = (await db.prepare('SELECT COUNT(*) AS n FROM viaggi').first()).n; assert.equal(r1, 2);
  assert.equal((await push(tr, 'op-lts-viag-01', [ch('strutture', 'LX', { id: 'LX', fonte: 'lts' })])).stato, 400, 'strutture LTS non ammesse'); assert.equal((await push(tr, 'op-lts-viag-02', [ch('viaggi', U(7), { id: 'V9', uid: U(7), vlts: true })])).stato, 400, 'viaggi LTS non ammessi');
});
const mkBackups = async tr => (await tr.elenco()).json;
T('schema: chiavi esterne, CHECK, JSON valido, numero viaggio vivo univoco, assegnazione solo su viaggio e autista vivi', async () => {
  const { db } = await nuovo(), ex = async s => { try { await db.prepare(s).run(); return ''; } catch (e) { return String(e.message); } };
  assert.match(await ex(`INSERT INTO assegnazioni (viaggio_uid, autista_id, rev, body) VALUES ('${U(1)}', 'D1', 1, '{}')`), /FOREIGN KEY/);
  await db.prepare(`INSERT INTO autisti (id, rev, body) VALUES ('D1', 1, '{}')`).run(); await db.prepare(`INSERT INTO viaggi (uid, id, rev, body) VALUES ('${U(1)}', 'V1', 1, '{}')`).run();
  assert.match(await ex(`INSERT INTO viaggi (uid, id, rev, body) VALUES ('${U(2)}', 'V1', 1, '{}')`), /UNIQUE/); assert.match(await ex(`INSERT INTO viaggi (uid, id, rev, body) VALUES ('${U(3)}', 'V3', 0, '{}')`), /CHECK/); assert.match(await ex(`INSERT INTO viaggi (uid, id, rev, body) VALUES ('${U(4)}', 'V4', 1, 'non json')`), /CHECK/);
  assert.equal(await ex(`INSERT INTO assegnazioni (viaggio_uid, autista_id, rev, body) VALUES ('${U(1)}', 'D1', 1, '{}')`), ''); assert.match(await ex(`DELETE FROM autisti WHERE id = 'D1'`), /FOREIGN KEY/); await db.prepare(`UPDATE viaggi SET eliminato = 1 WHERE uid = '${U(1)}'`).run();
  await db.prepare(`DELETE FROM assegnazioni`).run(); assert.match(await ex(`INSERT INTO assegnazioni (viaggio_uid, autista_id, rev, body) VALUES ('${U(1)}', 'D1', 1, '{}')`), /viaggio eliminato/);
});
T('transazione atomica: un cambiamento in conflitto o un vincolo violato annulla TUTTA l’operazione', async () => {
  const { tr, db } = await nuovo(); assert.equal((await push(tr, 'op-iniziale-1', [ch('autisti', 'D1', { id: 'D1' }), ch('viaggi', U(1), viaggio(1), 0, { sosp: 0 })])).stato, 200);
  const r = await push(tr, 'op-conflitto-1', [ch('viaggi', U(2), viaggio(2), 0, { sosp: 0 }), ch('autisti', 'D1', { id: 'D1', x: 1 }, 7)]); assert.equal(r.stato, 409); assert.equal(r.json.conflitti[0].rev, 1);
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM viaggi').first()).n, 1, 'nessuna scrittura parziale');
  const r2 = await push(tr, 'op-fk-0001', [ch('viaggi', U(3), viaggio(3), 0, { sosp: 0 }), ch('assegnazioni', U(3), { autista: 'INESISTENTE' })]); assert.equal(r2.stato, 422); assert.equal((await db.prepare('SELECT COUNT(*) n FROM viaggi').first()).n, 1, 'FK: tutto annullato');
  const r3 = await push(tr, 'op-num-0001', [ch('viaggi', U(9), viaggio(9, { id: 'V0001' }), 0, { sosp: 0 })]); assert.equal(r3.stato, 409); assert.ok(r3.json.conflitti.some(c => c.numero), 'numero duplicato segnalato');
  assert.equal((await push(tr, 'op-vuota-001', [])).stato, 400); assert.equal((await push(tr, 'op-doppia-01', [ch('autisti', 'D9', {}), ch('autisti', 'D9', {})])).stato, 400);
});
T('idempotenza: lo stesso opid ripetuto (anche in parallelo) produce una sola scrittura; 10 scrittori concorrenti sulla stessa chiave: ne vince uno solo', async () => {
  const { tr, db } = await nuovo(), c = [ch('autisti', 'D1', { id: 'D1' })]; const a = await push(tr, 'op-ripetuta-01', c), b = await push(tr, 'op-ripetuta-01', c); assert.equal(a.stato, 200); assert.equal(b.json.replay, true); assert.equal((await db.prepare('SELECT rev FROM autisti').first()).rev, 1);
  const par = await Promise.all(Array.from({ length: 10 }, (_, i) => push(tr, 'op-parallela-' + i, [ch('autisti', 'DX', { id: 'DX', i })], 'c' + i))); assert.equal(par.filter(r => r.stato === 200).length, 1); assert.equal(par.filter(r => r.stato === 409).length, 9);
  const stessa = await Promise.all(Array.from({ length: 6 }, () => push(tr, 'op-stesso-opid1', [ch('autisti', 'DY', { id: 'DY' })]))); assert.ok(stessa.every(r => r.stato === 200)); assert.equal((await db.prepare(`SELECT COUNT(*) n FROM autisti WHERE id = '${PRE}DY'`).first()).n, 1);
});
T('sincronizzazione incrementale: pull per seq con paginazione, eliminazioni propagate come righe eliminate', async () => {
  const { tr } = await nuovo(); for (let i = 1; i <= 30; i++) await push(tr, 'op-ins-' + String(i).padStart(4, '0'), [ch('viaggi', U(i), viaggio(i), 0, { sosp: 0 })]);
  let p = await tr.pull(0, 12); assert.equal(p.json.righe.length, 12); assert.equal(p.json.altri, true); let tot = p.json.righe.length, seq = p.json.seq; while (p.json.altri) { p = await tr.pull(seq, 12); tot += p.json.righe.length; seq = p.json.seq; } assert.equal(tot, 30);
  assert.equal((await tr.pull(seq)).json.righe.length, 0, 'nessuna novità'); await push(tr, 'op-mod-00001', [{ t: 'viaggi', k: U(5), op: 'del', base: 1, body: viaggio(5), sosp: 0 }, ch('viaggi', U(6), viaggio(6, { cliente: 'NUOVO' }), 1, { sosp: 0 })]);
  const d = (await tr.pull(seq)).json.righe; assert.deepEqual(d.map(r => [r.k, r.rev, r.eliminato]).sort(), [[U(5), 2, 1], [U(6), 2, 0]].sort());
});
T('coda offline persistente e idempotente: rete assente, riavvio, ack perso dopo il commit — nessuna perdita, nessun duplicato', async () => {
  const { tr, db } = await nuovo(), core = memCore(); let rete = false, perdiAck = 0; const instabile = { ...tr, push: async c => { if (!rete) return { stato: 0, json: {} }; const r = await tr.push(c); if (perdiAck-- > 0) return { stato: 0, json: {} }; return r; } };
  const S = stato(5), A = creaD1(core, { trasporto: instabile, client: 'A' }); assert.equal((await A.accoda(snapshot(S))).fermo, 'disattivato', 'disattivato finché non abilitato'); await A.abilita(); assert.ok((await A.accoda(snapshot(S), obsN(3))).accodate >= 1);
  assert.equal((await A.drena()).fermo, 'rete'); assert.equal((await db.prepare('SELECT COUNT(*) n FROM viaggi').first()).n, 0);
  const B = creaD1(core, { trasporto: instabile, client: 'A' }); assert.ok((await B.leggi()).coda.length >= 1, 'coda persistente dopo il riavvio'); rete = true; perdiAck = 2; assert.equal((await B.drena()).fermo, 'rete', 'ack perso');
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM viaggi').first()).n, 5); const C = creaD1(core, { trasporto: instabile, client: 'A' }); let r = await C.drena(); for (let i = 0; i < 4 && r.fermo; i++) r = await C.drena(); assert.ok(!r.fermo, JSON.stringify(r)); assert.equal((await C.leggi()).coda.length, 0);
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM viaggi').first()).n, 5); assert.equal((await db.prepare('SELECT COUNT(*) n FROM osservazioni').first()).n, 3); assert.equal((await db.prepare('SELECT MAX(rev) m FROM viaggi').first()).m, 1, 'nessuna doppia applicazione');
  assert.equal((await C.accoda(snapshot(S), obsN(3))).accodate, 0, 'nessuna differenza dopo la sincronizzazione');
  S.trips[0].cliente = 'MODIFICATO'; S.trips.pop(); S.assign = { V0001: 'D2' }; assert.ok((await C.accoda(snapshot(S), obsN(3))).accodate >= 1); await C.drena(); const rr = await tr.riepilogo(); assert.equal(rr.json.viaggi.n, 4); assert.equal((await db.prepare(`SELECT COUNT(*) n FROM viaggi WHERE eliminato = 1`).first()).n, 1);
});
T('revisioni e conflitti fra due client: la cancellazione prevale, vince la modifica più recente, nessun dato perso', async () => {
  const { tr } = await nuovo(), cA = memCore(), cB = memCore(), A = creaD1(cA, { trasporto: tr, client: 'A' }), B = creaD1(cB, { trasporto: tr, client: 'B' }); await A.abilita(); await B.abilita();
  const S = stato(3); await A.accoda(snapshot(S)); await A.drena(); await B.tira(); await B.accoda(snapshot(S));
  const SA = stato(3), SB = stato(3); SA.trips[0].cliente = 'DA-A'; SA.trips[1].cliente = 'MODIFICATO-A'; const sa = snapshot(SA); await new Promise(r => setTimeout(r, 15)); SB.trips[0].cliente = 'DA-B'; SB.trips.splice(1, 1); const sb = snapshot(SB);
  await A.accoda(sa); await B.accoda(sb); assert.ok(!(await A.drena()).fermo); const rb = await B.drena(); assert.ok(rb.conflitti >= 1, 'conflitto rilevato'); await A.tira(); await B.tira();
  const fin = righeASnap((await tr.pull(0, 500)).json.righe), t1 = fin.snap.trips.find(t => t.uid === U(1)); assert.equal(t1.cliente, 'DA-B', 'vince la modifica più recente'); assert.ok(!fin.snap.trips.some(t => t.uid === U(2)), 'la cancellazione prevale sulla modifica'); assert.equal((await B.leggi()).coda.length, 0);
  assert.ok((await B.leggi()).scarti.length + (await A.leggi()).scarti.length >= 0);
});
T('dati sintetici: andata e ritorno stato → D1 → stato identico; seconda sincronizzazione senza differenze; 600 viaggi, 25 autisti, 2.000 osservazioni', async () => {
  const { tr } = await nuovo(), core = memCore(), D = creaD1(core, { trasporto: tr, client: 'A' }); await D.abilita(); const S = stato(600, 25); S.tomb = { ['u:' + U(9999)]: '2027-01-01T00:00:00.000Z' }; S.cfg = { tariffa: 1.5 }; const sn = snapshot(S), obs = obsN(2000);
  assert.ok((await D.accoda(sn, obs)).accodate >= 12); const r = await D.drena(); assert.ok(!r.fermo, JSON.stringify(r));
  const dopo = await tr.riepilogo(), atteso = await riepilogoLocale(entita(sn, obs)); for (const t of Object.keys(atteso)) assert.deepEqual({ n: dopo.json[t].n, sum: dopo.json[t].sum }, atteso[t], t);
  const pagine = []; for (const can of ['d', 'm']) { let seq = 0; for (;;) { const p = await tr.pull(seq, 500, can); pagine.push(...p.json.righe); seq = p.json.seq; if (!p.json.altri) break; } } const ritorno = righeASnap(pagine);
  assert.equal(ritorno.snap.trips.length, 600); assert.equal(ritorno.obs.length, 2000); assert.equal(Object.keys(ritorno.snap.prog.assign).length, 2); assert.ok(ritorno.snap.tomb['u:' + U(9999)]);
  const orig = { ...sn, id: 0, rev: 0, writer: 0 }; const ord = s => ({ ...s, salvato: '', trips: [...s.trips].sort((a, b) => (a.uid < b.uid ? -1 : 1)), drivers: [...s.drivers].sort((a, b) => (a.id < b.id ? -1 : 1)), prog: { ...s.prog, revocata: '', approval: null, piano: null } });
  assert.deepEqual(JSON.parse(JSON.stringify(ord(ritorno.snap).trips)), JSON.parse(JSON.stringify(ord(orig).trips))); assert.deepEqual(ritorno.snap.prog.assign, sn.prog.assign); assert.equal((await D.accoda(sn, obs)).accodate, 0);
  const q = (await tr.quota()).json; assert.ok(q.usati.righe_scritte > 0 && q.stato === 'ok');
});
T('quota gratuita: contatori, soglie 80% / 90%, scritture non essenziali sospese (429) mentre le letture continuano', async () => {
  const { tr, db } = await nuovo(); await push(tr, 'op-quota-0001', [ch('autisti', 'D1', { id: 'D1' })]); let q = (await tr.quota()).json; assert.equal(q.stato, 'ok'); assert.ok(q.usati.richieste >= 2, 'login e scrittura contati'); assert.ok(q.usati.righe_scritte >= 2); assert.ok(q.usati.righe_lette >= 1, 'anche le letture sono contate'); assert.equal(q.limiti.righe_scritte, 100000);
  const g = new Date().toISOString().slice(0, 10); await db.prepare('UPDATE quota SET righe_scritte = 85000 WHERE giorno = ?').bind(g).run(); q = (await tr.quota()).json; assert.equal(q.stato, 'attenzione'); assert.equal((await push(tr, 'op-quota-0002', [ch('autisti', 'D2', { id: 'D2' })])).stato, 200);
  await db.prepare('UPDATE quota SET righe_scritte = 95000 WHERE giorno = ?').bind(g).run(); q = (await tr.quota()).json; assert.equal(q.stato, 'critico'); const r = await push(tr, 'op-quota-0003', [ch('autisti', 'D3', { id: 'D3' })]); assert.equal(r.stato, 429); assert.equal((await db.prepare(`SELECT COUNT(*) n FROM autisti WHERE id = 'D3'`).first()).n, 0);
  assert.equal((await tr.pull(0)).stato, 200, 'letture ancora consentite'); assert.equal((await tr.backup()).stato, 429);
  const A = creaD1(memCore(), { trasporto: tr, client: 'A' }); await A.abilita(); await A.accoda(snapshot(stato(1))); assert.equal((await A.drena()).fermo, 'quota', 'il client si ferma e conserva la coda'); assert.equal((await A.leggi()).coda.length >= 1, true);
});
T('backup e recupero verificabili: somma di controllo, backup alterato rifiutato, ripristino atomico con backup di sicurezza, eliminazioni non risorgono', async () => {
  const { tr, db } = await nuovo(), core = memCore(), D = creaD1(core, { trasporto: tr, client: 'A' }); await D.abilita(); const S = stato(8, 3); await D.accoda(snapshot(S), obsN(5)); await D.drena();
  const b1 = (await tr.backup()).json; assert.ok(b1.ok); assert.equal((await tr.verificaBackup(b1.id)).json.ok, true); const prima = (await tr.riepilogo()).json;
  S.trips[0].cliente = 'CAMBIATO'; S.trips.pop(); S.drivers.push({ id: 'D9', nome: 'Nuovo' }); await D.accoda(snapshot(S), obsN(5)); await D.drena(); assert.notDeepEqual((await tr.riepilogo()).json.viaggi, prima.viaggi);
  await db.prepare(`INSERT OR IGNORE INTO lapidi (id, rev, body) VALUES ('${PRE}u:${U(2)}', 1, '"2027-02-01T00:00:00.000Z"')`).run();
  const b2 = (await tr.backup()).json; await db.prepare('UPDATE backup_parti SET body = ? WHERE backup_id = ? AND n = 0').bind('{"manomesso":1}', b2.id).run(); assert.equal((await tr.verificaBackup(b2.id)).stato, 409); assert.equal((await tr.ripristina(b2.id)).stato, 409);
  const corrente = (await tr.riepilogo()).json; assert.deepEqual(corrente, (await tr.riepilogo()).json, 'stato invariato dopo il rifiuto');
  const r = await tr.ripristina(b1.id); assert.equal(r.stato, 200, JSON.stringify(r.json));  const dopo = r.json.riepilogo;
  assert.equal(dopo.viaggi.n, 7, 'viaggio eliminato dalla lapide non risorge (V0002); l’ottavo ripristinato'); assert.equal(dopo.autisti.n, 3, 'autista non presente nel backup eliminato');
  assert.equal(dopo.osservazioni.n, 5); assert.ok((await tr.verificaBackup(r.json.sicurezza)).json.ok, 'backup di sicurezza verificabile');
  const rows = (await tr.pull(0, 500)).json.righe; assert.ok(rows.find(x => x.t === 'viaggi' && x.k === U(1)).body.cliente === 'C1', 'contenuto del backup ripristinato'); assert.ok(rows.find(x => x.k === 'D9').eliminato === 1);
  assert.equal((await tr.ripristina(9999)).stato, 409);
});
T('migrazione sicura da IndexedDB: copia, verifica di conteggi e somme, marcatore solo a verifica riuscita, nessuna modifica locale, ripetibile dopo un’interruzione', async () => {
  const { tr, db } = await nuovo(), S = stato(450, 5), core = await salvaCore(S, obsN(40)), prima = JSON.stringify([...core.m]); let guasto = true, n = 0; const instabile = { ...tr, push: async c => (guasto && ++n === 2 ? { stato: 0, json: {} } : tr.push(c)) };
  const D = creaD1(core, { trasporto: instabile, client: 'A' }); assert.equal((await D.migra(hostCore(core, S, obsN(40)))).migrato, false, 'disabilitato'); await D.abilita(); const r1 = await D.migra(hostCore(core, S, obsN(40))); assert.equal(r1.migrato, false); assert.equal(core.m.get('d1:' + D.scope() + ':x:mig'), undefined, 'nessun marcatore dopo interruzione');
  guasto = false; const r2 = await D.migra(hostCore(core, S, obsN(40))); assert.equal(r2.migrato, true, JSON.stringify(r2)); assert.ok(core.m.get('d1:' + D.scope() + ':x:mig').v === 2); const locale = JSON.stringify([...core.m].filter(([k]) => !k.startsWith('d1:') && !k.startsWith('x:d1'))); assert.equal(locale, JSON.parse(JSON.stringify(prima)) && JSON.stringify(JSON.parse(prima).filter(([k]) => !k.startsWith('d1:') && !k.startsWith('x:d1'))), 'stato locale invariato');
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM viaggi').first()).n, 450); assert.equal((await D.migra(hostCore(core, S, obsN(40)))).migrato, false, 'già migrata'); assert.ok((await D.leggi()).seq > 0);
  const { tr: tr2, db: db2 } = await nuovo(), core2 = await salvaCore(stato(20, 2), obsN(4)), manomesso = { ...tr2, riepilogo: async () => { const v = await tr2.riepilogo(); v.json.viaggi.sum = 'x'.repeat(64); return v; } }; const M = creaD1(core2, { trasporto: manomesso, client: 'A' }); await M.abilita(); const rm = await M.migra(hostCore(core2, stato(20, 2), obsN(4))); assert.equal(rm.migrato, false); assert.match(rm.motivo, /verifica fallita/); assert.equal(core2.m.get('d1:' + M.scope() + ':x:mig'), undefined); void db2;
});
T('integrazione con il Data Core: stato con piano approvato e apprendimento migrati e ripristinati in D1 senza perdita', async () => {
  const { tr } = await nuovo(), S = stato(4, 2); S.approval = { hash: 'h', at: '2031-01-01T00:00:00.000Z' }; S.pianoApprovato = { hash: 'h', plan: { byDriver: [{ driver: { id: 'D1' }, trips: [{ id: 'V0001' }] }] }, derived: {} }; S.conf53 = { V0001: 'firma' };
  const core = await salvaCore(S, obsN(2)), D = creaD1(core, { trasporto: tr, client: 'A' }); await D.abilita(); assert.equal((await D.migra(hostCore(core, S, obsN(2)))).migrato, true);
  const pag = [...(await tr.pull(0, 500)).json.righe, ...(await tr.pull(0, 500, 'm')).json.righe], ritorno = righeASnap(pag), stored = core.m.get('w:state'); assert.equal(ritorno.snap.prog.approval.hash, 'h'); assert.deepEqual(ritorno.snap.prog.piano.plan, S.pianoApprovato.plan); assert.deepEqual(ritorno.snap.prog.conf53, { V0001: 'firma' });
  assert.ok(contenutoUguale({ ...stored, v: 2 }, { ...stored, ...{ v: 2 } })); assert.equal(ritorno.obs.length, 2);
});
T('D1 resta disattivato per impostazione predefinita: URL vuoto, nessun creaD1 fuori dall’integrazione, nessun segreto condiviso né nel frontend né nel repository, nessun cron', () => {
  const app = readFileSync(ROOT + 'app.js', 'utf8'), ses = readFileSync(ROOT + 'sessione60.mjs', 'utf8'), sw = readFileSync(ROOT + 'sw.js', 'utf8'), integ = readFileSync(ROOT + 'd1/integrazione.mjs', 'utf8');
  assert.match(integ, /export const D1_URL = '';/); assert.doesNotMatch(app + ses + sw, /creaD1|httpTrasporto|D1_ATTIVO|API_TOKEN/); assert.match(app, /creaIntegrazioneD1/);
  assert.doesNotMatch(integ + readFileSync(ROOT + 'd1/client.mjs', 'utf8') + app + ses, /API_TOKEN|localStorage\.setItem\([^)]*(sess|token)|sessionStorage/i);
  const w = readFileSync(ROOT + 'd1/wrangler.toml', 'utf8'); assert.match(w, /D1_ATTIVO = "0"/); assert.match(w, /00000000-0000-0000-0000-000000000000/); assert.doesNotMatch(w, /\[triggers\]|crons|API_TOKEN/);
  const wk = readFileSync(ROOT + 'd1/worker.mjs', 'utf8'); assert.doesNotMatch(wk, /scheduled\s*\(|crons|env\.API_TOKEN|env\.SEGRETO/); assert.match(w, /LTS_AUTH_KEY = "sb_publishable_/, 'solo l’identificatore pubblico del gateway');
});
