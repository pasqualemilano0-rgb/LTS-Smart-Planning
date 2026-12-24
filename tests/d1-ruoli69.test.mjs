import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { banco, haMiniflare, UTENTE, SCHEMA3, MIGRA4, ROLLBACK4 } from './d1-sim.mjs';
/** V6.9 Fase 1: spazio operativo condiviso su D1 locale (Miniflare): ruoli server-side, allowlist, validazione profonda, impegni atomici tra dispositivi, postazioni piazzale, migrazione 3→4 e rollback. Dati sintetici, nessuna risorsa cloud. */
const T = (n, f) => test(n, haMiniflare ? { timeout: 180000 } : { skip: 'Miniflare assente: non eseguito' }, f);
async function rig(o) {
  const b = await banco(o);
  for (const [u, r] of [['A', 'admin'], ['B', 'programmatore'], ['C', 'piazzale']]) await b.db.prepare('INSERT INTO ruoli (spazio, utente_id, ruolo) VALUES (?, ?, ?)').bind('lts', UTENTE[u], r).run();
  const api = async (tok, metodo, p, corpo) => { const r = await b.f('http://d1.local' + p, { method: metodo, headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined }); return { stato: r.status, json: await r.json() }; };
  const entra = async (u, o = { spazio: 'lts' }) => api(null, 'POST', '/v1/auth/login', { lts_token: 'lts-token-' + u + '-0123456789', ...o });
  const tok = async u => (await entra(u)).json.sessione;
  let n = 0; const push = (t, changes, opid = 'op-' + String(++n).padStart(8, '0')) => api(t, 'POST', '/v1/push', { client: 'disp-' + n, opid, changes });
  const pull = (t, since = 0, canale = '') => api(t, 'GET', '/v1/pull?since=' + since + (canale ? '&canale=' + canale : ''));
  return { ...b, api, entra, tok, push, pull };
}
import { iso6346Check } from '../containers.js';
let nc = 0; const cont = () => { const x = 'MSCU' + String(100000 + ++nc); return x + iso6346Check(x); };
const viaggio = (k, base, extra = {}) => ({ t: 'viaggi', k, op: 'put', base, body: { id: 'V' + k.slice(-5), cliente: 'ALFA', valore: 77, tariffaCents: 5000, container: cont(), nota: 'nota interna', ...extra } });
const evento = (tipo, o = {}) => ({ t: 'osservazioni', k: 'ev-' + tipo + '-' + Math.random().toString(36).slice(2, 10), op: 'put', base: 0, body: { tipo, container: 'MSCU1234566', ts: '2027-01-05T08:00:00Z', origine: 'reale', ...o } });
const booking = (id, qta, rev = 1) => ({ t: 'osservazioni', k: 'bk-' + id + '-' + rev, op: 'put', base: 0, body: { tipo: 'booking', origine: 'reale', cid: 'MSC|T1|' + id, dati: { id, qta, rev, compagnia: 'MSC' }, ts: 1 } });

T('spazio condiviso: PC e smartphone vedono la stessa generazione; revisioni, conflitto 409 senza perdita, idempotenza; profilo personale isolato', async () => {
  const b = await rig(); try {
    const pc = await b.tok('A'), tel = await b.tok('B'), k = 'viaggio-00000001';
    assert.equal((await b.entra('A')).json.ruolo, 'admin'); assert.equal((await b.entra('A')).json.scopo, (await b.entra('B')).json.scopo, 'stesso spazio');
    assert.equal((await b.push(pc, [viaggio(k, 0)])).stato, 200);
    assert.deepEqual((await b.pull(tel)).json.righe.map(r => [r.k, r.rev, r.body.valore]), [[k, 1, 77]]);
    const c = (await b.pull(pc)).json.righe[0].body.container;
    const [x, y] = await Promise.all([b.push(pc, [viaggio(k, 1, { ora: '08:00', container: c })]), b.push(tel, [viaggio(k, 1, { ora: '09:00', container: c })])]);
    assert.deepEqual([x.stato, y.stato].sort(), [200, 409], 'una sola modifica vince, l’altra riceve conflitto');
    const fin = (await b.pull(pc)).json.righe.at(-1); assert.equal(fin.rev, 2); assert.ok(['08:00', '09:00'].includes(fin.body.ora));
    const v2 = viaggio('viaggio-00000002', 0), r1 = await b.push(pc, [v2], 'ripetuta-0001'), r2 = await b.push(pc, [v2], 'ripetuta-0001');
    assert.deepEqual([r1.stato, r2.stato, r2.json.replay], [200, 200, true]);
    const pers = (await b.entra('A', { profilo: 'base' })).json.sessione; assert.deepEqual((await b.pull(pers)).json.righe, [], 'profilo personale isolato dallo spazio');
    assert.equal((await b.push(pers, [viaggio('viaggio-00000003', 0, { container: c })])).stato, 200, 'impegni solo nello spazio condiviso');
  } finally { await b.chiudi(); }
});

