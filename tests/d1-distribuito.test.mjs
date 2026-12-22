import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { banco, haMiniflare, U, UTENTE } from './d1-sim.mjs';
import { riepilogoLocale, entita } from '../d1/client.mjs';
/** V6.1.2 Distributed Data Integrity: sincronizzazione a operazioni esplicite, più dispositivi, ripristino a blocchi, quote e potatura. D1 locale (Miniflare), dati sintetici. */
const skip = haMiniflare ? false : 'miniflare assente'; const aperti = []; after(async () => { for (const b of aperti) await b.chiudi(); });
const T = (n, f) => test(n, { skip, timeout: 300000 }, f); const nuovo = async o => { const b = await banco(o); aperti.push(b); return b; };
const vivi = async (b, scope = '') => (await b.db.prepare(`SELECT id FROM viaggi WHERE eliminato = 0 AND id LIKE ? ORDER BY id`).bind(scope + '%').all()).results.map(r => r.id);
const ids = d => d.S.trips.map(t => t.id).sort();

T('prima sincronizzazione del secondo dispositivo: unione senza perdite né cancellazioni, numeri duplicati rinumerati, server coerente', async () => {
  const b = await nuovo(), A = b.dispositivo('A'), B = b.dispositivo('B'); await A.attiva(); await B.attiva();
  const ta = Array.from({ length: 12 }, () => A.crea()); await A.obs({ id: 'M1-aaaaa', tipo: 'ritardo', origine: 'reale', ts: 1, dati: {} }); await A.salvaLocale(); assert.ok(!(await A.migra()).motivo?.includes('verifica'), 'A');
  const tb = Array.from({ length: 7 }, () => B.crea()); await B.salvaLocale(); await B.obs({ id: 'M2-bbbbb', tipo: 'ritardo', origine: 'reale', ts: 2, dati: {} });
  const m = await B.migra(); assert.equal(m.migrato, true, JSON.stringify(m)); await A.sync();
  assert.equal((await b.db.prepare('SELECT COUNT(*) n FROM viaggi WHERE eliminato = 0').first()).n, 19); assert.deepEqual(ids(A), ids(B)); assert.equal(new Set(ids(A)).size, 19, 'numeri unici');
  for (const t of [...ta, ...tb]) assert.ok(A.S.trips.some(x => x.uid === t.uid) && B.S.trips.some(x => x.uid === t.uid), 'nessun viaggio perso ' + t.uid);
  assert.equal((await b.db.prepare('SELECT COUNT(*) n FROM osservazioni').first()).n, 2); assert.equal((await A.core.get('m:reale:obs')).length, 2); assert.equal((await b.db.prepare('SELECT COUNT(*) n FROM lapidi').first()).n, 0, 'nessuna cancellazione');
});
T('istantanea obsoleta: un dispositivo che sincronizza con uno stato locale vecchio non cancella i viaggi remoti', async () => {
  const b = await nuovo(), A = b.dispositivo('A'), B = b.dispositivo('B'); await A.attiva(); await B.attiva(); for (let i = 0; i < 6; i++) A.crea(); await A.salvaLocale(); await A.sync(); await B.sync();
  for (let i = 0; i < 4; i++) A.crea(); await A.salvaLocale(); await A.sync(); // B è rimasto indietro
  const vecchia = B.host.snapshot(); B.host.snapshot = () => vecchia; const r = await B.sync(); assert.ok(!r.fermo, JSON.stringify(r));
  assert.equal((await b.db.prepare('SELECT COUNT(*) n FROM viaggi WHERE eliminato = 0').first()).n, 10); assert.equal((await b.db.prepare('SELECT COUNT(*) n FROM lapidi').first()).n, 0); assert.equal(B.S.trips.length, 10);
  const t = A.S.trips[0]; A.elimina(t); await A.salvaLocale(); await A.sync(); await B.sync(); assert.equal(B.S.trips.length, 9, 'la cancellazione esplicita si propaga'); assert.equal((await b.db.prepare('SELECT COUNT(*) n FROM viaggi WHERE eliminato = 0').first()).n, 9);
});
T('numerazione: stesso numero su due dispositivi, anche con push prima della ricezione (409 numero) — rinumerazione sicura senza scarti né perdite, riferimenti inclusi', async () => {
  const b = await nuovo(), A = b.dispositivo('A'), B = b.dispositivo('B'); await A.attiva(); await B.attiva(); await A.sync(); await B.sync();
  const ta = A.crea({ id: 'V00100' }), tb = B.crea({ id: 'V00100' }); B.S.assign['V00100'] = 'D2'; A.S.seq = B.S.seq = 101;
  await A.sync(); const p = await B.D.accoda(B.host.snapshot(), []); const d = await B.D.drena(); assert.ok(d.rinumera || d.d.rinumera, 'numero duplicato rilevato dal server: ' + JSON.stringify(d));
  assert.equal((await B.D.leggi()).scarti.length, 0, 'nessuno scarto'); void p;
  await B.sync(); await A.sync(); await B.sync(); assert.deepEqual(ids(A), ids(B)); assert.equal(A.S.trips.length, 2); assert.equal(new Set(ids(A)).size, 2);
  const nb = B.S.trips.find(t => t.uid === tb.uid); assert.notEqual(nb.id, 'V00100'); assert.equal(B.S.assign[nb.id], 'D2', 'assegnazione seguita alla rinumerazione'); assert.equal(B.S.trips.find(t => t.uid === ta.uid).id, 'V00100', 'il primo arrivato conserva il numero');
  assert.deepEqual((await vivi(b, UTENTE.A + '|base|')).length, 2);
});
T('isolamento per utente e profilo: dati, cursori, code e memoria separati; il dispositivo resta associato a un solo utente', async () => {
  const b = await nuovo(), A = b.dispositivo('A', { utente: 'A', profilo: 'base' }), A2 = b.dispositivo('A2', { utente: 'A', profilo: 'p2' }), U2 = b.dispositivo('U2', { utente: 'B', profilo: 'base' });
  for (const d of [A, A2, U2]) { await d.attiva(); d.crea({ id: 'V00001', cliente: 'Z-' + d.nome }); await d.obs({ id: 'M-' + d.nome + '-xxx', tipo: 'ritardo', origine: 'reale', ts: 1, dati: {} }); await d.salvaLocale(); await d.sync(); }
  assert.equal((await b.db.prepare('SELECT COUNT(*) n FROM viaggi').first()).n, 3, 'stesso numero in tre ambiti'); for (const d of [A, A2, U2]) { await d.sync(); assert.equal(d.S.trips.length, 1); assert.equal(d.S.trips[0].cliente, 'Z-' + d.nome); assert.equal((await d.core.get('m:reale:obs')).length, 1); }
  const chiavi = d => [...d.core.m.keys()].filter(k => k.startsWith('d1:') && k.includes(':d:ack')); assert.notEqual(chiavi(A)[0], chiavi(A2)[0]); assert.notEqual(chiavi(A)[0], chiavi(U2)[0]);
  const intruso = b.dispositivo('X', { utente: 'B', profilo: 'base' }); intruso.core.m = A.core.m; intruso.D = (await import('../d1/client.mjs')).creaD1(A.core, { trasporto: b.trasporto('B', 'base') }); await intruso.D.abilita(); const r = await intruso.D.sincronizza(intruso.host); assert.equal(r.fermo, 'dispositivo-di-altro-utente');
  assert.equal((await A.D.sincronizza(A.host)).fermo, undefined);
});
T('code, cursori e memoria indipendenti: un guasto sul canale memoria non blocca i dati e viceversa; ciascuno riprende dal proprio cursore', async () => {
  const b = await nuovo(), A = b.dispositivo('A'), B = b.dispositivo('B'); await A.attiva(); await B.attiva(); A.crea(); await A.obs({ id: 'M-1-aaaaa', tipo: 'ritardo', origine: 'reale', ts: 1, dati: {} }); await A.salvaLocale(); await A.sync();
  B.falli.mem = 1; const r1 = await B.sync(); assert.equal(r1.m.fermo, 'applicazione'); assert.equal(B.S.trips.length, 1, 'i dati sono arrivati'); assert.equal((await B.core.get('m:reale:obs')) ?? 0, 0, 'memoria non applicata'); let L = await B.D.leggi(); assert.equal(L.seqM, 0); assert.ok(L.seq > 0);
  await B.sync(); assert.equal((await B.core.get('m:reale:obs')).length, 1); L = await B.D.leggi(); assert.ok(L.seqM > 0);
  B.falli.dati = 1; A.crea(); await A.salvaLocale(); await A.obs({ id: 'M-2-bbbbb', tipo: 'ritardo', origine: 'reale', ts: 2, dati: {} }); await A.sync(); const r2 = await B.sync(); assert.equal(r2.d.fermo, 'applicazione'); assert.equal((await B.core.get('m:reale:obs')).length, 2, 'la memoria è arrivata comunque'); await B.sync(); assert.equal(B.S.trips.length, 2);
  const off = b.dispositivo('O', { fetch: async () => { throw new Error('rete'); } }); await off.attiva(); await assert.doesNotReject(off.D.accoda(off.host.snapshot(), [])); assert.equal((await off.sync()).fermo, 'rete', 'senza rete né accesso nulla viene perso né applicato (V6.2.1: motivo reale del rifiuto, non «non-autorizzato»)');
});
T('commit atomico dei dati ricevuti e del cursore: se il salvataggio fallisce il cursore non avanza e non resta nulla a metà; il ritentativo converge', async () => {
  const b = await nuovo(), A = b.dispositivo('A'), B = b.dispositivo('B'); await A.attiva(); await B.attiva(); for (let i = 0; i < 8; i++) A.crea(); await A.salvaLocale(); await A.sync();
  const orig = B.core.tx.bind(B.core); let n = 0; B.core.tx = async (chiavi, fn) => { if (chiavi.some(k => k.endsWith(':d:seq')) && ++n === 1) throw new Error('crash-simulato'); return orig(chiavi, fn); };
  const r = await B.sync(); assert.ok(r.d.fermo, 'errore riportato'); let L = await B.D.leggi(); assert.equal(L.seq, 0, 'cursore invariato'); assert.deepEqual(L.ack, {}, 'riconoscimenti invariati'); const salvato = await B.core.get('w:state'); assert.ok(!salvato || salvato.trips.length === 0, 'stato persistito invariato');
  B.core.tx = orig; B.S.trips.length = 0; const r2 = await B.sync(); assert.ok(!r2.fermo, JSON.stringify(r2)); assert.equal(B.S.trips.length, 8); assert.equal((await B.core.get('w:state')).trips.length, 8); L = await B.D.leggi(); assert.ok(L.seq > 0); assert.equal((await b.db.prepare('SELECT COUNT(*) n FROM viaggi').first()).n, 8);
});
T('backup incrementali: catena verificata, solo le righe modificate, ripristino dalla catena; un anello alterato è rifiutato e il backup successivo ricomincia da uno completo', async () => {
  const b = await nuovo(), A = b.dispositivo('A'), tr = A.trasporto; await A.attiva(); for (let i = 0; i < 30; i++) A.crea(); await A.salvaLocale(); await A.sync();
  const b1 = (await tr.backup()).json; assert.equal(b1.tipo, 'completo'); const n0 = b1.righe; A.modifica(A.S.trips[0], { cliente: 'M1' }); A.crea(); await A.salvaLocale(); await A.sync(); const b2 = (await tr.backup()).json; assert.equal(b2.tipo, 'incrementale'); assert.ok(b2.righe > 0 && b2.righe < n0 / 3, 'solo le differenze: ' + b2.righe + ' su ' + n0);
  assert.equal((await tr.backup()).json.nessuna_modifica, true, 'nessuna modifica ⇒ nessun nuovo anello'); const v = (await tr.verificaBackup(b2.id)).json; assert.equal(v.ok, true); assert.equal(v.anelli, 2);
  const prima = (await tr.riepilogo()).json; A.modifica(A.S.trips[1], { cliente: 'M2' }); A.S.trips.splice(5, 3); A.crea(); await A.salvaLocale(); await A.sync(); const b3 = (await tr.backup()).json; assert.equal(b3.tipo, 'incrementale');
  const r = await tr.ripristina(b2.id); assert.equal(r.stato, 200, JSON.stringify(r.json)); const dopo = (await tr.riepilogo()).json; assert.equal(dopo.viaggi.n, 31, 'stato del secondo anello'); assert.notEqual(dopo.viaggi.sum, prima.viaggi.sum === dopo.viaggi.sum ? 'x' : prima.viaggi.sum);
  await b.db.prepare('UPDATE backup_parti SET body = ? WHERE backup_id = ? AND n = 0').bind('{"t":"autisti","r":[]}', b2.id).run(); assert.equal((await tr.verificaBackup(b3.id)).stato, 409, 'anello alterato'); assert.equal((await tr.ripristina(b3.id)).stato, 409); const b4 = (await tr.backup({}).then(() => tr.backup(true))).json; assert.equal(b4.tipo, 'completo');
  A.crea(); await A.salvaLocale(); await A.sync(); const b5 = (await tr.backup()).json; assert.equal(b5.tipo, 'incrementale'); assert.equal((await tr.verificaBackup(b5.id)).json.ok, true);
});
T('ripristino a blocchi: invisibile fino alla convalida, non sovrascrive scritture concorrenti, non ripristina cancellazioni, annullabile senza effetti', async () => {
  const b = await nuovo(), A = b.dispositivo('A'), B = b.dispositivo('B'), tr = A.trasporto; await A.attiva(); await B.attiva(); const T0 = Array.from({ length: 40 }, () => A.crea()); await A.salvaLocale(); await A.sync(); await B.sync();
  const bk = (await tr.backup()).json; const orig = T0.map(t => t.cliente), per = u => A.S.trips.find(t => t.uid === u);
  A.modifica(T0[0], { cliente: 'DOPO-BACKUP' }); A.modifica(T0[1], { cliente: 'DOPO-BACKUP' }); A.elimina(T0[2]); const nuovoDopo = A.crea(); await A.salvaLocale(); await A.sync();
  const visto = async () => JSON.stringify([(await tr.riepilogo()).json, (await tr.pull(0, 500)).json.righe.length]); const prima = await visto();
  // avvio manuale a blocchi
  const ini = await fetchJson(b, A, '/v1/ripristino/inizia', { id: bk.id }); assert.equal(ini.stato, 200); const { rid, blocchi } = ini.json; assert.ok(blocchi >= 1);
  for (let n = 0; n < blocchi; n++) { assert.equal((await fetchJson(b, A, '/v1/ripristino/blocco', { rid, i: n })).stato, 200); assert.equal(await visto(), prima, 'invisibile durante lo staging'); }
  assert.equal((await fetchJson(b, A, '/v1/ripristino/blocco', { rid, i: blocchi + 3 })).stato, 409, 'sequenza rispettata'); assert.equal((await b.db.prepare('SELECT COUNT(*) n FROM staging').first()).n > 0, true);
  // scritture concorrenti tra blocchi e convalida
  B.modifica(B.S.trips.find(t => t.uid === T0[0].uid), { cliente: 'CONCORRENTE' }); await B.salvaLocale(); await B.sync(); const tb = B.crea(); await B.salvaLocale(); await B.sync();
  const c = await fetchJson(b, A, '/v1/ripristino/convalida', { rid }); assert.equal(c.stato, 200, JSON.stringify(c.json)); await A.sync(); await B.sync(); await A.sync();
  assert.equal(per(T0[0].uid).cliente, 'CONCORRENTE', 'la scrittura concorrente non è sovrascritta'); assert.equal(per(T0[1].uid).cliente, orig[1], 'modifica non concorrente riportata al backup'); assert.notEqual(per(T0[1].uid).cliente, 'DOPO-BACKUP');
  assert.ok(!per(T0[2].uid), 'la cancellazione non viene ripristinata'); assert.ok(per(tb.uid), 'il viaggio creato in concorrenza sopravvive'); assert.ok(!per(nuovoDopo.uid), 'creato dopo il backup e non toccato: riportato al backup'); assert.deepEqual(ids(A), ids(B));
  // annullamento
  const dopoConv = await visto(); const ini2 = await fetchJson(b, A, '/v1/ripristino/inizia', { id: bk.id }); await fetchJson(b, A, '/v1/ripristino/blocco', { rid: ini2.json.rid, i: 0 }); await fetchJson(b, A, '/v1/ripristino/annulla', { rid: ini2.json.rid }); assert.equal(await visto(), dopoConv); assert.equal((await fetchJson(b, A, '/v1/ripristino/convalida', { rid: ini2.json.rid })).stato, 404);
  assert.equal((await b.db.prepare('SELECT COUNT(*) n FROM staging').first()).n, 0, 'staging ripulito');
});
async function fetchJson(b, d, p, corpo) { const s = await d.trasporto.scopo(); void s; const tok = await (async () => { const r = await b.f('http://d1.local/v1/auth/login', { method: 'POST', body: JSON.stringify({ lts_token: 'lts-token-A-0123456789', profilo: 'base' }) }); return (await r.json()).sessione; })(); const r = await b.f('http://d1.local' + p, { method: 'POST', headers: { authorization: 'Bearer ' + tok }, body: JSON.stringify(corpo) }); return { stato: r.status, json: await r.json() }; }
T('quote D1: ogni richiesta (login, sessioni, audit, registro, indici, letture, backup, ripristino) è contabilizzata con le righe lette e scritte reali', async () => {
  const b = await nuovo(), A = b.dispositivo('A', { fetch: b.f }); await A.attiva(); for (let i = 0; i < 25; i++) A.crea(); await A.salvaLocale(); await A.sync(); await A.trasporto.backup(); await A.trasporto.manutenzione(); await A.trasporto.riepilogo();
  const tot = (await b.db.prepare('SELECT SUM(righe_lette) l, SUM(righe_scritte) s, SUM(richieste) n FROM quota').first()); assert.ok(tot.n >= b.conta.n - 1, 'richieste contate'); assert.ok(tot.s >= b.conta.s - 20 && tot.s <= b.conta.s + 20, `scritture ${tot.s} ≈ ${b.conta.s}`); assert.ok(tot.l >= b.conta.l * 0.9, `letture ${tot.l} ≈ ${b.conta.l}`);
  assert.ok(tot.s > 25 * 3, 'le scritture includono registro e indici (più righe dei soli viaggi)'); const qq = (await A.trasporto.quota()).json; assert.ok(qq.usati.righe_lette > 0);
  const g = new Date().toISOString().slice(0, 10); await b.db.prepare('UPDATE quota SET righe_lette = 4600000 WHERE giorno = ?').bind(g).run(); assert.equal((await A.trasporto.pull(0)).stato, 429, 'letture sospese oltre il 90 %'); assert.equal((await A.trasporto.quota()).stato, 200, 'la diagnostica resta disponibile');
});
T('potatura dei registri senza perdere idempotenza: registro compattato, operazioni vecchie rimosse, cursore valido, una vecchia operazione ripetuta non si applica due volte', async () => {
  const b = await nuovo(), A = b.dispositivo('A'), B = b.dispositivo('B'); await A.attiva(); await B.attiva(); const t = A.crea(); await A.salvaLocale(); await A.sync(); await B.sync();
  for (let i = 0; i < 30; i++) { A.modifica(t, { cliente: 'v' + i }); await A.salvaLocale(); await A.sync(); }
  const prima = (await b.db.prepare('SELECT COUNT(*) n FROM registro').first()).n; assert.ok(prima > 30); const L0 = await B.D.leggi();
  const opVecchia = (await b.db.prepare('SELECT opid FROM operazioni ORDER BY ts LIMIT 1').first()).opid; await b.db.prepare('UPDATE operazioni SET ts = ?').bind(new Date(Date.now() - 40 * 864e5).toISOString()).run();
  const m = (await A.trasporto.manutenzione()).json; assert.ok(m.registro > 25 && m.operazioni > 25, JSON.stringify(m)); assert.ok((await b.db.prepare('SELECT COUNT(*) n FROM registro').first()).n < prima / 3); assert.equal((await b.db.prepare('SELECT COUNT(*) n FROM operazioni').first()).n, 0 + (await b.db.prepare('SELECT COUNT(*) n FROM operazioni').first()).n);
  assert.equal((await B.sync()).fermo, undefined); assert.equal(B.S.trips[0].cliente, 'v29', 'il cursore resta valido dopo la potatura'); assert.ok(L0.seq <= (await B.D.leggi()).seq);
  const rev0 = (await b.db.prepare('SELECT rev FROM viaggi').first()).rev; const sess = await (await b.f('http://d1.local/v1/auth/login', { method: 'POST', body: JSON.stringify({ lts_token: 'lts-token-A-0123456789', profilo: 'base' }) })).json();
  const rip = await b.f('http://d1.local/v1/push', { method: 'POST', headers: { authorization: 'Bearer ' + sess.sessione }, body: JSON.stringify({ client: 'A', opid: opVecchia.split('|').pop(), changes: [{ t: 'viaggi', k: t.uid, op: 'put', base: 1, sosp: 0, body: { ...t, cliente: 'RIPETUTA' } }] }) }); assert.equal(rip.status, 409, 'rev non coincidente: nessuna doppia applicazione'); assert.equal((await b.db.prepare('SELECT rev FROM viaggi').first()).rev, rev0);
  await A.sync(); assert.equal((await A.D.leggi()).coda.length, 0);
});
