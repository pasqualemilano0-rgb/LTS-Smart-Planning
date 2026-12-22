import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient, checkConfig, LTS_ENDPOINTS, PINNED } from '../lts-client.mjs';
import { linkMaps, pulisciCatalogo, chiaveSede, associa, compenso, tempi, maturato, inaffidabili, creaClienti, LIMITE, VALIDITA_MS } from '../clienti65.mjs';
import { collect, plan, apply, wipe, siteId, idUsati, cleanSites } from '../lts-import.mjs';
import { createSync, createPeriodic } from '../sync49.mjs';
import { snapshot } from '../lavoro.js';
import { searchCustomers } from '../customer-search.mjs';
import { Memory, memStore } from '../memory.js';
/** Dati interamente sintetici: nessuna chiamata di rete. */
const U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const M = 'https://maps.app.goo.gl/AbC_1', R = (name, city, address = 'Via Uno 1', mapsUrl = M, source = 'google_maps_link') => ({ name, city, address, mapsUrl, source, operationalNotes: 'nota riservata' });
const man = (name, city, address = '') => R(name, city, address, '', 'manual');
const T = (n, client, city, cents, x = {}) => ({ id: U(n), client, city, cents, revision: 1, updatedAt: '2037-01-01T00:00:00Z', ...x });
const drv = { drivers: [{ id: U(11), name: 'Rossi Mario', status: 'active', counts: {} }] };
const arch = (...customers) => [{ customers }];
const fresh = () => ({ drivers: [], locations: [{ id: 'NA', nome: 'Porto', tipo: 'porto' }], trips: [], sospesi: [], tt: {}, cfg: {} });
const imp = (S, customers, { states = [], tariffs = [], obs = [] } = {}) => collect({ tariffs: { tariffs, extraRates: [] }, drivers: drv, states, catalogo: customers && { customers }, usati: idUsati(S, obs) });
const clienti = S => S.locations.filter(l => l.tipo === 'cliente');