T('allowlist per tabella e ruolo + validazione profonda: extra, note, token sintetici, valori non validi, osservazioni simulate', async () => {
  const b = await rig(); try {
    const adm = await b.tok('A'), prg = await b.tok('B'), pz = await b.tok('C');
    const aut = { t: 'autisti', k: 'aut-1', op: 'put', base: 0, body: { id: 'aut-1', nome: 'Rossi Mario', targa: 'AB123CD', storico: { totale: 1234, mese: '2027-01' }, compensoGiorno: 120 } };
    assert.equal((await b.push(adm, [aut, viaggio('viaggio-00000001', 0, { dettagli: { prezzo: 9 } }), { t: 'config', k: 'cfg', op: 'put', base: 0, body: { soglia: 1 } }, evento('arrivo'), booking('BK1', 3)])).stato, 200);
    const vp = (await b.pull(pz)).json.righe, vm = (await b.pull(pz, 0, 'm')).json.righe;
    assert.deepEqual(vp.map(r => r.t), ['viaggi'], 'piazzale: niente autisti, config, assegnazioni');
    assert.deepEqual(Object.keys(vp[0].body).sort(), ['container', 'id'], 'solo campi in allowlist (niente cliente, valore, note, oggetti annidati)');
    assert.deepEqual(vm.map(r => r.body.tipo), ['arrivo'], 'piazzale: solo eventi di piazzale, niente booking');
    const ap = (await b.pull(prg)).json.righe.find(r => r.t === 'autisti').body; assert.deepEqual(Object.keys(ap).sort(), ['id', 'nome', 'targa'], 'programmatore: autisti senza compensi');
    assert.ok((await b.pull(prg)).json.righe.find(r => r.t === 'viaggi').body.valore, 'programmatore: pianificazione completa');
    assert.equal((await b.push(prg, [{ ...aut, k: 'aut-2', body: { id: 'aut-2', nome: 'X' } }])).stato, 400, 'programmatore: anagrafica autisti in sola lettura');
    const no = [
      [adm, viaggio('viaggio-00000009', 0, { extra: { profondo: { token: 'x' } } })], [adm, viaggio('viaggio-00000009', 0, { allegati: [{ a: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJhLWZpbnRh' }] })],
      [adm, viaggio('viaggio-00000009', 0, { note: 'Bearer abcdef' })], [adm, viaggio('viaggio-00000009', 0, { x: 'a'.repeat(4001) })], [adm, viaggio('viaggio-00000009', 0, { profondo: [[[[[[[[[[1]]]]]]]]]] })],
      [adm, evento('arrivo', { origine: 'simulazione' })], [adm, evento('arrivo', { origine: undefined })], [adm, viaggio('viaggio-00000009', 0, { meta: { simulata: true } })],
      [pz, evento('arrivo', { nota: 'ciao' })], [pz, evento('arrivo', { valore: 5 })], [pz, evento('arrivo', { ts: 'ieri' })], [pz, evento('arrivo', { ts: '2027-02-30T08:00:00Z' })],
      [pz, evento('arrivo', { container: 'MSCU12' })], [pz, evento('arrivo', { conferma: 'si' })], [pz, evento('arrivo', { sede: { via: 'x' } })], [pz, evento('aggancio')], [pz, evento('volo')],
      [pz, evento('arrivo', { origine: 'pubblica' })], [pz, viaggio('viaggio-00000009', 0)], [pz, booking('BK9', 1)],
    ];
    for (const [t, c] of no) assert.equal((await b.push(t, [c])).stato, 400, JSON.stringify(c.body));
    assert.equal((await b.push(pz, [evento('aggancio', { conferma: true, sede: 'Piazzale Nord' }), evento('arrivo')])).stato, 200);
    assert.equal((await b.db.prepare("SELECT COUNT(*) AS n FROM viaggi WHERE body LIKE '%eyJ%' OR body LIKE '%Bearer%'").first()).n, 0);
  } finally { await b.chiudi(); }
});

T('atomicità tra dispositivi: un container su un solo viaggio, booking entro la quantità, anche con invii concorrenti; liberazione su eliminazione', async () => {
  const b = await rig(); try {
    const [pc, tel, tab] = [await b.tok('A'), await b.tok('B'), await b.tok('A')], c = 'MSCU7654329';
    const corsa = await Promise.all([pc, tel, tab].map((t, i) => b.push(t, [viaggio('viaggio-0000010' + i, 0, { container: c })])));
    assert.deepEqual(corsa.map(r => r.stato).sort(), [200, 409, 409]); assert.ok(corsa.filter(r => r.stato === 409).every(r => r.json.conflitti[0].impegno === 'container'));
    assert.equal((await b.db.prepare("SELECT COUNT(*) AS n FROM viaggi WHERE eliminato = 0 AND json_extract(body, '$.container') = ?").bind(c).first()).n, 1);
    assert.equal((await b.push(pc, [viaggio('viaggio-00000201', 0, { container: 'MSCU1111113' }), viaggio('viaggio-00000202', 0, { container: 'MSCU1111113' })])).stato, 409, 'doppione nella stessa operazione');
    assert.equal((await b.db.prepare("SELECT COUNT(*) AS n FROM viaggi WHERE body LIKE '%MSCU1111113%'").first()).n, 0, 'operazione atomica: nulla scritto');
    assert.equal((await b.push(pc, [booking('BK1', 2)])).stato, 200);
    const bk = await Promise.all([pc, tel, tab, pc].map((t, i) => b.push(t, [viaggio('viaggio-0000030' + i, 0, { bk68: 'BK1' })])));
    assert.deepEqual(bk.map(r => r.stato).sort(), [200, 200, 409, 409]); assert.equal(bk.find(r => r.stato === 409).json.conflitti[0].impegno, 'booking');
    assert.equal((await b.push(pc, [viaggio('viaggio-00000310', 0, { bk68: 'BK1', mag64: { tipo: 'riutilizzo' } })])).stato, 200, 'riutilizzo non consuma il booking');
    assert.equal((await b.push(pc, [booking('BK1', 3, 2)])).stato, 200); assert.equal((await b.push(tel, [viaggio('viaggio-00000311', 0, { bk68: 'BK1' })])).stato, 200, 'nuova revisione del booking: quantità 3');
    const vivo = (await b.pull(pc)).json.righe.find(r => r.t === 'viaggi' && r.body.container === c);
    assert.equal((await b.push(pc, [{ t: 'viaggi', k: vivo.k, op: 'del', base: vivo.rev, body: vivo.body }])).stato, 200);
    assert.equal((await b.push(tel, [viaggio('viaggio-00000400', 0, { container: c })])).stato, 200, 'container liberato dall’eliminazione');
    // Client reale: lo scarto è visibile e la stessa modifica non viene riproposta a ogni sincronizzazione.
    const P1 = b.dispositivo('P1', { spazio: 'lts' }), P2 = b.dispositivo('P2', { utente: 'B', spazio: 'lts' }); await P1.attiva(); await P2.attiva();
    P1.crea({ container: 'MSCU2222220' }); P2.crea({ container: 'MSCU2222220', data: '2027-01-06' });
    await P1.salvaLocale(); await P2.salvaLocale(); await P1.sync(); const s2 = await P2.sync();
    const sc = [...P2.core.m].find(([k]) => k.endsWith(':d:scarti'))?.[1] ?? [];
    assert.ok(sc.some(x => x.motivo === 'container-gia-impegnato'), 'scarto visibile ' + JSON.stringify([s2, sc]));
    const ops = async () => (await b.db.prepare('SELECT COUNT(*) AS n FROM operazioni').first()).n, prima = await ops(); await P2.sync(); await P2.sync();
    assert.equal(await ops(), prima, 'nessun nuovo invio della modifica scartata');
    assert.equal((await b.db.prepare("SELECT COUNT(*) AS n FROM viaggi WHERE eliminato = 0 AND json_extract(body, '$.container') = 'MSCU2222220'").first()).n, 1);
  } finally { await b.chiudi(); }
});

T('Final Safety Fix: ISO 6346, riuso dopo completamento con storico, booking ridotto nella stessa operazione, viaggio e assegnazione atomici senza riproposte orfane', async () => {
  const b = await rig(); try {
    const pc = await b.tok('A'), tel = await b.tok('B'), pz = await b.tok('C'), conta = async (sql, ...x) => (await b.db.prepare(sql).bind(...x).first()).n;
    for (const c of ['MSCU1234567', 'MSCZ1234566', 'MSC1234566', 'mscu1234566']) assert.equal((await b.push(pc, [viaggio('viaggio-iso-' + c, 0, { container: c })])).stato, 400, c);
    assert.match((await b.push(pz, [evento('arrivo', { container: 'MSCU1234567' })])).json.errore, /container/);
    assert.equal((await b.push(pz, [evento('arrivo', { container: 'CSQU3054383' })])).stato, 200);
    // Riuso: completato ⇒ container libero, storico intatto; riaprire il completato con il container già riusato ⇒ 409.
    const c = cont(), A = 'viaggio-00000700'; assert.equal((await b.push(pc, [viaggio(A, 0, { container: c })])).stato, 200);
    assert.equal((await b.push(tel, [viaggio('viaggio-00000701', 0, { container: c })])).stato, 409);
    assert.equal((await b.push(pc, [viaggio(A, 1, { container: c, esec: 'completato' })])).stato, 200);
    assert.equal((await b.push(tel, [viaggio('viaggio-00000701', 0, { container: c })])).stato, 200, 'riuso dopo completamento');
    assert.equal(await conta("SELECT COUNT(*) AS n FROM viaggi WHERE eliminato = 0 AND json_extract(body, '$.container') = ?", c), 2, 'storico conservato');
    const r = await b.push(pc, [viaggio(A, 2, { container: c, esec: '' })]); assert.equal(r.stato, 409); assert.deepEqual(r.json.conflitti.map(x => x.impegno), ['container']);
    // Booking: quantità ridotta nella stessa operazione del nuovo viaggio ⇒ vale la nuova quantità; nulla scritto (né booking né viaggio).
    assert.equal((await b.push(pc, [booking('BKR', 2), viaggio('viaggio-00000800', 0, { bk68: 'BKR' })])).stato, 200);
    const rid = await b.push(tel, [viaggio('viaggio-00000801', 0, { bk68: 'BKR' }), booking('BKR', 1, 2)]); assert.equal(rid.stato, 409); assert.deepEqual(rid.json.conflitti.map(x => [x.k, x.impegno]), [['viaggio-00000801', 'booking']]);
    assert.equal(await conta("SELECT COUNT(*) AS n FROM osservazioni WHERE json_extract(body, '$.dati.id') = 'BKR'"), 1, 'riduzione annullata con l’operazione'); assert.equal(await conta("SELECT COUNT(*) AS n FROM viaggi WHERE uid LIKE '%viaggio-00000801'"), 0);
    assert.equal((await b.push(tel, [booking('BKR', 3, 3), viaggio('viaggio-00000801', 0, { bk68: 'BKR' }), viaggio('viaggio-00000802', 0, { bk68: 'BKR' })])).stato, 200, 'aumento nella stessa operazione');
    assert.equal((await b.push(pc, [viaggio('viaggio-00000700', 3, { container: c, esec: 'completato', bk68: 'BKR' })])).stato, 409, 'i completati consumano il booking');
    // Client reale: viaggio + assegnazione respinti insieme; nessuna assegnazione orfana, nessuna riproposta; correzione ⇒ entrambi accettati.
    const P1 = b.dispositivo('P1', { spazio: 'lts' }), P2 = b.dispositivo('P2', { utente: 'B', spazio: 'lts' }); await P1.attiva(); await P2.attiva(); const X = cont();
    const t1 = P1.crea({ container: X }); P1.S.assign[t1.id] = 'D1'; const t2 = P2.crea({ container: X, data: '2027-01-06' }); P2.S.assign[t2.id] = 'D2';
    await P1.salvaLocale(); await P2.salvaLocale(); await P1.sync(); await P2.sync();
    const ass = uid => conta("SELECT COUNT(*) AS n FROM assegnazioni WHERE viaggio_uid LIKE ?", '%' + uid), ops = () => conta('SELECT COUNT(*) AS n FROM operazioni');
    assert.deepEqual([await ass(t1.uid), await ass(t2.uid)], [1, 0], 'nessuna assegnazione orfana');
    const sc = [...P2.core.m].find(([k]) => k.endsWith(':d:scarti'))[1]; assert.deepEqual(sc.filter(x => x.k === t2.uid).map(x => x.t + ':' + x.motivo).sort(), ['assegnazioni:container-gia-impegnato', 'viaggi:container-gia-impegnato']);
    const o0 = await ops(); await P2.sync(); await P2.sync(); assert.equal(await ops(), o0, 'nessuna riproposta');
    P2.modifica(t2, { container: cont() }); await P2.salvaLocale(); await P2.sync(); assert.deepEqual([await ass(t2.uid), await conta("SELECT COUNT(*) AS n FROM viaggi WHERE uid LIKE ?", '%' + t2.uid)], [1, 1], 'correzione: viaggio e assegnazione insieme');
  } finally { await b.chiudi(); }
});

T('chiusura integrità booking: invariante sullo stato finale (anche solo quantità), quantità e revisioni non valide, duplicate o superate, annullamenti, concorrenza; client senza riproposte', async () => {
  const b = await rig(); try {
    const pc = await b.tok('A'), tel = await b.tok('B'), conta = async (sql, ...x) => (await b.db.prepare(sql).bind(...x).first()).n, bkRev = id => conta("SELECT COUNT(*) AS n FROM osservazioni WHERE json_extract(body, '$.tipo') = 'booking' AND json_extract(body, '$.dati.id') = ?", id);
    assert.equal((await b.push(pc, [booking('BF', 3), viaggio('viaggio-00000900', 0, { bk68: 'BF' }), viaggio('viaggio-00000901', 0, { bk68: 'BF' }), viaggio('viaggio-00000902', 0, { bk68: 'BF', esec: 'completato' })])).stato, 200);
    // Solo quantità: sotto i 3 viaggi impegnati (completato incluso) ⇒ 409, nulla scritto; uguale ⇒ 200.
    let r = await b.push(tel, [booking('BF', 2, 2)]); assert.equal(r.stato, 409); assert.deepEqual(r.json.conflitti.map(x => [x.t, x.impegno]), [['osservazioni', 'booking']]); assert.equal(await bkRev('BF'), 1);
    assert.equal((await b.push(tel, [booking('BF', 3, 2)])).stato, 200);
    // Valori non validi ⇒ 400.
    const bk = (dati, rev = 9) => ({ t: 'osservazioni', k: 'bk-x-' + Math.random().toString(36).slice(2), op: 'put', base: 0, body: { tipo: 'booking', origine: 'reale', cid: 'MSC|T1|BF', dati: { id: 'BF', rev, compagnia: 'MSC', ...dati }, ts: 1 } });
    for (const [d, rev, m] of [[{ qta: -1 }, 9, /quantità/], [{ qta: 1.5 }, 9, /quantità/], [{ qta: '3' }, 9, /quantità/], [{ qta: 1e6 }, 9, /quantità/], [{ qta: 3 }, 0, /revisione/], [{ qta: 3 }, 2.5, /revisione/], [{ qta: 3 }, '9', /revisione/], [{ qta: 1, ritiri: [{ uid: 'a', numero: 'X' }, { uid: 'b', numero: 'Y' }] }, 9, /già ritirati/], [{ qta: 3, ritiri: 'x' }, 9, /ritiri/]])
      assert.match((await b.push(pc, [bk(d, rev)])).json.errore ?? '', m, JSON.stringify(d) + rev);
    assert.match((await b.push(pc, [bk({ qta: 4 }, 5), bk({ qta: 5 }, 5)])).json.errore, /ripetuta/);
    // Revisione duplicata o superata ⇒ 409; concorrenza sulla stessa revisione ⇒ una sola vince.
    r = await b.push(pc, [booking('BF', 4, 2)]); assert.equal(r.stato, 409); assert.deepEqual(r.json.conflitti.map(x => x.impegno), ['revisione-booking']);
    assert.equal((await b.push(pc, [booking('BF', 4, 1)])).stato, 409, 'revisione obsoleta');
    assert.equal((await b.push(pc, [{ ...booking('BF', 3, 1), body: { ...booking('BF', 3, 1).body, ts: 99 } }])).stato, 409, 'stessa chiave, contenuto diverso: mai ignorata in silenzio');
    const cc = await Promise.all([b.push(pc, [{ ...booking('BF', 5, 3), k: 'bk-pc-3' }]), b.push(tel, [{ ...booking('BF', 6, 3), k: 'bk-tel-3' }])]); assert.deepEqual(cc.map(x => x.stato).sort(), [200, 409]); assert.equal(await bkRev('BF'), 3);
    // Annullamento della revisione 3 (4 o 5 posti) ⇒ torna la revisione 2 (3 posti): consentito con 3 viaggi, ma non con 4; nella stessa operazione dell'eliminazione sì.
    const rev3 = (await b.db.prepare("SELECT substr(id, instr(id, '|') + 1) AS k, body FROM osservazioni WHERE json_extract(body, '$.dati.rev') = 3 AND json_extract(body, '$.dati.id') = 'BF'").first()), ann = k => ({ t: 'osservazioni', k: 'corr-' + k + '-' + Math.random().toString(36).slice(2), op: 'put', base: 0, body: { tipo: 'correzione', origine: 'reale', ts: 2, rif: rev3.k, da: JSON.parse(rev3.body), a: { annullata: true } } });
    assert.equal((await b.push(pc, [viaggio('viaggio-00000903', 0, { bk68: 'BF' })])).stato, 200, '4 su 4 o 5');
    r = await b.push(tel, [ann(1)]); assert.equal(r.stato, 409, 'annullamento che renderebbe il booking insufficiente'); assert.deepEqual(r.json.conflitti.map(x => x.impegno), ['booking']);
    const v3 = (await b.pull(tel)).json.righe.find(x => x.k === 'viaggio-00000903');
    assert.equal((await b.push(tel, [ann(2), { t: 'viaggi', k: v3.k, op: 'del', base: v3.rev, body: v3.body }])).stato, 200, 'annullamento + liberazione nella stessa operazione');
    assert.equal((await b.push(pc, [viaggio('viaggio-00000904', 0, { bk68: 'BF' })])).stato, 409, 'dopo l’annullamento vale la quantità 3');
    assert.equal((await b.push(pc, [{ ...booking('BF', 4, 3), k: 'bk-BF-3-nuova' }])).stato, 200, 'la revisione annullata non blocca la nuova revisione 3');
    assert.equal((await b.push(pc, [viaggio('viaggio-00000904', 0, { bk68: 'BF' })])).stato, 200);
    // Correzione di un viaggio che resta sul booking pieno: consentita (lo stato finale non cambia).
    const v0 = (await b.pull(pc)).json.righe.find(x => x.k === 'viaggio-00000900'); assert.equal((await b.push(pc, [{ ...viaggio('viaggio-00000900', v0.rev, { bk68: 'BF' }), body: { ...v0.body, ora: '07:00' } }])).stato, 200);
    // Client reale: la riduzione rifiutata è visibile, mai riproposta; le altre osservazioni della stessa operazione arrivano.
    const P2 = b.dispositivo('P2', { utente: 'B', spazio: 'lts' }); await P2.attiva(); await P2.sync();
    await P2.obs({ id: 'oss-rid-1', tipo: 'booking', origine: 'reale', cid: 'MSC|T1|BF', dati: { id: 'BF', qta: 1, rev: 5, compagnia: 'MSC' }, ts: 3 }); await P2.obs({ id: 'oss-arr-1', tipo: 'arrivo', origine: 'reale', container: 'CSQU3054383', ts: '2027-01-05T08:00:00Z' });
    await P2.sync(); assert.equal(await conta("SELECT COUNT(*) AS n FROM osservazioni WHERE id LIKE '%oss-arr-1'"), 1); assert.equal(await conta("SELECT COUNT(*) AS n FROM osservazioni WHERE id LIKE '%oss-rid-1'"), 0);
    const sm = [...P2.core.m].find(([k]) => k.endsWith(':m:scarti'))?.[1] ?? []; assert.deepEqual(sm.filter(x => /^oss-/.test(x.k)).map(x => [x.k, x.motivo]), [['oss-rid-1', 'osservazione-rifiutata-booking']]);
    const o0 = await conta('SELECT COUNT(*) AS n FROM operazioni'); await P2.sync(); await P2.sync(); assert.equal(await conta('SELECT COUNT(*) AS n FROM operazioni'), o0, 'nessuna riproposta');
  } finally { await b.chiudi(); }
});

T('chiusura integrità 2: container sullo stato finale indipendente dall’ordine; annullamento dal booking archiviato (mai dal campo inviato), inesistente rifiutato; scarti oltre 200 conservati nelle code generali', async () => {
  const b = await rig(); try {
    const pc = await b.tok('A'), tel = await b.tok('B'), conta = async (sql, ...x) => (await b.db.prepare(sql).bind(...x).first()).n, riga = async (t, k) => (await b.pull(t)).json.righe.find(x => x.k === k);
    const vivi = c => conta("SELECT COUNT(*) AS n FROM viaggi WHERE eliminato = 0 AND COALESCE(json_extract(body, '$.esec'), '') <> 'completato' AND json_extract(body, '$.container') = ?", c);
    // Nuovo viaggio PRIMA del completamento del precedente, nella stessa operazione: atomico e accettato.
    const c = cont(); assert.equal((await b.push(pc, [viaggio('viaggio-00001000', 0, { container: c })])).stato, 200); const A = await riga(pc, 'viaggio-00001000');
    assert.equal((await b.push(tel, [viaggio('viaggio-00001001', 0, { container: c }), { t: 'viaggi', k: A.k, op: 'put', base: A.rev, body: { ...A.body, esec: 'completato' } }])).stato, 200); assert.equal(await vivi(c), 1);
    const B = await riga(pc, 'viaggio-00001001'); let r = await b.push(pc, [viaggio('viaggio-00001002', 0, { container: c }), { t: 'viaggi', k: B.k, op: 'put', base: B.rev, body: { ...B.body, ora: '06:00' } }]);
    assert.equal(r.stato, 409); assert.deepEqual(r.json.conflitti.map(x => [x.k, x.impegno]), [['viaggio-00001002', 'container']]); assert.equal(await conta("SELECT COUNT(*) AS n FROM viaggi WHERE uid LIKE '%viaggio-00001002'"), 0);
    const [x, y] = [cont(), cont()]; assert.equal((await b.push(pc, [viaggio('viaggio-00001003', 0, { container: x }), viaggio('viaggio-00001004', 0, { container: y })])).stato, 200);
    const [D, E] = [await riga(pc, 'viaggio-00001003'), await riga(pc, 'viaggio-00001004')];
    assert.equal((await b.push(tel, [{ t: 'viaggi', k: D.k, op: 'put', base: D.rev, body: { ...D.body, container: y } }, { t: 'viaggi', k: E.k, op: 'put', base: E.rev, body: { ...E.body, container: x } }])).stato, 200, 'scambio nella stessa operazione');
    assert.deepEqual([await vivi(x), await vivi(y)], [1, 1]);
    // Annullamento: il booking è quello della revisione archiviata. `da` falsificato verso un altro booking non aggira la quantità.
    assert.equal((await b.push(pc, [booking('BA', 1), booking('BA', 2, 2), booking('BB', 9), viaggio('viaggio-00001100', 0, { bk68: 'BA' }), viaggio('viaggio-00001101', 0, { bk68: 'BA' })])).stato, 200);
    const ann = (rif, da) => ({ t: 'osservazioni', k: 'corr-' + Math.random().toString(36).slice(2), op: 'put', base: 0, body: { tipo: 'correzione', origine: 'reale', ts: 5, rif, da, a: { annullata: true } } });
    r = await b.push(tel, [ann('bk-BA-2', { tipo: 'booking', dati: { id: 'BB', rev: 1, qta: 9 } })]); assert.equal(r.stato, 409, 'controllato BA, non BB'); assert.deepEqual(r.json.conflitti.map(x => x.impegno), ['booking']);
    r = await b.push(tel, [ann('bk-BA-2', { tipo: 'arrivo' })]); assert.equal(r.stato, 409, 'anche con `da` di altro tipo');
    for (const rif of ['bk-BA-99', 'non-esiste', '']) assert.match((await b.push(tel, [ann(rif, { tipo: 'booking', dati: { id: 'BA' } })])).json.errore ?? '', /inesistente|riferimento/, rif);
    assert.equal(await conta("SELECT COUNT(*) AS n FROM osservazioni WHERE json_extract(body, '$.tipo') = 'correzione'"), 0, 'nessun annullamento scritto');
    const ev = evento('arrivo', { container: 'CSQU3054383' }); assert.equal((await b.push(pc, [ev])).stato, 200); assert.equal((await b.push(pc, [ann(ev.k, null)])).stato, 200, 'annullamento di un evento esistente');
    assert.equal((await b.push(pc, [booking('BA', 3, 3), ann('bk-BA-3', null)])).stato, 200, 'annullamento di una revisione inviata nella stessa operazione: vale la 2');
    // Code generali: oltre 200 rifiuti conservati, ciascuno visibile e bloccato; il valido passa con la sua assegnazione; nessun rinvio; correzione ⇒ riparte.
    const P2 = b.dispositivo('P2', { utente: 'A', spazio: 'lts' }); await P2.attiva(); const cattivi = []; // responsabile: scrive anche l'anagrafica autisti richiesta dalle assegnazioni
    for (let i = 0; i < 201; i++) { const t = P2.crea({ container: 'MSCU' + String(2000000 + i) }); if (iso6346Check(t.container.slice(0, 10)) === +t.container[10]) t.container = t.container.slice(0, 10) + ((+t.container[10] + 1) % 10); P2.S.assign[t.id] = 'D1'; cattivi.push(t); }
    const buono = P2.crea({ container: cont() }); P2.S.assign[buono.id] = 'D2';
    for (let i = 0; i < 201; i++) await P2.obs({ id: 'oss-sim-' + i, tipo: 'arrivo', origine: 'simulazione', container: 'CSQU3054383', ts: '2027-01-05T08:00:00Z' });
    await P2.obs({ id: 'oss-ok-1', tipo: 'arrivo', origine: 'reale', container: 'CSQU3054383', ts: '2027-01-05T09:00:00Z' });
    await P2.salvaLocale(); await P2.sync();
    const sc = ch => [...P2.core.m].find(([k]) => k.endsWith(':' + ch + ':scarti'))?.[1] ?? [], mie = new Set(cattivi.map(t => t.uid));
    assert.deepEqual([sc('d').filter(x => x.t === 'viaggi' && mie.has(x.k)).length, sc('d').filter(x => x.t === 'assegnazioni' && mie.has(x.k)).length], [201, 201], 'oltre 200 scarti dati conservati');
    assert.equal(sc('m').filter(x => /^oss-sim-/.test(x.k)).length, 201, 'oltre 200 scarti osservazioni conservati');
    assert.deepEqual([await conta('SELECT COUNT(*) AS n FROM viaggi WHERE uid LIKE ?', '%' + buono.uid), await conta('SELECT COUNT(*) AS n FROM assegnazioni WHERE viaggio_uid LIKE ?', '%' + buono.uid), await conta("SELECT COUNT(*) AS n FROM osservazioni WHERE id LIKE '%oss-ok-1'")], [1, 1, 1]);
    const n0 = [sc('d').length, sc('m').length, await conta('SELECT COUNT(*) AS n FROM operazioni')]; await P2.sync(); await P2.sync();
    assert.deepEqual([sc('d').length, sc('m').length, await conta('SELECT COUNT(*) AS n FROM operazioni')], n0, 'nessun rinvio, nessuna crescita');
    P2.modifica(cattivi[0], { container: cont() }); await P2.salvaLocale(); await P2.sync();
    assert.deepEqual([await conta('SELECT COUNT(*) AS n FROM viaggi WHERE uid LIKE ?', '%' + cattivi[0].uid), await conta('SELECT COUNT(*) AS n FROM assegnazioni WHERE viaggio_uid LIKE ?', '%' + cattivi[0].uid)], [1, 1], 'corretto: viaggio e assegnazione insieme');
  } finally { await b.chiudi(); }
});

T('regressione: annullamento dell’unica revisione con viaggi (anche solo completati) bloccato; inesistente/annullato ≠ quantità non specificata; collisione di chiave con un booking archiviato', async () => {
  const b = await rig(); try {
    const pc = await b.tok('A'), tel = await b.tok('B'), conta = async (sql, ...x) => (await b.db.prepare(sql).bind(...x).first()).n, ann = (rif, k = 'corr-' + Math.random().toString(36).slice(2)) => ({ t: 'osservazioni', k, op: 'put', base: 0, body: { tipo: 'correzione', origine: 'reale', ts: 5, rif, a: { annullata: true } } });
    const correzioni = () => conta("SELECT COUNT(*) AS n FROM osservazioni WHERE json_extract(body, '$.tipo') = 'correzione'"), impronta = async () => JSON.stringify((await b.db.prepare('SELECT * FROM viaggi ORDER BY uid').all()).results) + JSON.stringify((await b.db.prepare('SELECT * FROM osservazioni ORDER BY id').all()).results);
    // Client reale (spazio vuoto): booking nuovo (osservazione) + viaggio riservato nello stesso salvataggio ⇒ entrambi accettati, nessuno scarto (prima le osservazioni in attesa).
    const P1 = b.dispositivo('P1', { spazio: 'lts' }); await P1.attiva(); await P1.obs({ id: 'bk-cli-1', tipo: 'booking', origine: 'reale', cid: 'MSC|T1|BCL', dati: { id: 'BCL', qta: 1, rev: 1, compagnia: 'MSC' }, ts: 1 });
    const t = P1.crea({ bk68: 'BCL', container: cont() }); P1.S.assign[t.id] = 'D1'; await P1.salvaLocale(); await P1.sync();
    assert.deepEqual([await conta('SELECT COUNT(*) AS n FROM viaggi WHERE uid LIKE ?', '%' + t.uid), await conta('SELECT COUNT(*) AS n FROM assegnazioni WHERE viaggio_uid LIKE ?', '%' + t.uid)], [1, 1]);
    assert.deepEqual([...P1.core.m].filter(([k]) => /:(d|m):scarti$/.test(k)).flatMap(([, v]) => v).filter(x => x.k === t.uid || x.k === 'bk-cli-1'), []);
    // 1. Unica revisione con un viaggio attivo e uno completato: annullamento rifiutato, nulla cambia (storico completato conservato).
    assert.equal((await b.push(pc, [booking('BU', 2), viaggio('viaggio-00001200', 0, { bk68: 'BU' }), viaggio('viaggio-00001201', 0, { bk68: 'BU', esec: 'completato' })])).stato, 200);
    let h = await impronta(), r = await b.push(tel, [ann('bk-BU-1')]); assert.equal(r.stato, 409); assert.deepEqual(r.json.conflitti.map(x => [x.t, x.impegno]), [['osservazioni', 'booking']]); assert.equal(await impronta(), h);
    const v = (await b.pull(pc)).json.righe.find(x => x.k === 'viaggio-00001200'); r = await b.push(tel, [ann('bk-BU-1'), { t: 'viaggi', k: v.k, op: 'del', base: v.rev, body: v.body }]); assert.equal(r.stato, 409, 'resta il completato: lo storico consuma il booking'); assert.equal(await impronta(), h);
    // Inesistente o annullato = 0; quantità non specificata = senza limite.
    r = await b.push(pc, [viaggio('viaggio-00001202', 0, { bk68: 'BX-INESISTENTE' })]); assert.equal(r.stato, 409); assert.deepEqual(r.json.conflitti.map(x => x.impegno), ['booking']);
    assert.equal((await b.push(pc, [booking('BN', null), ...[0, 1, 2].map(i => viaggio('viaggio-0000121' + i, 0, { bk68: 'BN' }))])).stato, 200, 'quantità non specificata');
    assert.equal((await b.push(pc, [booking('BZ', 4)])).stato, 200); assert.equal((await b.push(tel, [ann('bk-BZ-1')])).stato, 200, 'annullamento senza viaggi');
    r = await b.push(pc, [viaggio('viaggio-00001220', 0, { bk68: 'BZ' })]); assert.equal(r.stato, 409, 'booking annullato = 0'); assert.deepEqual(r.json.conflitti.map(x => x.impegno), ['booking']);
    // 2. Collisione di chiave con il booking archiviato: il contenuto nuovo non sostituisce quello archiviato nei controlli né viene ignorato in silenzio.
    assert.equal((await b.push(pc, [booking('BC', 1), viaggio('viaggio-00001300', 0, { bk68: 'BC' })])).stato, 200); h = await impronta();
    const finto = { t: 'osservazioni', k: 'bk-BC-1', op: 'put', base: 0, body: { tipo: 'arrivo', origine: 'reale', container: 'CSQU3054383', ts: '2027-01-05T08:00:00Z' } };
    for (const ops of [[ann('bk-BC-1'), finto], [finto, ann('bk-BC-1')], [ann('bk-BC-1'), { ...booking('BC', 99), k: 'bk-BC-1' }], [finto], [{ ...booking('BC', 99, 2), k: 'bk-BC-1' }]]) {
      r = await b.push(tel, ops); assert.equal(r.stato, 409, JSON.stringify(ops.map(o => o.body.tipo))); assert.ok(r.json.conflitti.some(x => x.k === 'bk-BC-1'), JSON.stringify(r.json.conflitti)); assert.equal(await impronta(), h);
    }
    assert.equal(await correzioni(), 1, 'solo l’annullamento legittimo di BZ');
  } finally { await b.chiudi(); }
});

T('postazione: 201 rifiuti conservati senza perdite anche dopo ricarica e uscita; esito per evento; riproposta esplicita senza doppioni; revoca = in coda', async () => {
  const { creaCondiviso } = await import('../condiviso69.mjs'), { memCore } = await import('../core60.mjs');
  const b = await rig(); try {
    const adm = await b.tok('A'), seg = (await b.api(adm, 'POST', '/v1/spazio/postazione', { nome: 'Nord' })).json.segreto, core = memCore(); await core.put([['x:postazione69', seg]]);
    let rifiuta = true; const f = (u, i) => (rifiuta && u.endsWith('/v1/push') ? Promise.resolve(new Response(JSON.stringify({ errore: 'piazzale: valore non valido' }), { status: 400, headers: { 'content-type': 'application/json' } })) : b.f(u, i));
    const app = () => creaCondiviso({ core: () => core, cliente: () => null, url: 'http://d1.local', f }); let C = app();
    const cont = i => { const x = 'CSQU' + String(100000 + i); return x + iso6346Check(x); };
    for (let i = 0; i < 201; i++) assert.match(await C.registra({ tipo: 'arrivo', container: cont(i) }), /^Evento NON registrato, rifiutato: piazzale: valore non valido/);
    assert.equal((await C.pendenti()).filter(p => p.rifiutato).length, 201, 'nessun rifiuto perso oltre 200');
    C = app(); assert.equal((await C.pendenti()).length, 201, 'dopo ricarica'); const I = await C.identita();
    await core.del('x:postazione69'); C = app(); assert.equal((await C.pendenti()).length, 0); assert.equal(((await core.get(I.kS)) ?? []).length, 201, 'dopo uscita: conservati per la stessa postazione');
    await core.put([['x:postazione69', seg]]); C = app(); rifiuta = false; const R = (await C.pendenti()).map(p => p.opid);
    await C.rifiuto(R[0], false); assert.equal((await C.pendenti()).length, 200, 'eliminazione solo esplicita');
    for (const o of R.slice(1)) await C.rifiuto(o, true); assert.equal((await C.pendenti()).length, 0);
    assert.equal((await b.db.prepare("SELECT COUNT(*) AS n FROM osservazioni WHERE json_extract(body, '$.container') LIKE 'CSQU1%'").first()).n, 200);
    for (const o of R.slice(1, 4)) await C.rifiuto(o, true); assert.equal((await b.db.prepare("SELECT COUNT(*) AS n FROM osservazioni WHERE json_extract(body, '$.container') LIKE 'CSQU1%'").first()).n, 200, 'nessun doppione');
    // Revoca: 401/403 ⇒ resta in coda (mai «registrato», mai tra i rifiutati).
    const id = (await b.api(adm, 'GET', '/v1/spazio')).json.membri.find(m => m.postazione).id; assert.equal((await b.api(adm, 'POST', '/v1/spazio/ruolo', { utente: id, ruolo: null })).stato, 200);
    assert.match(await C.registra({ tipo: 'arrivo', container: cont(999) }), /in coda: postazione revocata/); assert.deepEqual((await C.pendenti()).map(p => p.esito), ['in coda: postazione revocata o non abilitata']);
  } finally { await b.chiudi(); }
});

T('responsabile: gestisce membri e postazioni; piazzale senza account LTS; revoca immediata; nessun accesso di gestione agli altri ruoli', async () => {
  const b = await rig(); try {
    const adm = await b.tok('A'), prg = await b.tok('B');
    for (const p of ['/v1/spazio']) { assert.equal((await b.api(prg, 'GET', p)).stato, 403); assert.equal((await b.api((await b.entra('A', { profilo: 'base' })).json.sessione, 'GET', p)).stato, 403); }
    const post = await b.api(adm, 'POST', '/v1/spazio/postazione', { nome: 'Piazzale Nord' }); assert.equal(post.stato, 200); assert.match(post.json.segreto, /^[a-f0-9]{64}$/);
    assert.equal((await b.db.prepare('SELECT COUNT(*) AS n FROM dispositivi WHERE segreto = ?').bind(post.json.segreto).first()).n, 0, 'segreto conservato solo come hash');
    const login = await b.api(null, 'POST', '/v1/auth/postazione', { segreto: post.json.segreto }); assert.deepEqual([login.stato, login.json.ruolo], [200, 'piazzale']);
    const pz = login.json.sessione; assert.equal((await b.push(pz, [evento('arrivo')])).stato, 200); assert.equal((await b.push(pz, [viaggio('viaggio-00000001', 0)])).stato, 400);
    for (const [m, p] of [['POST', '/v1/backup'], ['GET', '/v1/riepilogo'], ['POST', '/v1/manutenzione'], ['GET', '/v1/spazio'], ['POST', '/v1/spazio/postazione']]) assert.equal((await b.api(pz, m, p, m === 'POST' ? {} : undefined)).stato, 403, p);
    const membri = (await b.api(adm, 'GET', '/v1/spazio')).json.membri; assert.deepEqual(membri.map(m => [m.ruolo, !!m.postazione]).sort(), [['admin', false], ['piazzale', false], ['piazzale', true], ['programmatore', false]]);
    assert.equal((await b.api(adm, 'POST', '/v1/spazio/ruolo', { utente: UTENTE.A, ruolo: null })).stato, 400, 'nessuna auto-revoca');
    assert.equal((await b.api(adm, 'POST', '/v1/spazio/ruolo', { utente: post.json.id, ruolo: 'admin' })).stato, 400, 'postazione solo piazzale');
    assert.equal((await b.api(adm, 'POST', '/v1/spazio/ruolo', { utente: UTENTE.B, ruolo: 'piazzale' })).stato, 200); assert.equal((await b.pull(prg)).stato, 401, 'cambio ruolo: sessione chiusa');
    assert.equal((await b.api(adm, 'POST', '/v1/spazio/ruolo', { utente: post.json.id, ruolo: null })).stato, 200);
    assert.equal((await b.pull(pz)).stato, 401); assert.equal((await b.api(null, 'POST', '/v1/auth/postazione', { segreto: post.json.segreto })).stato, 401, 'postazione revocata');
    assert.equal((await b.api(null, 'POST', '/v1/auth/postazione', { segreto: 'f'.repeat(64) })).stato, 401);
    const ev = (await b.db.prepare("SELECT evento FROM audit WHERE evento IN ('postazione-creata', 'accesso-postazione', 'ruolo-assegnato', 'ruolo-revocato', 'ruolo-negato') ORDER BY id").all()).results.map(r => r.evento);
    assert.ok(['postazione-creata', 'accesso-postazione', 'ruolo-assegnato', 'ruolo-revocato', 'ruolo-negato'].every(e => ev.includes(e)));
  } finally { await b.chiudi(); }
});

T('migrazione D1 schema 3 → 4 additiva con dati preesistenti, poi rollback 4 → 3: dati e revisioni intatti', async () => {
  const b = await banco({ schema: SCHEMA3 }); try {
    const { db } = b, P = UTENTE.A + '|base|', impronta = async () => JSON.stringify(await Promise.all(['viaggi', 'assegnazioni', 'autisti', 'osservazioni', 'config', 'backup', 'utenti', 'operazioni'].map(async t => (await db.prepare(`SELECT * FROM ${t} ORDER BY 1`).all()).results)));
    await db.prepare("INSERT INTO autisti (id, rev, eliminato, body) VALUES (?, 3, 0, '{\"id\":\"D1\",\"nome\":\"Autista\"}')").bind(P + 'D1').run();
    for (let i = 0; i < 50; i++) await db.prepare('INSERT INTO viaggi (uid, id, sospeso, rev, eliminato, body) VALUES (?, ?, 0, ?, 0, ?)').bind(P + 'u' + String(i).padStart(8, '0'), P + 'V' + i, 1 + (i % 4), JSON.stringify({ id: 'V' + i, container: 'MSCU0000007', cliente: 'C' })).run();
    await db.prepare("INSERT INTO assegnazioni (viaggio_uid, autista_id, rev, eliminato, body) VALUES (?, ?, 2, 0, '{\"autista\":\"D1\"}')").bind(P + 'u00000001', P + 'D1').run();
    await db.prepare("INSERT INTO sessioni (hash, utente_id, profilo, creata, scade, ultimo_uso, lts_verificato) VALUES (?, ?, 'base', 1, 9e15, 1, 1)").bind('a'.repeat(64), UTENTE.A).run();
    assert.equal((await db.prepare("SELECT v FROM meta WHERE k = 'schema'").first()).v, '3'); const prima = await impronta();
    for (const s of MIGRA4) await db.prepare(s).run();
    assert.equal((await db.prepare("SELECT v FROM meta WHERE k = 'schema'").first()).v, '4'); assert.equal(await impronta(), prima, 'upgrade additivo: nessuna riga cambiata');
    const tok = (await (await b.f('http://d1.local/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lts_token: 'lts-token-A-0123456789', profilo: 'base' }) })).json()).sessione;
    const pull = await (await b.f('http://d1.local/v1/pull?since=0&limit=500', { headers: { authorization: 'Bearer ' + tok } })).json();
    assert.equal(pull.righe.filter(x => x.t === 'viaggi').length, 50, 'dati V6.8 leggibili dal Worker V6.9');
    await db.prepare("INSERT INTO ruoli (spazio, utente_id, ruolo) VALUES ('lts', ?, 'admin')").bind(UTENTE.A).run();
    const st = (await (await b.f('http://d1.local/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lts_token: 'lts-token-A-0123456789', spazio: 'lts' }) })).json()).sessione;
    const w = await b.f('http://d1.local/v1/push', { method: 'POST', headers: { authorization: 'Bearer ' + st, 'content-type': 'application/json' }, body: JSON.stringify({ client: 'pc', opid: 'op-condiviso-1', changes: [viaggio('viaggio-00000001', 0)] }) });
    assert.equal(w.status, 200); const conCondiviso = await impronta();
    for (const s of ROLLBACK4) await db.prepare(s).run();
    assert.equal((await db.prepare("SELECT v FROM meta WHERE k = 'schema'").first()).v, '3'); assert.equal(await impronta(), conCondiviso, 'rollback: dati e revisioni conservati (anche dello spazio condiviso)');
    const tabelle = (await db.prepare("SELECT name FROM sqlite_master WHERE name IN ('ruoli', 'dispositivi', 'vincoli', 'viaggi_container_s')").all()).results; assert.deepEqual(tabelle, []);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM pragma_table_info('sessioni') WHERE name = 'ruolo'").first()).n, 0);
    assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM sessioni').first()).n, 2, 'sessioni personali conservate, condivise chiuse');
    for (const s of MIGRA4) await db.prepare(s).run(); assert.equal((await db.prepare("SELECT v FROM meta WHERE k = 'schema'").first()).v, '4', 'riapplicabile dopo rollback');
    assert.doesNotMatch(readFileSync(new URL('../d1/migrazioni/0004_v69_spazio_condiviso.sql', import.meta.url), 'utf8'), /\b(DROP|DELETE)\b/, 'upgrade solo additivo');
  } finally { await b.chiudi(); }
});

test('worker D1: nessuna via di scrittura verso Registro/Supabase (solo verifica sessione LTS in lettura)', () => {
  const src = readFileSync(new URL('../d1/worker.mjs', import.meta.url), 'utf8');
  assert.deepEqual([...src.matchAll(/\bfetch\((?!req, env0\))([^,]+),/g)].map(m => m[1]), ['env.LTS_AUTH_URL'], 'unica chiamata esterna: verifica sessione');
  assert.doesNotMatch(src, /lts_account|lts_company|lts_shared|\/rest\/v1|service_role|SUPABASE/i);
});

T('V6.9.1: capienza condivisa include il riuso confermato e i ritiri storici, senza doppio conteggio', async () => {
  const b = await rig(); try {
    const pc = await b.tok('A'), tel = await b.tok('B'), id = 'R1', u = 'viaggio-rias-01';
    const rev = (n, riusi = {}, ritiri = []) => { const r = booking(id, 1, n); Object.assign(r.body.dati, { riusi, ritiri }); return r; };
    assert.equal((await b.push(pc, [rev(1), viaggio(u, 0, { bk68: id, mag64: { tipo: 'riutilizzo' } })])).stato, 200);
    const race = await Promise.all([b.push(pc, [rev(2, { [u]: true })]), b.push(tel, [viaggio('viaggio-rias-02', 0, { bk68: id })])]);
    assert.deepEqual(race.map(r => r.stato).sort(), [200, 409]);
    if (race[0].stato === 200) { assert.equal((await b.push(tel, [viaggio('viaggio-rias-03', 0, { bk68: id })])).stato, 409); }
    else { assert.equal((await b.push(pc, [rev(3, { [u]: true })])).stato, 409); }
    const hist = booking('HIST', 1); hist.body.dati.ritiri = [{ uid: 'storico-rimosso', numero: cont() }];
    assert.equal((await b.push(pc, [hist])).stato, 200);
    assert.equal((await b.push(tel, [viaggio('viaggio-stor-01', 0, { bk68: 'HIST' })])).stato, 409);
    const x = viaggio('storico-rimosso', 0, { bk68: 'HIST' }); assert.equal((await b.push(pc, [x])).stato, 200, 'ritiro con viaggio omonimo conta una sola volta');
  } finally { await b.chiudi(); }
});

T('V6.9.1: cambi ruolo e ritorno al ruolo originale non riattivano i token precedenti', async () => {
  const b = await rig(); try {
    const admin = await b.tok('A'), old = await b.tok('B');
    const role = r => b.api(admin, 'POST', '/v1/spazio/ruolo', { utente: UTENTE.B, ruolo: r });
    assert.equal((await b.pull(old)).stato, 200);
    assert.equal((await role('piazzale')).stato, 200); assert.equal((await b.pull(old)).stato, 401);
    const intermediate = await b.tok('B'); assert.equal((await b.pull(intermediate)).stato, 200);
    assert.equal((await role('programmatore')).stato, 200);
    assert.equal((await b.pull(old)).stato, 401); assert.equal((await b.pull(intermediate)).stato, 401);
    const fresh = await b.tok('B'); assert.equal((await b.pull(fresh)).stato, 200);
    assert.equal((await role('programmatore')).stato, 200); assert.equal((await b.pull(fresh)).stato, 200, 'nessun cambio effettivo');
    for (const via of ['piazzale', null]) { // accesso che aveva già letto il ruolo: la sua sessione è scritta dopo il cambio
      const tardi = await b.tok('B'); assert.equal((await role(via)).stato, 200); await b.db.prepare("UPDATE sessioni SET revocata = 0 WHERE utente_id = ? AND ruolo = 'programmatore'").bind(UTENTE.B).run();
      assert.equal((await b.pull(tardi)).stato, 401); assert.equal((await role('programmatore')).stato, 200); assert.equal((await b.pull(tardi)).stato, 401, 'mai riattivata dopo ' + via);
    }
  } finally { await b.chiudi(); }
});

T('V6.9.1: vista piazzale ultimi 20 di 450 eventi, niente booking, cursore incrementale invariato e fallback', async () => {
  const { creaCondiviso } = await import('../condiviso69.mjs'), { memCore } = await import('../core60.mjs');
  const b = await rig(); try {
    const admin = await b.tok('A'), pz = await b.tok('C');
    const eventi = Array.from({ length: 450 }, (_, i) => ({ ...evento('arrivo', { sede: 'Evento ' + String(i + 1).padStart(3, '0') }), k: 'ev-test-' + String(i + 1).padStart(3, '0') }));
    for (let i = 0; i < eventi.length; i += 100) assert.equal((await b.push(admin, eventi.slice(i, i + 100))).stato, 200);
    assert.equal((await b.push(admin, [booking('RISERVATO', 1)])).stato, 200);
    const r = await b.api(pz, 'GET', '/v1/pull?since=0&limit=20&canale=m&recenti=1');
    assert.equal(r.stato, 200); assert.equal(r.json.recenti, true); { const l0 = b.conta.l; await b.api(pz, 'GET', '/v1/pull?since=0&limit=20&canale=m&recenti=1'); assert.ok(b.conta.l - l0 < 100, 'righe lette indipendenti dalla cronologia: ' + (b.conta.l - l0)); } assert.deepEqual(r.json.righe.map(x => x.body.sede), eventi.slice(-20).map(x => x.body.sede));
    const first = await b.pull(pz, 0, 'm'); assert.equal(first.json.altri, true); assert.equal(first.json.righe[0].body.sede, 'Evento 001');
    const seg = (await b.api(admin, 'POST', '/v1/spazio/postazione', { nome: 'Test' })).json.segreto, core = memCore(); await core.put([['x:postazione69', seg]]);
    for (const old of [false, true]) { const app = creaCondiviso({ core: () => core, cliente: () => null, url: 'http://d1.local', f: (u, i) => b.f(old ? u.replace('&recenti=1', '') : u, i) }); assert.equal((await app.elenca()).stato, 200); const html = app.carta(); assert.match(html, /Evento 450/); assert.match(html, /Evento 431/); assert.doesNotMatch(html, /Evento 430|RISERVATO/); }
  } finally { await b.chiudi(); }
});

T('V6.9.1: ritiri storici rientrano nella capienza quando un viaggio lascia un altro booking, anche in eliminazione', async () => {
  const b = await rig(); try {
    const pc = await b.tok('A'), tel = await b.tok('B'), u = 'viaggio-storico-a', v = 'viaggio-nuovo-a';
    const B = booking('STOR-B', 2), C = booking('STOR-C', 2), A = booking('STOR-A', 1);
    A.body.dati.ritiri = [{ uid: u, numero: cont() }];
    const a = viaggio(u, 0, { bk68: 'STOR-B' }), x = viaggio(v, 0, { bk68: 'STOR-A' });
    assert.equal((await b.push(pc, [B, C, a, A, x])).stato, 200);
    for (const change of [{ ...a, base: 1, body: { ...a.body, bk68: '' } }, { ...a, base: 1, op: 'del' }]) {
      const denied = await b.push(tel, [change]);
      assert.equal(denied.stato, 409, 'la capienza del booking storico A sarebbe superata');
      assert.ok(denied.json.conflitti.some(c => c.k === u && c.impegno === 'booking'), JSON.stringify(denied.json));
      const row = (await b.pull(pc)).json.righe.find(r => r.k === u);
      assert.equal(row.rev, 1); assert.equal(row.body.bk68, 'STOR-B'); assert.equal(row.eliminato, 0);
    }
    assert.equal((await b.push(pc, [{ ...a, base: 1, body: { ...a.body, bk68: 'STOR-C' } }])).stato, 200, 'un altro booking continua a escludere il ritiro storico');
    assert.equal((await b.push(tel, [{ ...a, base: 2, body: { ...a.body, bk68: '' } }, { ...x, base: 1, op: 'del' }])).stato, 200, 'liberazione capienza e uscita nella stessa operazione atomica');
  } finally { await b.chiudi(); }
});

T('V6.9.1: due dispositivi non possono rioccupare contemporaneamente la stessa capienza storica', async () => {
  const b = await rig(); try {
    const pc = await b.tok('A'), tel = await b.tok('B'), u = 'viaggio-rientro-01', v = 'viaggio-rientro-02';
    const A = booking('RACE-A', 2), B = booking('RACE-B', 2);
    A.body.dati.ritiri = [{ uid: u, numero: cont() }, { uid: v, numero: cont() }];
    const x = viaggio(u, 0, { bk68: 'RACE-B' }), y = viaggio(v, 0, { bk68: 'RACE-B' });
    assert.equal((await b.push(pc, [B, x, y, A, viaggio('occupato-race-a', 0, { bk68: 'RACE-A' })])).stato, 200);
    const results = await Promise.all([b.push(pc, [{ ...x, base: 1, body: { ...x.body, bk68: '' } }]), b.push(tel, [{ ...y, base: 1, body: { ...y.body, bk68: '' } }])]);
    assert.deepEqual(results.map(r => r.stato).sort(), [200, 409]);
    const fin = (await b.pull(pc)).json.righe.filter(r => [u, v].includes(r.k));
    assert.equal(fin.filter(r => r.body.bk68 === 'RACE-B').length, 1);
    assert.equal(fin.filter(r => r.body.bk68 === '').length, 1);
  } finally { await b.chiudi(); }
});

T('V6.9.1: un ritiro presente solo in una revisione storica superata non blocca il viaggio', async () => {
  const b = await rig(); try {
    const pc = await b.tok('A'), tel = await b.tok('B'), u = 'viaggio-revisione-storico';
    const A = booking('REV-A', 1), B = booking('REV-B', 2), a = viaggio(u, 0, { bk68: 'REV-B' });
    A.body.dati.ritiri = [{ uid: u, numero: cont() }];
    assert.equal((await b.push(pc, [B, a, A, viaggio('occupato-rev-a', 0, { bk68: 'REV-A' })])).stato, 200);
    const nuova = booking('REV-A', 1, 2); nuova.body.dati.ritiri = [];
    assert.equal((await b.push(pc, [nuova])).stato, 200);
    assert.equal((await b.push(tel, [{ ...a, base: 1, body: { ...a.body, bk68: '' } }])).stato, 200);
  } finally { await b.chiudi(); }
});

T('V6.9.1: D1 blocca export con booking senza accettazione valida, atomico e senza modificare lo storico', async () => {
  const b = await rig(); try {
    const tok = await b.tok('B'), k = 'export-000001', t = viaggio(k, 0, { operazione: 'carico', tipo: 'diretto', booking: 'BX', bk68: 'BX', compagnia: 'MSC', riconsegna: 'NA', esec: 'in_viaggio' });
    assert.equal((await b.push(tok, [booking('BX', 5), t])).stato, 200);
    const done = { ...t, base: 1, body: { ...t.body, esec: 'completato' } }, fp = [t.body.booking, t.body.compagnia, t.body.riconsegna, t.body.container].join('|');
    const good = { stato: 'accettato', fonte: 'Porti LTS', k: fp, ts: Date.now() };
    const aside = viaggio('export-000002', 0);
    for (const a of [undefined, { ...good, fonte: undefined }, { ...good, fonte: ' ' }, { ...good, fonte: 'altro' }, { ...good, k: 'stale' }, { ...good, stato: 'non_accettato' }]) {
      const r = await b.push(tok, [{ ...done, body: { ...done.body, acc68: a } }, aside]);
      assert.equal(r.stato, 409); assert.ok(r.json.conflitti.some(c => c.k === k && c.impegno === 'accettazione'));
      const rows = (await b.pull(tok)).json.righe; assert.equal(rows.find(c => c.k === k).body.esec, 'in_viaggio'); assert.ok(!rows.some(c => c.k === aside.k));
    }
    const ok = { ...done, body: { ...done.body, acc68: good } };
    assert.equal((await b.push(tok,[ok])).stato, 200);
    assert.equal((await b.push(tok,[{ ...ok, base: 2, body: { ...ok.body, nota: 'nota storica' } }])).stato, 200);
    assert.equal((await b.push(tok,[{ ...ok, base: 3, body: { ...ok.body, acc68: undefined } }])).stato, 409);
    const ex = x => viaggio('legacy-' + x, 0, { operazione: 'carico', tipo: 'diretto', esec: 'completato', riconsegna: 'NA', ...(x === 'dep' ? { booking:'BX',bk68:'BX',deposito68:{porto:'NA'},riconsegna:'MAG' } : x==='sgancio' ? { booking:'BX',bk68:'BX',tipo:'sgancio' } : {}) });
    assert.equal((await b.push(tok,[ex('none'),ex('dep'),ex('sgancio')])).stato, 200);
    assert.equal((await b.push(tok,[viaggio('export-000003',0,{ ...done.body,id:'V00003',container:cont() })])).stato, 409,'anche inserimento già completato respinto');
  } finally { await b.chiudi(); }
});

T('V6.9.1: D1 Lavorato Porto richiede ultima osservazione valida, ciclo corrente, fonte ammessa e stessa area', async () => {
  const b = await rig(); try {
    const tok = await b.tok('B'), k = 'porto-000001', numero = cont(), ciclo = 'ciclo-1', src = 'Comunicazione del terminal';
    const t = viaggio(k, 0, { operazione:'carico',tipo:'diretto',booking:'BP',compagnia:'MSC',riconsegna:'NA',esec:'in_viaggio',container:numero,mag64:{tipo:'porto',ciclo} });
    const m = (n, rev, acc, c = ciclo) => ({t:'osservazioni',k:'mag-'+n+'-'+rev,op:'put',base:0,body:{tipo:'container',origine:'reale',cid:numero,ts:n*1000+rev,dati:{numero,direzione:'export',mag:{n,rev,ciclo:c,booking:'BP',acc}}}});
    const a = {stato:'accettato',fonte:src,ts:1234}, done={...t,base:1,body:{...t.body,esec:'completato'}};
    assert.equal((await b.push(tok,[t])).stato,200);
    assert.equal((await b.push(tok,[done])).stato,409);
    assert.equal((await b.push(tok,[m(1,1,a),m(1,2,{...a,fonte:' '})])).stato,200);
    assert.equal((await b.push(tok,[done])).stato,409);
    assert.equal((await b.push(tok,[m(2,1,a,'ciclo-2')])).stato,200);
    assert.equal((await b.push(tok,[m(1,3,a),done])).stato,409,'vecchia permanenza non può sostituire quella corrente');
    const cor={t:'osservazioni',k:'ann-ciclo-2',op:'put',base:0,body:{tipo:'correzione',origine:'reale',rif:'mag-2-1',a:{annullata:true},ts:9999}};
    // Rimuove la revisione più recente e registra conferma valida nella stessa batch.
    assert.equal((await b.push(tok,[cor,m(1,3,a),done])).stato,200);
    assert.equal((await b.pull(tok)).json.righe.filter(r=>r.k===k).at(-1).body.esec,'completato');
  } finally { await b.chiudi(); }
});

T('V6.9.1: D1 anche profilo personale, completamento e conferma piazzale in attesa di sincronizzazione', async () => {
  const b = await rig(); try {
    const pers=(await b.entra('A',{profilo:'base'})).json.sessione;
    const k='pers-000001', p=viaggio(k,0,{operazione:'carico',tipo:'diretto',booking:'BP',compagnia:'MSC',riconsegna:'NA',esec:'completato'});
    assert.equal((await b.push(pers,[p])).stato,409);
    p.body.acc68={stato:'accettato',fonte:'Conferma manuale',k:['BP','MSC','NA',p.body.container].join('|'),ts:123};
    assert.equal((await b.push(pers,[p])).stato,200);
    const d=b.dispositivo('export-sync',{utente:'B',spazio:'lts'}); await d.attiva();
    const numero=cont(), ciclo='sync-ciclo', t=d.crea({operazione:'carico',tipo:'diretto',booking:'BP',compagnia:'MSC',riconsegna:'NA',container:numero,mag64:{tipo:'porto',ciclo},esec:'completato'});
    await d.obs({id:'mag-sync-1',tipo:'container',origine:'reale',cid:numero,ts:123,dati:{numero,direzione:'export',mag:{n:1,rev:1,ciclo,booking:'BP',acc:{stato:'accettato',fonte:'Porti LTS',ts:123}}}});
    await d.salvaLocale(); await d.sync();
    const sh=await b.tok('A'), r=(await b.pull(sh)).json.righe.find(x=>x.k===t.uid);
    assert.ok(r);assert.equal(r.body.esec,'completato','il viaggio attende la memoria, senza scarto permanente');
    assert.ok(!(await b.pull(pers)).json.righe.some(x=>x.k===t.uid),'isolamento profilo personale');
  } finally { await b.chiudi(); }
});

T('V6.9.1: D1 completamento Lavorato Porto e revoca concorrente serializzati, nessuna scrittura parziale', async () => {
  const b = await rig(); try {
    const [a,z] = [await b.tok('A'),await b.tok('B')], n=cont(), ciclo='race-ciclo', k='porto-race-01';
    const trip=viaggio(k,0,{operazione:'carico',tipo:'diretto',booking:'BR',compagnia:'MSC',riconsegna:'NA',esec:'in_viaggio',container:n,mag64:{tipo:'porto',ciclo}});
    const obs=(rev,stato)=>({t:'osservazioni',k:'mag-race-'+rev,op:'put',base:0,body:{tipo:'container',origine:'reale',cid:n,ts:rev,dati:{numero:n,direzione:'export',mag:{n:1,rev,ciclo,booking:'BR',acc:{stato,fonte:'Porti LTS',ts:rev}}}}});
    const init=await b.push(a,[trip,obs(1,'accettato')]); assert.equal(init.stato,200);
    const done={...trip,base:1,body:{...trip.body,esec:'completato'}}, other=viaggio('porto-race-02',0);
    const [revoca,completa]=await Promise.all([b.push(z,[obs(2,'non_accettato')]),b.push(a,[done,other])]); assert.equal(revoca.stato,200);
    assert.ok([200,409].includes(completa.stato));
    const reg=(await b.db.prepare("SELECT seq, tabella, chiave FROM registro WHERE chiave LIKE ? OR chiave LIKE ? ORDER BY seq").bind('%mag-race-2','%'+k).all()).results;
    const r=reg.find(x=>x.chiave.endsWith('mag-race-2')), completamento=reg.filter(x=>x.chiave.endsWith(k)).at(1);
    if(completa.stato===200) assert.ok(completamento.seq<r.seq,'il completamento valido precede la revoca');
    else { assert.equal(completamento,undefined); assert.ok(!(await b.pull(a)).json.righe.some(x=>x.k===other.k),'batch interamente respinta'); }
  } finally { await b.chiudi(); }
});
