import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { banco, haMiniflare, U } from './d1-sim.mjs';
import { memCore, Archivio } from '../core60.mjs';
import { unisci } from '../lavoro.js';
import { creaIntegrazioneD1 } from '../d1/integrazione.mjs';
/** V6.1.3 Final Data Reliability: isolamento tra profili e account, concorrenza PC/smartphone, ripristino storico divergente con >18.000 viaggi, interruzioni, quote. D1 locale (Miniflare), dati sintetici. */
const skip = haMiniflare ? false : 'miniflare assente', aperti = []; after(async () => { for (const b of aperti) await b.chiudi(); });
const T = (n, f) => test(n, { skip, timeout: 3600000 }, f), nuovo = async o => { const b = await banco(o); aperti.push(b); return b; };
const conta = async (b, sql, ...x) => (await b.db.prepare(sql).bind(...x).first()).n;
const S0 = () => ({ trips: [], sospesi: [], drivers: [{ id: 'D1', nome: 'Autista Uno' }], locations: [{ id: 'L1', nome: 'Porto', tipo: 'porto' }], tt: { L1: { L1: 0 } }, locks: {}, cfg: {}, tomb: {}, seq: 1, assign: {} });
/** App simulata con la STESSA integrazione dell'interfaccia (profilo locale, memoria per profilo, account LTS cambiabile). */
function app(b, { utente = 'A', profilo = 'a' } = {}) {
  const core = memCore(), S = S0(), arch = new Archivio(core, { writer: 'app' }); arch.attacca(S); arch.mem = 'reale-' + profilo; const st = { profilo }, acc = { utente };
  const ses = { core, archivio: arch, st, flush: async () => { await arch.salva(S); } };
  const I = creaIntegrazioneD1({ S, ses, unisci, url: 'http://d1.local', f: b.f, cliente: () => ({ authenticated: !!acc.utente, provaD1: async () => (acc.utente ? { access: 'lts-token-' + acc.utente + '-0123456789' } : null) }) });
  return { core, S, arch, st, acc, I, ses, viaggio: (n, extra = {}) => { const t = { id: 'V' + n, uid: U(n + (extra.base ?? 0)), uv: 2, cliente: 'C' + n, data: '2027-01-05', formato: '40', mod: new Date().toISOString(), ...extra }; delete t.base; S.trips.push(t); return t; },
    obs: async (o, prof = profilo) => core.tx(['m:reale-' + prof + ':obs'], cur => [['m:reale-' + prof + ':obs', [...(cur['m:reale-' + prof + ':obs'] ?? []), o]]]) };
}
T('profili e account: nessuna contaminazione di dati, memoria, sessioni e code offline', async () => {
  const b = await nuovo({ profili: ['a', 'b'] }), P = app(b, { utente: 'A', profilo: 'a' }); await P.core.put([['d1:attivo', true]]);
  P.viaggio(1); P.viaggio(2); await P.obs({ id: 'oa1', testo: 'profilo a' }, 'a'); await P.obs({ id: 'ob-segreta', testo: 'profilo b' }, 'b');
  let r = await P.I.sincronizza(); assert.ok(!r.fermo, JSON.stringify(r));
  const oss = (await b.db.prepare('SELECT id FROM osservazioni').all()).results.map(x => x.id); assert.equal(oss.length, 1, 'solo la memoria del profilo corrente'); assert.ok(oss[0].endsWith('oa1')); assert.ok(!oss.some(x => x.includes('segreta')), 'memoria di un altro profilo non inviata');
  const prima = await conta(b, 'SELECT COUNT(*) n FROM viaggi'), regPrima = await conta(b, 'SELECT COUNT(*) n FROM registro');
  // cambio di profilo locale: archivio SEPARATO (V6.1.4), mai lo stato dell'altro profilo; il profilo a non riceve nulla del profilo b
  const Pb = app(b, { utente: 'A', profilo: 'b' }); await Pb.core.put([['d1:attivo', true]]); assert.equal(Pb.S.trips.length, 0); Pb.viaggio(3, { base: 500 }); r = await Pb.I.sincronizza(); assert.ok(!r.fermo, JSON.stringify(r));
  assert.equal(await conta(b, 'SELECT COUNT(*) n FROM viaggi'), prima + 1); assert.equal(await conta(b, 'SELECT COUNT(*) n FROM viaggi WHERE uid LIKE ?', U(901) + '|a|%'), 2, 'profilo a invariato'); assert.equal(await conta(b, 'SELECT COUNT(*) n FROM viaggi WHERE uid LIKE ?', U(901) + '|b|%'), 1);
  assert.deepEqual(P.S.trips.map(t => t.id).sort(), ['V1', 'V2'], 'lo stato del profilo a non contiene viaggi del profilo b'); assert.ok(!(await Pb.core.get('m:reale-b:obs'))?.some(o => o.id === 'oa1'), 'la memoria di a non passa a b');
  // cambio di account LTS sullo stesso dispositivo: nessun invio con l'identità sbagliata
  P.acc.utente = 'B'; r = await P.I.sincronizza(); assert.ok(r.fermo, JSON.stringify(r)); assert.equal(await conta(b, 'SELECT COUNT(*) n FROM viaggi'), prima + 1); assert.equal(await conta(b, 'SELECT COUNT(*) n FROM utenti WHERE id = ?', U(902)), 1);
  assert.equal((await b.db.prepare("SELECT COUNT(*) n FROM viaggi WHERE uid LIKE ?").bind(U(902) + '%').first()).n, 0, 'nessun dato scritto per il secondo account');
  // ritorno dell'account originale: le code offline e i cursori ripartono dallo stesso ambito
  P.acc.utente = 'A'; P.viaggio(4); r = await P.I.sincronizza(); assert.ok(!r.fermo, JSON.stringify(r)); assert.equal(await conta(b, 'SELECT COUNT(*) n FROM viaggi WHERE eliminato = 0 AND uid LIKE ?', U(901) + '|a|%'), 3);
  // secondo utente su dispositivo proprio: ambito proprio, dati propri, nessuna visibilità dei dati di A
  const Q = app(b, { utente: 'B', profilo: 'a' }); await Q.core.put([['d1:attivo', true]]); Q.viaggio(9, { base: 9000 }); r = await Q.I.sincronizza(); assert.ok(!r.fermo, JSON.stringify(r)); assert.equal(Q.S.trips.length, 1, 'B non riceve i viaggi di A'); assert.equal(P.S.trips.length, 3, 'A non riceve quelli di B'); assert.ok(!P.S.trips.some(t => t.cliente === 'C9'));
  // stesso utente, profilo diverso, altro dispositivo: ambito separato
  const R = app(b, { utente: 'A', profilo: 'b' }); await R.core.put([['d1:attivo', true]]); r = await R.I.sincronizza(); assert.ok(!r.fermo, JSON.stringify(r)); assert.deepEqual(R.S.trips.map(t => t.id), ['V3'], 'il profilo b riceve solo i propri viaggi, non quelli del profilo a'); assert.equal((await R.core.get('m:reale-b:obs')) ?? 0, 0);
  // chiavi locali: ogni ambito ha code/cursori/ack propri
  const chiavi = (await P.core.chiavi()).filter(k => k.startsWith('d1:')); assert.ok(chiavi.every(k => /^d1:(attivo|legato|giorno|[0-9a-f]{24}:)/.test(k)), chiavi.join(','));
});
T('PC e smartphone contemporanei: sincronizzazioni concorrenti, anche sullo stesso dispositivo, senza duplicazioni né perdite', async () => {
  const b = await nuovo(), D = ['PC', 'Tel', 'Tab'].map(n => b.dispositivo(n, { fetch: b.f })); for (const d of D) await d.attiva(); const creati = new Set(), eliminati = new Set();
  for (let g = 0; g < 12; g++) {
    for (const d of D) { for (let k = 0; k < 15; k++) creati.add(d.crea().uid); for (const t of d.S.trips.slice(-8)) d.modifica(t, { g, stato: 'ok-' + d.nome }); if (g % 3 === 2 && d.S.trips.length > 20) { const t = d.S.trips[3]; eliminati.add(t.uid); d.elimina(t); } await d.obs({ id: `o-${d.nome}-${g}`, testo: 'x' }); await d.salvaLocale(); }
    const rs = await Promise.all([...D.map(d => d.sync()), D[0].sync(), D[1].sync()]); for (const r of rs) assert.ok(!r.fermo || r.fermo === 'occupato', JSON.stringify(r).slice(0, 200));
  }
  for (let i = 0; i < 3; i++) for (const d of D) await d.sync();
  const uidSrv = (await b.db.prepare('SELECT uid FROM viaggi WHERE eliminato = 0').all()).results.map(r => r.uid.split('|').pop()).sort();
  for (const d of D) { assert.deepEqual(d.S.trips.map(t => t.uid).sort(), uidSrv, d.nome); assert.equal(new Set(d.S.trips.map(t => t.id)).size, d.S.trips.length, 'numeri univoci'); }
  const attesi = [...creati].filter(u => !eliminati.has(u)); assert.deepEqual(uidSrv, attesi.sort(), 'nessuna perdita né duplicazione né cancellazione ripristinata'); assert.equal(await conta(b, 'SELECT COUNT(*) n FROM osservazioni'), 36);
});
const N = +(process.env.D1_VIAGGI ?? 2000), oggi = () => new Date().toISOString().slice(0, 10);
T(`ripristino di un backup storico divergente (${N} viaggi): quote verificate prima, interruzione e ripresa, nessuna duplicazione, scritture concorrenti e offline conciliate, cancellazioni non ripristinate`, async () => {
  const b = await nuovo(), A = b.dispositivo('A', { fetch: b.f }), B = b.dispositivo('B', { fetch: b.f }), rete = { off: false }, C = b.dispositivo('C', { fetch: (u, i) => (rete.off ? Promise.reject(new Error('offline')) : b.f(u, i)) }), tr = A.trasporto, giorno = () => b.db.prepare('DELETE FROM quota').run(), t0 = Date.now();
  let tok = null; const accedi = async () => { tok = (await (await b.f('http://d1.local/v1/auth/login', { method: 'POST', body: JSON.stringify({ lts_token: 'lts-token-A-0123456789', profilo: 'base' }) })).json()).sessione; }, post = async (p, c) => { if (!tok) await accedi(); const q = () => b.f('http://d1.local' + p, { method: 'POST', headers: { authorization: 'Bearer ' + tok }, body: JSON.stringify(c) }); let r = await q(); if (r.status === 401) { await accedi(); r = await q(); } return { stato: r.status, json: await r.json() }; };
  for (const d of [A, B, C]) await d.attiva();
  const T0 = []; for (let k = 0; k < N; k += 2600) { for (let i = 0; i < Math.min(2600, N - k); i++) T0.push(A.crea()); await A.salvaLocale(); await A.sync(); await giorno(); }
  await B.sync(); await C.sync(); await giorno(); assert.equal(await conta(b, 'SELECT COUNT(*) n FROM viaggi WHERE eliminato = 0'), N); const origine = new Map(T0.map(t => [t.uid, t.cliente]));
  const bk = (await tr.backup(true)).json; assert.equal(bk.tipo, 'completo'); assert.ok(bk.righe >= N); await giorno();
  const nMod = Math.floor(N * 0.165), nDel = Math.floor(N * 0.082), nNew = Math.floor(N * 0.066); // divergenza storica reale
  for (let i = 0; i < nMod; i++) A.modifica(T0[i], { cliente: 'DIV' + i, stato: 'cambiato' }); const eliminati = T0.slice(nMod, nMod + nDel).map(t => t.uid); for (let i = nMod; i < nMod + nDel; i++) A.elimina(T0[i]); for (let i = 0; i < nNew; i++) B.crea();
  await A.salvaLocale(); await B.salvaLocale(); for (let k = 0; k < 3; k++) { await A.sync(); await B.sync(); await giorno(); } await C.sync(); await giorno();
  // C va offline: modifica un viaggio che il ripristino riporterà indietro, ne crea di nuovi, ne elimina uno estraneo
  const uC = T0[0], estraneo = T0[N - 5]; C.modifica(C.S.trips.find(t => t.uid === uC.uid), { cliente: 'OFFLINE-C' }); const nuoviC = Array.from({ length: 50 }, () => C.crea().uid); C.elimina(C.S.trips.find(t => t.uid === estraneo.uid)); await C.salvaLocale(); rete.off = true; const so = await C.sync(); assert.equal(so.fermo, 'rete'); assert.ok((await C.D.leggi()).coda.length > 0, 'coda offline persistente'); rete.off = false;
  const prima = JSON.stringify((await tr.riepilogo()).json.viaggi), liveSrv = () => conta(b, 'SELECT COUNT(*) n FROM viaggi WHERE eliminato = 0');
  // 1. controllo PREVENTIVO: quota insufficiente ⇒ rifiuto prima di qualunque modifica
  await b.db.prepare('INSERT OR REPLACE INTO quota (giorno, richieste, righe_lette, righe_scritte) VALUES (?, 0, 0, 89900)').bind(oggi()).run();
  let r = await post('/v1/ripristino/inizia', { id: bk.id }); assert.equal(r.stato, 429, JSON.stringify(r.json)); assert.equal(r.json.errore, 'quota-insufficiente'); assert.ok(r.json.stima.scritte > r.json.disponibile.scritte); assert.equal(await conta(b, 'SELECT COUNT(*) n FROM ripristini'), 0); assert.equal(await conta(b, 'SELECT COUNT(*) n FROM staging'), 0);
  await giorno();
  // 2. staging con interruzione e ripresa: blocchi ripetuti idempotenti, fuori sequenza rifiutati
  const ini = await post('/v1/ripristino/inizia', { id: bk.id }); assert.equal(ini.stato, 200); const { rid, blocchi } = ini.json, meta = Math.max(1, Math.floor(blocchi / 2)); for (let n = 0; n < meta; n++) assert.equal((await post('/v1/ripristino/blocco', { rid, i: n })).stato, 200);
  assert.equal(await conta(b, 'SELECT COUNT(*) n FROM viaggi WHERE eliminato = 0'), await liveSrv()); assert.equal(JSON.stringify((await tr.riepilogo()).json.viaggi), prima, 'invisibile durante lo staging');
  const inStaging = await conta(b, 'SELECT COUNT(*) n FROM staging'); assert.equal((await post('/v1/ripristino/blocco', { rid, i: 0 })).json.replay, true); assert.equal(await conta(b, 'SELECT COUNT(*) n FROM staging'), inStaging, 'ripetizione di un blocco: nessuna duplicazione'); if (blocchi > meta + 1) assert.equal((await post('/v1/ripristino/blocco', { rid, i: meta + 1 })).stato, 409);
  assert.equal((await post('/v1/ripristino/convalida', { rid })).stato, 409, 'convalida con blocchi incompleti rifiutata'); // «arresto» del client: si riprende dallo stesso rid
  for (let n = meta; n < blocchi; n++) assert.equal((await post('/v1/ripristino/blocco', { rid, i: n })).stato, 200); const totStaging = await conta(b, 'SELECT COUNT(*) n FROM staging'); assert.ok(totStaging >= bk.righe);
  // 3. scrittura concorrente durante la finestra: protetta dal ripristino
  const prot = T0[Math.min(7, nMod - 1)]; A.modifica(A.S.trips.find(t => t.uid === prot.uid), { cliente: 'CONCORRENTE' }); await A.salvaLocale(); await A.sync();
  // 4. controllo preventivo anche alla convalida: quota esaurita ⇒ nulla cambia, lo staging resta
  await b.db.prepare('INSERT OR REPLACE INTO quota (giorno, richieste, righe_lette, righe_scritte) VALUES (?, 0, 0, 89900)').bind(oggi()).run(); const dopoConc = JSON.stringify((await tr.riepilogo()).json.viaggi);
  r = await post('/v1/ripristino/convalida', { rid }); assert.equal(r.stato, 429, JSON.stringify(r.json).slice(0, 300)); assert.equal(JSON.stringify((await tr.riepilogo()).json.viaggi), dopoConc); assert.equal(await conta(b, 'SELECT COUNT(*) n FROM staging'), totStaging, 'staging intatto'); await giorno();
  b.conta.l = 0; b.conta.s = 0; r = await post('/v1/ripristino/convalida', { rid }); assert.equal(r.stato, 200, JSON.stringify(r.json).slice(0, 300)); const reale = { l: b.conta.l, s: b.conta.s };
  assert.ok(reale.s <= r.json.stima.scritte, `scritture reali ${reale.s} ≤ stima ${r.json.stima.scritte}`); assert.ok(reale.l <= r.json.stima.lette, `letture reali ${reale.l} ≤ stima ${r.json.stima.lette}`); assert.ok(reale.s < 0.9 * 100000, 'convalida entro la quota giornaliera');
  { const sic = await conta(b, "SELECT COUNT(*) n FROM backup WHERE motivo = 'prima-ripristino'"), seq = await conta(b, 'SELECT MAX(seq) n FROM registro'), d = await post('/v1/ripristino/convalida', { rid }); assert.equal(d.stato, 200); assert.equal(d.json.replay, true, 'seconda convalida (V6.2.1): esito originale, nessuna doppia applicazione'); assert.equal(await conta(b, "SELECT COUNT(*) n FROM backup WHERE motivo = 'prima-ripristino'"), sic); assert.equal(await conta(b, 'SELECT MAX(seq) n FROM registro'), seq, 'nessuna scrittura sui dati'); } assert.equal(await conta(b, 'SELECT COUNT(*) n FROM staging'), 0);
  // 5. convergenza dei dispositivi (anche quello con coda offline)
  await giorno(); for (let k = 0; k < 3; k++) { for (const d of [A, B, C]) { const s = await d.sync(); assert.ok(!s.fermo, JSON.stringify(s).slice(0, 200)); await giorno(); } }
  const attesi = new Set(T0.map(t => t.uid)); for (const u of eliminati) attesi.delete(u); attesi.delete(estraneo.uid); for (const u of nuoviC) attesi.add(u);
  const srv = (await b.db.prepare('SELECT uid FROM viaggi WHERE eliminato = 0').all()).results.map(x => x.uid.split('|').pop()); assert.equal(srv.length, new Set(srv).size); assert.deepEqual([...srv].sort(), [...attesi].sort(), 'nessun viaggio perso, duplicato o cancellazione ripristinata; i viaggi nati dopo il backup sono stati riportati allo stato del backup');
  for (const d of [A, B, C]) { assert.deepEqual(d.S.trips.map(t => t.uid).sort(), [...attesi].sort(), d.nome); assert.equal(new Set(d.S.trips.map(t => t.id)).size, d.S.trips.length, 'numeri univoci ' + d.nome); }
  const cl = (d, u) => d.S.trips.find(t => t.uid === u)?.cliente; assert.equal(cl(A, prot.uid), 'CONCORRENTE'); assert.equal(cl(B, prot.uid), 'CONCORRENTE'); for (const d of [A, B, C]) { for (const i of [0, 1, nMod - 1].filter(i => T0[i].uid !== prot.uid)) assert.equal(cl(d, T0[i].uid), origine.get(T0[i].uid), `riportato al backup (${d.nome}, ${i})`); }
  assert.equal(cl(C, uC.uid), origine.get(uC.uid), 'la modifica offline più vecchia del ripristino non lo sovrascrive'); assert.equal(await conta(b, 'SELECT COUNT(*) n FROM backup WHERE motivo = ?', 'prima-ripristino'), 1, 'backup di sicurezza creato');
  console.log(`# RISULTATO ripristino ${N} viaggi: staging ${totStaging} righe; convalida letture/scritture ${reale.l}/${reale.s} (stima ${r.json.stima.lette}/${r.json.stima.scritte}); ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  assert.ok(b.conta.qmax <= 50, `limite Free di 50 query per invocazione rispettato: massimo ${b.conta.qmax} (${b.conta.qper})`); console.log(`# RISULTATO query D1 per invocazione: massimo ${b.conta.qmax} (${b.conta.qper})`);
});