test('link Maps: solo HTTPS e percorsi ufficiali, link originale conservato', () => {
  for (const u of [M, 'https://goo.gl/maps/xYz9', "https://www.google.com/maps/place/D'Alterio/@40.1,14.2,17z?hl=it#a", 'https://maps.google.it/?q=Nola', 'https://google.it/maps']) assert.equal(linkMaps(u), u);
  for (const u of ['', null, 5, 'javascript:alert(1)', 'data:text/html,x', 'http://maps.app.goo.gl/a', 'https://maps.app.goo.gl.evil.com/a', 'https://evil.com/maps', 'https://www.google.com/url?q=https://evil.com', 'https://www.google.com/maps/../url?q=x', 'https://www.google.com/maps/%2e%2e/url?q=x', 'https://www.google.com/mapsevil', 'https://a:b@www.google.com/maps', 'https://www.google.com@evil.com/maps', 'https://www.google.com:8443/maps', 'https://goo.gl/abc', 'https://maps.app.goo.gl/a/b', 'https://www.google.com/maps/"><script>', 'https://www.google.com\\@evil.com/maps', ' ' + M, 'x ' + M, M + '?' + 'a'.repeat(4096)]) assert.equal(linkMaps(u), null, String(u));
});
test('catalogo: limite 500, formato e schede parziali; mai un elenco incompleto dato per completo', () => {
  const n = k => ({ customers: Array.from({ length: k }, (_, i) => man('C' + i, 'Nola')) });
  assert.equal(pulisciCatalogo(n(LIMITE)).stato, 'completo'); assert.equal(pulisciCatalogo(n(LIMITE + 1)), null);
  for (const x of [null, {}, { customers: 'x' }, { error: 'x' }]) assert.equal(pulisciCatalogo(x), null);
  assert.deepEqual(pulisciCatalogo({ customers: [] }).righe, []);
  const p = pulisciCatalogo({ customers: [R('A', 'Nola'), null, R('', 'Nola'), R('B', ''), { ...R('C', 'Nola'), source: 'proposta' }, R('D', 'Nola', 5), R('E', 'Nola', 'Via 2', 'javascript:alert(1)'), { ...man('F', 'Nola'), mapsUrl: M }] });
  assert.equal(p.stato, 'parziale'); assert.equal(p.scartate, 5); assert.equal(p.linkNonValidi, 2);
  assert.deepEqual(p.righe.map(r => [r.name, r.mapsUrl, r.link]), [['A', M, 'valido'], ['E', null, 'non valido'], ['F', null, 'non valido']]);
  assert.doesNotMatch(JSON.stringify(p), /nota riservata|javascript|"lat"|"lon"/);
});
test('catalogo: stessa sede con due link diversi non sceglie; grafie equivalenti unite', () => {
  const p = pulisciCatalogo({ customers: [R('Alfa S.r.l.', 'Nola'), R('ALFA SRL', 'NOLA', 'via uno, 1', 'https://maps.app.goo.gl/altro'), R('ALFA SRL', 'NOLA', 'Via Uno 1')] });
  assert.equal(p.righe.length, 1); assert.equal(p.righe[0].link, 'in conflitto'); assert.equal(p.righe[0].mapsUrl, null);
  assert.notEqual(chiaveSede('A', 'N', 'Via Roma 1/2'), chiaveSede('A', 'N', 'Via Roma 12')); assert.equal(chiaveSede('Però', 'N', 'x'), chiaveSede('PERO', 'n', 'X'));
});
test('catalogo: 500 sedi, nessuna collisione di id e id indipendenti da ordine e fonte', () => {
  const c = Array.from({ length: 500 }, (_, i) => R('Cliente ' + i, 'Città ' + i % 7, 'Via ' + i)), S = fresh(), d = imp(S, c), e = imp(S, [...c].reverse());
  assert.equal(new Set(d.locationsNew.map(l => l.id)).size, 500); assert.deepEqual(d.locationsNew.map(l => l.id).sort(), e.locationsNew.map(l => l.id).sort());
  assert.equal(d.locationsNew.find(l => l.cliente === 'Cliente 3').id, siteId('cliente 3', 'CITTÀ 3', 'via 3'));
});
test('catalogo primario: grafie degli archivi unite, sedi dei soli archivi mai attive', () => {
  const S = fresh(), d = imp(S, [R('ALFA SRL', 'NOLA', 'VIA UNO 1')], { states: arch({ name: 'Alfa s.r.l.', city: 'Nola', address: 'Via Uno, 1' }, { name: 'Alfa srl', city: 'Nola', address: 'Via Due 2' }) }); apply(S, d);
  assert.deepEqual(clienti(S).map(l => l.indirizzo), ['VIA UNO 1']); assert.deepEqual([...d.storiche.values()].map(l => l.indirizzo), ['Via Due 2']); S.locations.push(...d.storiche.values()); assert.ok(d.issues.some(i => i.code === 'SEDE_UNIFICATA'));
  const [a, b] = ['VIA UNO 1', 'Via Due 2'].map(x => associa(clienti(S).find(l => l.indirizzo === x), S.live.catalogo));
  assert.equal(a.stato, 'catalogo'); assert.equal(b.stato, 'da confermare'); assert.equal(b.riga, undefined); assert.equal(b.candidate.length, 1);
});
test('scheda con sola tariffa: nessuna sede doppia accanto a quelle con indirizzo', () => {
  const S = fresh(), d = imp(S, [man('ALFA', 'NOLA'), man('BETA', 'NOLA')], { states: arch({ name: 'Alfa', city: 'Nola', address: 'Via Uno 1' }) }); apply(S, d);
  assert.deepEqual(clienti(S).map(l => l.nome), ['Alfa — Nola', 'BETA — NOLA']); assert.equal(associa(clienti(S)[0], S.live.catalogo).stato, 'cliente');
});
test('id già in uso: viaggi, sospesi e osservazioni restano sulla sede originaria', () => {
  const S = fresh(), stati = arch({ name: 'Alfa s.r.l.', city: 'Nola', address: 'Via Uno, 1' }); apply(S, imp(S, null, { states: stati }));
  const id = clienti(S)[0].id; S.trips.push({ id: 'T1', ritiro: 'NA', destinazione: id, riconsegna: 'NA', cliente: 'Alfa s.r.l.' });
  wipe(S); assert.equal(S.sospesi.length, 1);
  apply(S, imp(S, [R('ALFA SRL', 'NOLA', 'VIA UNO 1')], { states: stati }));
  assert.deepEqual([S.trips.length, S.sospesi.length, clienti(S).length, clienti(S)[0].id], [1, 0, 1, id]); assert.equal(associa(clienti(S)[0], S.live.catalogo).riga.mapsUrl, M);
  const Q = fresh(); apply(Q, imp(Q, [R('ALFA SRL', 'NOLA', 'VIA UNO 1')], { states: stati, obs: [{ sito: id }] })); assert.deepEqual(clienti(Q).map(l => l.id), [id]);
  const P = fresh(); P.priv = { loc: {}, tt: { [[id, 'NA'].sort().join('|')]: 30 }, prof: {} }; apply(P, imp(P, [R('ALFA SRL', 'NOLA', 'VIA UNO 1')], { states: stati })); assert.equal(P.tt.NA[id], 30);
  const Z = fresh(), v = siteId('Alfa s.r.l.', 'Nola', 'Via Uno 1'); apply(Z, imp(Z, [R('ALFA SRL', 'NOLA'), R('Alfa s.r.l.', 'Nola')], { obs: [{ a: v }] })); assert.deepEqual(clienti(Z).map(l => l.id), [v], 'grafia doppia del catalogo');
});
test('sede manuale omonima: mai unita né sovrascritta, conferma locale distinta per sede', () => {
  const S = fresh(), m = { id: 'M1', tipo: 'cliente', nome: 'Alfa — Nola', cliente: 'Alfa', citta: 'Nola', indirizzo: '', orari: 'x' }; S.locations.push(structuredClone(m));
  apply(S, imp(S, [R('ALFA', 'NOLA'), R('ALFA', 'NOLA', 'Via Tre 3'), R('GAMMA', 'NOLA', 'Via 9')])); assert.deepEqual(S.locations.find(l => l.id === 'M1'), m); assert.equal(clienti(S).length, 4);
  const cat = S.live.catalogo, a = associa(m, cat); assert.equal(a.stato, 'da confermare'); assert.equal(a.candidate.length, 2);
  assert.equal(associa(m, cat, { M1: { uguale: a.candidate[1].id } }).riga.address, 'Via Tre 3');
  assert.equal(associa(m, cat, { M1: { diverse: [a.candidate[0].id] } }).candidate.length, 1); assert.equal(associa(m, cat, { M1: { diverse: a.candidate.map(x => x.id) } }).stato, 'assente');
  assert.equal(associa(m, cat, { M1: { uguale: 'K:sparita' } }).stato, 'da confermare'); assert.equal(associa({ ...m, cliente: 'Alfa Logistica', indirizzo: 'Via Tre, 3' }, cat).stato, 'da confermare', 'nome alternativo, stesso indirizzo');
  assert.equal(associa(m, null).stato, 'non disponibile'); assert.equal(associa({ ...m, cliente: 'Zeta' }, cat).stato, 'assente');
});
test('compenso: 0 € valido; mancante, conflitto, elenco parziale e dato vecchio distinti e non utilizzabili', () => {
  const S = fresh(), L = (cliente, citta = 'Nola') => ({ cliente, citta }); apply(S, imp(S, [], { tariffs: [T(1, 'ZERO', 'NOLA', 0), T(2, 'DUE', 'NOLA', 100), T(3, 'due', 'nola', 200, { revision: 7 })] }));
  const c = compenso(L('Zero'), S.live); assert.deepEqual([c.stato, c.euro, c.revisione, c.aggiornata], ['valida', 0, 1, '2037-01-01T00:00:00Z']);
  assert.deepEqual([compenso(L('Due'), S.live).stato, compenso(L('Due'), S.live).euro], ['in conflitto', 2]); assert.deepEqual([compenso(L('Tre'), S.live).stato, compenso(L('Tre'), S.live).euro], ['mancante', null]);
  assert.equal(compenso(L('Zero'), S.live, null, Date.parse(S.live.verificato) + VALIDITA_MS + 1).stato, 'non aggiornata'); assert.equal(compenso(L('Zero'), null).stato, 'non collegata');
  S.live.tariffe.parziale = true; assert.equal(compenso(L('Tre'), S.live).stato, 'non verificabile');
  assert.equal(compenso(L('Altro nome'), S.live, { name: 'ZERO', city: 'NOLA' }).euro, 0, 'nome alternativo dopo conferma');
  const t = [{ id: 1, vlts: true, valore: 2 }, { id: 2, vlts: true, valore: 0 }, { id: 3, valore: 9 }, { id: 4, vlts: true, valore: 2, esec: 'completato' }]; assert.deepEqual(inaffidabili(t, x => (x.id === 2 ? 'valida' : 'in conflitto')).map(x => x.id), [1]);
});
test('viaggi: solo la tariffa valida compila il compenso; quella non affidabile blocca l’approvazione', async () => {
  const S = fresh(); apply(S, imp(S, [R('ZERO', 'NOLA'), R('DUE', 'NOLA'), R('TRE', 'NOLA')], { tariffs: [T(1, 'ZERO', 'NOLA', 0), T(2, 'DUE', 'NOLA', 100), T(3, 'due', 'nola', 200, { revision: 7 })] }));
  const MEM = await new Memory(memStore()).load(), CI = creaClienti({ S, MEM, sync: { info: () => ({}) }, blocchi: () => ['base'], form: () => ({}) }), t = n => ({ ritiro: 'NA', destinazione: S.locations.find(l => l.cliente === n).id, vlts: true, valore: 1 });
  assert.deepEqual(['ZERO', 'DUE', 'TRE'].map(n => CI.autoValue(t(n))), [0, null, null]); assert.equal(CI.autoValue({ ritiro: 'NA', destinazione: 'NA' }), null);
  S.trips = [t('ZERO')]; assert.deepEqual(CI.blockers(S), ['base']); S.trips.push(t('DUE'), t('TRE')); assert.match(CI.blockers(S)[1], /^2 viaggi/);
  S.live.verificato = '2020-01-01T00:00:00Z'; assert.equal(CI.autoValue(t('ZERO')), null); assert.match(CI.blockers(S)[1], /^3 viaggi/);
});
test('maturato: solo viaggi completati, una volta; importi mancanti contati a parte', () => {
  const t = (id, x) => ({ id, ritiro: 'NA', destinazione: 'C', esec: 'completato', valore: 50, ...x });
  assert.deepEqual(maturato([t('1'), t('1'), t('2', { valore: null }), t('3', { esec: 'programmato' }), t('4', { valore: 0 }), t('5', { destinazione: 'D' }), t('6', { ritiro: 'C' })], 'C'), { viaggi: 4, senzaImporto: 1, euro: 100 });
});
test('tempi: solo misure reali della sede, minimo 3, tratte e operazioni separate', async () => {
  const now = Date.parse('2037-06-01T00:00:00Z'), mem = await new Memory(memStore(), { now: () => now, origini: ['reale', 'stima'] }).load(), add = o => mem.add({ origine: 'reale', ts: now - 86400000, ...o });
  assert.deepEqual(tempi(mem, 'C'), { righe: [], imp: 0, exp: 0 });
  for (const min of [30, 40, 90]) await add({ tipo: 'permanenza', sito: 'C', op: 'scarico', dir: 'import', min });
  await add({ tipo: 'permanenza', sito: 'C', op: 'carico', dir: 'export', min: 60, ts: now - 200 * 86400000 }); await add({ tipo: 'permanenza', sito: 'D', op: 'scarico', dir: 'import', min: 500 }); await add({ tipo: 'permanenza', origine: 'stima', sito: 'C', op: 'scarico', dir: 'import', min: 500 });
  await add({ tipo: 'percorrenza', a: 'NA', b: 'C', previsti: 30, effettivi: 35 }); await add({ tipo: 'percorrenza', a: 'C', b: 'SA', previsti: 30, effettivi: 70 });
  const r = tempi(mem, 'C'), s = r.righe.find(x => x.op === 'scarico'), c = r.righe.find(x => x.op === 'carico');
  assert.deepEqual([s.n, s.basta, s.da, s.a, s.vecchia], [3, true, 40, 90, false]); assert.deepEqual([c.n, c.basta, c.vecchia], [1, false, true]); assert.deepEqual([r.imp, r.exp], [3, 1]);
  assert.deepEqual(r.righe.filter(x => x.tipo === 'percorrenza').map(x => [x.altra, x.da]).sort(), [['NA', 35], ['SA', 70]]);
});
test('revoca: nessun link, tariffa o scheda resta nello stato o nel backup', () => {
  const S = fresh(); apply(S, imp(S, [R('ALFA', 'NOLA')], { tariffs: [T(1, 'ALFA', 'NOLA', 4321)] })); S.trips.push({ id: 'T1', ritiro: 'NA', destinazione: clienti(S)[0].id, riconsegna: 'NA', cliente: 'ALFA', valore: 43.21, vlts: true });
  assert.ok(!clienti(S).some(l => 'mapsUrl' in l)); const b = JSON.stringify(snapshot(S)); assert.doesNotMatch(b, /goo\.gl|ALFA|43\.21|4321/); assert.match(b, /T1/);
  wipe(S); assert.equal(S.live, null); assert.doesNotMatch(JSON.stringify(S), /goo\.gl|ALFA|43\.21/); assert.equal(S.sospesi.length, 1);
});

const ADMIN = { role: 'admin', user_id: 'u', mfa_enrolled: true, mfa_verified: true };
const rig = (risposta, log = []) => {
  const f = async (url, o) => { const b = JSON.parse(o.body); log.push({ url, b, o }); if (b.action === 'login') return Response.json({ ...ADMIN, access_token: 'fixture-tok', refresh_token: 'fixture-refresh', expires_in: 3600 }); if (url === LTS_ENDPOINTS.sharedMapsEndpoint) return risposta(b); return Response.json(url.endsWith('tariffs') ? { tariffs: [T(1, 'ALFA', 'NOLA', 100)], extraRates: [] } : url.endsWith('records') ? (b.action === 'list' ? drv : { archive: { state: { customers: [] } } }) : {}); };
  let fine = null; return { c: createClient(undefined, f, s => { fine = s; }, PINNED, { locks: null }), log, fine: () => fine };
};
test('client: endpoint in sola lettura, configurazioni precedenti compatibili, host ostile rifiutato', async () => {
  const { sharedMapsEndpoint, ...vecchia } = LTS_ENDPOINTS; assert.equal(checkConfig(vecchia).sharedMapsEndpoint, sharedMapsEndpoint);
  for (const x of ['https://zzzzzzzzzzzz.supabase.co/functions/v1/lts-shared-maps', 'https://evil.example.com/functions/v1/lts-shared-maps', sharedMapsEndpoint + '?a=1', sharedMapsEndpoint.replace('https', 'http'), sharedMapsEndpoint + '-admin', '', null]) assert.throws(() => checkConfig({ ...LTS_ENDPOINTS, sharedMapsEndpoint: x }));
  const { c, log } = rig(() => Response.json({ customers: [] })); await assert.rejects(() => c.customers(), /Authenticator/); assert.equal(log.length, 0);
  await c.login('1', 'x'); await c.customers(); const r = log.at(-1); assert.deepEqual(r.b, { action: 'list' }); assert.deepEqual([r.o.credentials, r.o.redirect, r.o.cache, r.o.method], ['omit', 'error', 'no-store', 'POST']);
  assert.deepEqual(log.filter(x => x.url === sharedMapsEndpoint).map(x => x.b.action), ['list']);
});
test('rimozioni: solo da lettura completa; sedi usate conservate e segnate, viaggi e id intatti, ritorno riconosciuto', () => {
  const S = fresh(), A = R('ALFA', 'NOLA'), B = R('BETA', 'NOLA'), C = R('GAMMA', 'NOLA'), D = R('DELTA', 'NOLA'); apply(S, imp(S, [A, B, C, D])); const id = n => siteId(n, 'NOLA', 'Via Uno 1'), nomi = () => clienti(S).map(l => l.cliente + (l.rimossa ? '*' : '')).sort();
  S.locations.push({ id: 'M1', tipo: 'cliente', nome: 'Manuale', cliente: 'Manuale', citta: 'Nola' }); S.tt = { NA: { [id('BETA')]: 5, [id('ALFA')]: 6 }, [id('BETA')]: { NA: 5 } }; S.trips.push({ id: 'T1', ritiro: 'NA', destinazione: id('ALFA'), riconsegna: 'NA', cliente: 'ALFA', valore: 9 });
  apply(S, imp(S, [A, { ...B, source: 'x' }])); assert.equal(clienti(S).length, 5, 'catalogo parziale: nessuna rimozione'); apply(S, imp(S, null)); apply(S, collect({ tariffs: { tariffs: [], extraRates: [] }, drivers: drv, states: [], archiveErrors: 1, catalogo: { customers: [] } })); assert.equal(clienti(S).length, 5);
  apply(S, imp(S, [D]), [{ sito: id('GAMMA') }]); assert.deepEqual(nomi(), ['ALFA*', 'DELTA', 'GAMMA*', 'Manuale']); assert.deepEqual(S.tt, { NA: { [id('ALFA')]: 6 } }); assert.deepEqual([S.trips[0].destinazione, S.trips[0].valore], [id('ALFA'), 9]);
  assert.equal(associa(S.locations.find(l => l.cliente === 'ALFA'), { righe: [] }).stato, 'rimossa');
  wipe(S); assert.equal(S.trips.length, 0); apply(S, imp(S, [D])); assert.deepEqual([S.trips.length, S.sospesi.length, S.trips[0].destinazione, S.trips[0].cliente], [1, 0, id('ALFA'), '']); assert.match(S.locations.find(l => l.id === id('ALFA')).nome, /^Sede rimossa dal catalogo/);
  apply(S, imp(S, [A, D])); assert.deepEqual([S.trips[0].cliente, S.locations.find(l => l.id === id('ALFA')).rimossa, S.locations.find(l => l.id === id('ALFA')).nome], ['ALFA', undefined, 'ALFA — NOLA']);
});
test('disattivazione: un cliente tolto dal catalogo non torna attivo dagli archivi; riattivazione, riavvio e lettura incompleta', () => {
  const [A, B, C] = ['ALFA', 'BETA', 'GAMMA'].map(n => R(n, 'NOLA')), states = arch(A, B, C), id = n => siteId(n, 'NOLA', 'Via Uno 1'), I = (S, c) => imp(S, c, { states });
  const cerca = S => searchCustomers(S.locations, S.live?.idx).map(c => c.cliente), crea = S => creaClienti({ S, esc: String, MEM: { catalog: () => conf }, sync: { info: () => ({}) }, form: () => ({}) }); let conf = [];
  const L = fresh(); apply(L, I(L, [A, B, C])); assert.deepEqual(cerca(L), ['ALFA', 'BETA', 'GAMMA']); apply(L, I(L, [B, C])); assert.deepEqual(clienti(L).map(l => l.cliente), ['BETA', 'GAMMA'], 'senza riferimenti: sparisce anche se è negli archivi');
  const S = fresh(); apply(S, I(S, [A, B, C])); const t = { id: 'T1', ritiro: 'NA', destinazione: id('ALFA'), riconsegna: 'NA', cliente: 'ALFA', valore: 9 }; S.trips.push(t, { ...t, id: 'T2', esec: 'completato' }); const CI = crea(S);
  const rimossa = (S, CI, dove) => { const a = S.locations.find(l => l.id === id('ALFA')); assert.equal(a.rimossa, true, dove); assert.deepEqual([S.trips.map(x => [x.id, x.destinazione, x.cliente, x.valore]), cerca(S), CI.nomi().sort(), CI.attive().some(l => l.id === a.id), S.trips.map(CI.fermo)], [[['T1', a.id, 'ALFA', 9], ['T2', a.id, 'ALFA', 9]], ['BETA', 'GAMMA'], ['BETA', 'GAMMA'], false, [true, false]], dove); };
  apply(S, I(S, [B, C])); rimossa(S, CI, 'rimozione'); apply(S, I(S, [B, C])); rimossa(S, CI, 'ciclo successivo');
  conf = [{ id: 'ci65', sedi: { [id('ALFA')]: { uguale: id('BETA') } } }]; assert.equal(CI.fermo(S.trips[0]), false, 'sede confermata come equivalente'); conf = [];
  const riavvio = () => { const x = structuredClone(S); wipe(x); assert.doesNotMatch(JSON.stringify(x), /ALFA|NOLA/); return x; };
  const r1 = riavvio(); apply(r1, I(r1, [B, C])); rimossa(r1, crea(r1), 'riavvio'); assert.equal(r1.locations.find(l => l.id === id('ALFA')).nome, 'ALFA — NOLA', 'nome storico dagli archivi');
  const r2 = riavvio(), d2 = I(r2, null); assert.equal(d2.partial, true); apply(r2, d2); assert.equal(r2.locations.find(l => l.id === id('ALFA')).rimossa, true, 'riavvio e lettura incompleta'); assert.deepEqual(cerca(r2), [], 'dai soli archivi nessun cliente è attivo'); assert.equal(crea(r2).fermo(r2.trips[0]), true);
  apply(r2, I(r2, [A, B, C])); assert.deepEqual(cerca(r2), ['ALFA', 'BETA', 'GAMMA'], 'verificati dal catalogo completo');
  const r3 = riavvio(), d3 = I(r3, [A, { ...B, source: 'x' }]); apply(r3, d3); assert.equal(r3.locations.find(l => l.id === id('ALFA')).rimossa, true, 'nessuna riattivazione da catalogo parziale'); assert.deepEqual([cerca(r3), r3.locations.find(l => l.cliente === 'GAMMA').nonVerificata], [[], true]);
  apply(S, I(S, [{ ...A, source: 'x' }, B, C])); rimossa(S, CI, 'lettura incompleta in sessione');
  apply(S, I(S, [A, B, C])); assert.deepEqual([cerca(S), CI.fermo(S.trips[0]), S.priv.rimosse, S.trips[0].destinazione, S.trips[0].valore], [['ALFA', 'BETA', 'GAMMA'], false, undefined, id('ALFA'), 9], 'riattivazione');
  const V = fresh(), v = I(V, []); assert.ok(v.partial && v.issues.some(i => i.code === 'CATALOGO_VUOTO')); assert.ok(v.locationsNew.every(l => l.nonVerificata));
});
test('tariffa applicata: mai sostituita da una più recente, nemmeno dopo disconnessione', () => {
  const S = fresh(), t = (cents, revision) => [T(1, 'ALFA', 'NOLA', cents, { revision })], c = [R('ALFA', 'NOLA')]; apply(S, imp(S, c, { tariffs: t(100, 1) }));
  const CI = creaClienti({ S, esc: String, MEM: { catalog: () => [] }, sync: { info: () => ({}) }, form: () => ({}) }), v = { id: 'T1', ritiro: 'NA', destinazione: clienti(S)[0].id, riconsegna: 'NA', cliente: 'ALFA', esec: 'completato' }; CI.applica(v); S.trips.push(v, { ...v, id: 'T2', valore: 7, vlts: undefined, tfirma: undefined }); assert.deepEqual([v.valore, v.vlts], [1, true]);
  apply(S, imp(S, c, { tariffs: t(200, 2) })); assert.equal(S.trips[0].valore, 1, 'nella sessione');
  wipe(S); assert.equal(S.sospesi[0].valore, null); assert.ok(S.sospesi[0].tfirma); const b = structuredClone(S);
  apply(S, imp(S, c, { tariffs: t(200, 2) })); assert.deepEqual(S.trips.map(x => x.valore), [null, 7]); assert.match(CI.stato(), /1 viaggi con tariffa applicata da verificare/);
  apply(b, imp(b, c, { tariffs: t(100, 1) })); assert.deepEqual([b.trips[0].valore, b.trips[0].vlts], [1, true], 'stessa revisione: importo ripristinato');
});
test('periodico: primo ciclo subito, poi ogni 15 minuti; ripresa rapida se rinviato', async () => {
  let ora = 0, coda = null, esito = false; const giri = [], p = createPeriodic({ now: () => ora, setT: (f, ms) => (coda = { f, t: ora + ms }), clearT: () => { coda = null; } }), passo = async () => { ora = coda.t; await coda.f(); };
  p.start(async () => { giri.push(ora); return esito; }, true); await passo(); esito = undefined; await passo(); await passo(); assert.deepEqual(giri, [0, 30000, 930000]); p.stop(); assert.equal(coda, null);
});
test('client: nessun metodo pubblico invia azioni di scrittura', async () => {
  const { c, log } = rig(() => Response.json({ customers: [] })); await c.login('1', 'x');
  for (const k of ['customers', 'tariffs', 'drivers', 'checkSession']) await c[k]({ action: 'save-priced' }, 'save-manual').catch(() => {}); await c.archive('x').catch(() => {}); await c.report('2037-01').catch(() => {});
  for (const x of log) assert.ok(['login', 'list', 'read', 'session', 'overview', 'refresh'].includes(x.b.action), x.b.action);
  const { readFileSync } = await import('node:fs'), src = ['lts-client.mjs', 'clienti65.mjs', 'app.js', 'sync49.mjs'].map(f => readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join(''); assert.doesNotMatch(src, /save-(link|priced|manual)|approval-(list|decide)/);
  assert.doesNotMatch(readFileSync(new URL('../clienti65.mjs', import.meta.url), 'utf8'), /fetch\(|console\.|localStorage|indexedDB/);
});
test('client: 401/403/428 chiudono la sessione; 429 e 503 no; account cambiato durante la lettura rifiutato', async () => {
  for (const s of [401, 403, 428]) { const x = rig(() => new Response('{}', { status: s })); await x.c.login('1', 'x'); await assert.rejects(() => x.c.customers()); assert.equal(x.c.authenticated, false, String(s)); assert.ok(x.fine()); }
  for (const s of [429, 503]) { const x = rig(() => new Response('{}', { status: s })); await x.c.login('1', 'x'); await assert.rejects(() => x.c.customers(), e => e.status === s); assert.equal(x.c.authenticated, true); }
  let libera; const x = rig(() => new Promise(r => { libera = () => r(Response.json({ customers: [R('ALTRUI', 'NOLA')] })); })); await x.c.login('1', 'x'); const p = x.c.customers(); await new Promise(r => setTimeout(r, 10)); x.c.abort(); libera(); await assert.rejects(p, e => e.ended === true);
});
test('sincronizzazione: catalogo assente, parziale o ridotto non sostituisce l’ultimo valido', async () => {
  let ora = 1e12, elenco = Array.from({ length: 12 }, (_, i) => R('C' + i, 'NOLA', 'Via ' + i)); const S = fresh(), x = rig(() => (elenco ? Response.json({ customers: elenco }) : new Response('{}', { status: 503 }))); await x.c.login('1', 'x');
  const s = createSync({ now: () => ora }), gira = async () => { ora += 1e6; return s.run(x.c, S, async () => ({ catalogo: await x.c.customers().catch(e => { if (e.status === 503) return null; throw e; }) }), { usati: () => idUsati(S) }); };
  const r1 = await gira(); assert.equal(r1.delta.catalogo.added.length, 12); assert.equal(r1.partial, false); apply(S, r1.data); s.commit(r1, x.c);
  assert.equal((await gira()).unchanged, true);
  elenco = elenco.map((r, i) => (i ? r : { ...r, mapsUrl: M + '2' })); const r2 = await gira(); assert.equal(r2.unchanged, false); assert.equal(r2.delta.catalogo.changed.length, 1); apply(S, r2.data); s.commit(r2, x.c);
  const tutti = elenco; elenco = null; const r3 = await gira(); assert.equal(r3.partial, true); assert.equal(s.commit(r3, x.c), false); assert.ok(r3.anomalies.some(a => a.code === 'CATALOGO_ASSENTE')); apply(S, r3.data); assert.equal(S.live.catalogo.righe.length, 12);
  elenco = tutti.slice(0, 3); const r4 = await gira(); assert.equal(r4.blocked, true); assert.throws(() => apply(S, r4.data), /bloccata/); assert.equal(S.live.catalogo.righe.length, 12);
  for (const n of [7, 4, 0]) { elenco = tutti.slice(0, n); const r = await gira(); assert.equal(!!r.blocked, n === 0, 'elenco svuotato: bloccato ' + n); if (n) { apply(S, r.data); s.commit(r, x.c); } } assert.equal(S.live.catalogo.righe.length, 4);
  for (const x of [{ tariffs: {}, drivers: drv }, { tariffs: { tariffs: [] }, drivers: {} }]) assert.equal(collect({ ...x, states: [] }).partial, true, 'risposta malformata = incompleta');
  const N = fresh(), d = collect({ tariffs: { tariffs: [], extraRates: [] }, drivers: drv, states: arch({ name: 'Alfa', city: 'Nola', address: '' }), catalogo: null }); assert.ok(d.issues.some(i => i.code === 'CATALOGO_NON_DISPONIBILE')); assert.equal(plan(N, d).loc.add.length, 1); assert.equal(d.catalogo, null);
  assert.equal(cleanSites(arch({ name: 'Alfa', city: 'Nola' })).locations.length, 1);
});
