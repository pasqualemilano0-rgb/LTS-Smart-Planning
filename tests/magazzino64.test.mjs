import test from 'node:test';
import assert from 'node:assert/strict';
import { memCore, Archivio, verifica } from '../core60.mjs';
import { MemoriaAtomica } from '../memoria53.mjs';
import { backup, elencaBackup, rollback } from '../recovery60.mjs';
import { snapshot, sanitize, ripristina, tomba } from '../lavoro.js';
import { iso6346Check, normContainer, inventory, recoveries, recoveryTrip, risk } from '../containers.js';
import { makeEnv, DEFAULTS, planTrips, rng, normalizeTrip, validateTrip } from '../engine.js';
import { associateContainer } from '../pending.js';
import { check } from '../v47.js';
import { entita, righeASnap } from '../d1/client.mjs';
import { esegui, teste, testa, versione, categoria, saldo, prenotato, attivi, suggerimenti, valutaRiuso, valutaRiconsegna, risparmio, anomalie, filtraImportati, chiudiConViaggio, riapriConViaggio, ordina, ignoti, applica } from '../magazzino64.mjs';
/** V6.4 Smart Container Pool: dominio, concorrenza, persistenza e simulazione. Solo dati sintetici. */
const num = i => { const b = 'TSTU' + String(100000 + i); return b + iso6346Check(b); };
const LOC = [{ id: 'MAG', nome: 'Magazzino', tipo: 'cliente', cliente: 'Magazzino' }, { id: 'DEP', nome: 'Deposito vuoti', tipo: 'deposito', compagnie: ['MSC'], orari: { '*': [[480, 1080]], 6: [] } }, { id: 'DEP2', nome: 'Deposito senza orari', tipo: 'deposito' }, { id: 'NA', nome: 'Porto NA', tipo: 'porto', orari: { '*': [[0, 1440]] } }, { id: 'CLI', nome: 'Cliente', tipo: 'cliente', cliente: 'Cliente' }];
const TT = Object.fromEntries(LOC.map(a => [a.id, Object.fromEntries(LOC.filter(b => b !== a).map(b => [b.id, 40]))]));
const DRV = n => Array.from({ length: n }, (_, i) => ({ id: 'D' + i, nome: 'Autista ' + i, base: 'NA', formati: ['20', '40', '40HC', '45'], compagnie: [] }));
const nuovoS = () => ({ cfg: {}, locations: structuredClone(LOC), tt: structuredClone(TT), drivers: DRV(25), inattivi: [], trips: [], sospesi: [], seq: 1, locks: {}, tomb: {}, priv: { loc: {}, tt: {}, prof: {} } });
const ORA0 = Date.parse('2027-01-04T08:00:00Z'), NAVI = Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['BK' + i, { apertura: '2027-01-01T00:00', cutoff: '2027-01-31T18:00' }]));
const ctxDi = (S, extra = {}) => () => ({ now: ORA0, env: makeEnv(S.locations, S.tt), cfg: DEFAULTS, drivers: S.drivers, navi: NAVI, magazzino: 'MAG', ...extra });
async function scheda(core, extra) {
  const S = nuovoS(), arch = new Archivio(core).attacca(S); arch.mem = 'reale'; const sn = await arch.leggi(); if (sn) ripristina(S, sn); const mem = await new MemoriaAtomica(arch.memoria('reale'), { origini: ['reale'], vieta: ['simulazione'] }).load();
  const ses = { aggiorna: () => arch.aggiorna(S), unita: async ({ prima, f }) => { const r = await arch.salva(S, { prima, obs: { nome: 'reale', f } }); if (!r.ok) throw new Error('ko'); return r; } }, amb = { S, ses, mem, ctx: ctxDi(S, extra) };
  return { S, arch, mem, core, amb, x: amb.ctx, op: (o, n, a) => esegui(amb, o, n, a), c: n => testa(mem.obs, n), salva: () => arch.salva(S), list: () => teste(mem.obs) };
}
const export1 = (n, o = {}) => ({ id: 'V' + String(n).padStart(4, '0'), uid: 'u-' + n, uv: 2, cliente: 'Cliente', compagnia: 'MSC', formato: '40', data: '2027-01-11', ora: '09:00', tipo: 'diretto', operazione: 'carico', priorita: 'normale', booking: 'BK' + n, ritiro: 'DEP', destinazione: 'CLI', riconsegna: 'NA', valore: 35, ...o });
const DATI = { compagnia: 'MSC', formato: '40', condizioni: 'idoneo', st: true, stRif: 'AUT-1', riconsegnaA: 'DEP', scadenzaRiconsegna: '2027-01-20T18:00' }, ORA = { data: '2027-01-12', ora: '10:00', terminal: 'DEP' };
const pronto = async (s, n, d = DATI) => { await s.op('ingresso', n, { compagnia: d.compagnia, formato: d.formato }); await s.op('modifica', n, d); await s.op('vuoto', n, { si: true }); };
const ko = (p, re) => assert.rejects(p, e => (assert.ok(e.mag, e.stack), assert.match(e.message, re), true)), N = num(1);

test('scarico → vuoto: basta il numero, subito disponibile, dati ignoti segnalati e nessuna posizione', async () => {
  const s = await scheda(memCore()); await ko(s.op('ingresso', N.slice(0, 10) + (+N[10] + 1) % 10), /cifra di controllo/); await s.op('ingresso', N.toLowerCase().replace(/(\w{4})/, '$1 '));
  assert.equal(categoria(s.c(N), s.S), 'scarico'); await s.op('vuoto', N, { si: true }); const c = s.c(N);
  assert.deepEqual([categoria(c, s.S), c.mag.intento, c.stato, c.pienoVuoto, c.posizione, c.compagnia], ['disponibili', 'riutilizzo', 'vuoto_disponibile', 'vuoto', undefined, '']);
  assert.ok(ignoti(c).includes('compagnia') && ignoti(c).includes('formato')); assert.ok(c.mag.vuoto >= c.mag.ingresso && c.storico.length >= 3); await ko(s.op('ingresso', N), /già in magazzino/);
  await s.op('vuoto', N, { si: false }); assert.equal(categoria(s.c(N), s.S), 'scarico'); assert.match(s.c(N).storico.at(-1).ev, /correzione/);
  assert.match(normContainer({ numero: N, direzione: 'import', pienoVuoto: 'pieno', stato: 'in_viaggio' }).errori.join(), /Compagnia mancante.*Formato non valido.*Posizione/, 'gli altri flussi restano severi');
});
test('container già in anagrafica: si aggancia lo stesso record, nessun secondo inventario', async () => {
  const s = await scheda(memCore()); await s.mem.setCatalog('container', 'cid', { id: N, numero: N, compagnia: 'MSC', formato: '40', direzione: 'import', pienoVuoto: 'pieno', stato: 'in_viaggio', posizione: 'NA', scadenzaRiconsegna: '2027-01-20T18:00', storico: [] }, 'reale');
  await s.op('ingresso', N); assert.equal(s.list().length, 1); assert.deepEqual([s.c(N).compagnia, s.c(N).scadenzaRiconsegna, s.c(N).posizione], ['MSC', '2027-01-20T18:00', undefined]);
  assert.equal(inventory(s.list(), 0).scarico.length, 1);
});
test('riutilizzo: rifiutato senza autorizzazione, compagnia, formato, condizioni, booking, tempi, autista o magazzino; ammesso solo con tutto', async () => {
  const s = await scheda(memCore()); s.S.trips.push(export1(1)); await pronto(s, N); const V = (c, t = {}, x = {}) => valutaRiuso({ ...s.c(N), ...c }, { ...s.S.trips[0], ...t }, s.S, { ...s.x(), ...x }).blocchi.join(' | ');
  assert.equal(V({}), '');
  for (const [c, t, x, re] of [[{ streetTurn: undefined }, {}, {}, /non autorizzato/], [{ streetTurn: { autorizzato: true, riferimento: ' ' } }, {}, {}, /riferimento/], [{ compagnia: 'MAERSK' }, {}, {}, /compagnia/], [{ compagnia: '' }, {}, {}, /compagnia/], [{ formato: '20' }, {}, {}, /formato/], [{ condizioni: 'danneggiato' }, {}, {}, /non idoneo/], [{ condizioni: '' }, {}, {}, /non verificate/], [{}, { booking: '' }, {}, /booking/], [{}, { esec: 'in_viaggio' }, {}, /iniziato/], [{}, { container: num(9) }, {}, /già assegnato/], [{}, { data: '2027-01-25' }, {}, /oltre la scadenza/], [{}, {}, { drivers: [{ formati: ['20'], compagnie: [] }] }, /nessun autista/], [{}, {}, { magazzino: '' }, /non configurato/], [{}, {}, { carrierAllows: () => false }, /non abilitata/], [{}, {}, { navi: { BK1: { cutoff: '2027-01-10T10:00' } } }, /cut-off/], [{}, { operazione: 'scarico' }, {}, /EXPORT/]]) assert.match(V(c, t, x), re);
  s.S.locks.V0001 = 'D1'; assert.match(V({}), /confermato/); s.S.locks = {};
  const altro = num(2); await pronto(s, altro, { ...DATI, st: false }); await ko(s.op('riserva', altro, { uid: 'u-1', conferma: true }), /non autorizzato/); assert.equal(s.S.trips[0].container, undefined);
  await s.op('riserva', N, { uid: 'u-1' }); const t = s.S.trips[0]; assert.deepEqual([t.container, t.ritiro, t.mag64.tipo, categoria(s.c(N), s.S)], [N, 'MAG', 'riutilizzo', 'riservati']); assert.deepEqual(validateTrip(normalizeTrip(t), makeEnv(LOC, TT)), []);
  await ko(s.op('riserva', altro, { uid: 'u-1' }), /già assegnato/);
});
test('riutilizzo ↔ riconsegna: reversibile, conseguenze confermate, ordine del cliente mai cancellato, una sola proposta', async () => {
  const s = await scheda(memCore()); s.S.trips.push(export1(1)); await s.salva(); await pronto(s, N); await s.op('riserva', N, { uid: 'u-1' });
  await assert.rejects(s.op('intento', N, { intento: 'riconsegna' }), e => e.conferma === true && /V0001.*resta in Viaggi/.test(e.message)); assert.equal(s.S.trips[0].container, N, 'senza conferma nulla cambia');
  await s.op('intento', N, { intento: 'riconsegna', conferma: true }); assert.deepEqual([s.S.trips.length, s.S.trips[0].container, s.S.trips[0].ritiro, s.S.trips[0].mag64], [1, undefined, 'DEP', undefined]); assert.equal(categoria(s.c(N), s.S), 'riconsegna'); assert.equal(s.S.trips.length, 1, 'la proposta non è un viaggio');
  await s.op('riconsegna', N, ORA); assert.equal(s.S.trips.length, 2); const r = s.S.trips[1]; assert.deepEqual([r.id[0], r.recupero, r.ritiro, r.riconsegna, r.valore], ['R', true, 'MAG', 'DEP', null]); assert.deepEqual(validateTrip(normalizeTrip(r), makeEnv(LOC, TT)), []);
  await ko(s.op('riconsegna', N, ORA), /già nel viaggio/); await assert.rejects(s.op('intento', N, { intento: 'riutilizzo' }), e => e.conferma && /annullato/.test(e.message));
  await s.op('intento', N, { intento: 'riutilizzo', conferma: true }); assert.equal(s.S.trips.length, 1); assert.ok(s.S.tomb['u:' + r.uid]); assert.equal(categoria(s.c(N), s.S), 'disponibili'); assert.equal((await s.op('intento', N, { intento: 'riutilizzo' })).invariato, true);
  assert.equal(s.c(N).pienoVuoto, 'vuoto'); assert.match(s.c(N).storico.map(e => e.ev).join(), /Riutilizzo → Riconsegna.*Riconsegna → Riutilizzo/);
});
test('riconsegna: terminal ignoto o chiuso e data mancante bloccano; orari, scadenza e deposito non verificati chiedono conferma', async () => {
  const s = await scheda(memCore()); await pronto(s, N, { ...DATI, riconsegnaA: '', scadenzaRiconsegna: '' }); await s.op('intento', N, { intento: 'riconsegna' }); const V = a => valutaRiconsegna(s.c(N), { ...ORA, ...a }, s.S, s.x());
  assert.match(V({ terminal: '' }).blocchi.join(), /da confermare/); assert.match(V({ data: '' }).blocchi.join(), /data e ora/); assert.match(V({ ora: '20:00' }).blocchi.join(), /fuori orario/); assert.match(V({ data: '2027-01-17' }).blocchi.join(), /chiuso/); assert.match(V({ terminal: 'NESSUNO' }).blocchi.join(), /anagrafica/); assert.match(V({ terminal: 'CLI' }).blocchi.join(), /Cliente/);
  await ko(s.op('riconsegna', N, { data: '', ora: '', terminal: 'DEP', conferma: true }), /data e ora/); const v = V({ terminal: 'DEP2' }); assert.deepEqual(v.blocchi, []); assert.match(v.avvisi.join(), /orari.*non verificato.*scadenza/); await assert.rejects(s.op('riconsegna', N, { ...ORA, terminal: 'DEP2' }), e => e.conferma); assert.equal(s.S.trips.length, 0);
  await s.op('riconsegna', N, { ...ORA, terminal: 'DEP2', conferma: true }); assert.equal(s.c(N).riconsegnaA, 'DEP2'); const d = num(3); await pronto(s, d, { ...DATI, scadenzaRiconsegna: '2027-01-12T10:10' }); await s.op('intento', d, { intento: 'riconsegna' }); assert.match(valutaRiconsegna(s.c(d), ORA, s.S, s.x()).avvisi.join(), /oltre la scadenza/);
});
test('viaggio iniziato o completato: cambio, rilascio e correzioni bloccati; completamento chiude, l’annullo riapre, il nuovo ciclo non eredita nulla', async () => {
  const s = await scheda(memCore()); s.S.trips.push(export1(1), export1(2)); await pronto(s, N); await s.op('riserva', N, { uid: 'u-1' }); const t = s.S.trips[0]; t.esec = 'in_viaggio';
  for (const [o, a] of [['intento', { intento: 'riconsegna', conferma: true }], ['rilascia', { conferma: true }]]) await ko(s.op(o, N, a), /già iniziato/); await ko(s.op('vuoto', N, { si: false }), /liberalo prima/); await ko(s.op('annulla', N, { conferma: true }), /liberalo prima/);
  await assert.rejects(s.op('uscita', N), e => e.conferma); await s.op('uscita', N, { conferma: true }); assert.equal(categoria(s.c(N), s.S), 'usciti'); await ko(s.op('annullaUscita', N, { conferma: true }), /già iniziato/);
  t.esec = 'completato'; await s.mem.setCatalog('container', 'cid', { ...chiudiConViaggio(s.c(N), t), id: N }, 'reale'); assert.deepEqual([s.c(N).stato, s.c(N).mag.fase], ['riconsegnato', 'uscito']); await ko(s.op('annullaUscita', N, { conferma: true }), /completato/);
  const r = riapriConViaggio(s.c(N), t); assert.deepEqual([r.mag.fase, r.mag.pren.uid], ['vuoto', 'u-1']);
  await s.op('ingresso', N); const c = s.c(N); assert.deepEqual([c.mag.n, c.mag.fase, c.mag.pren, c.streetTurn, c.scadenzaRiconsegna, c.condizioni, c.magCicli.length], [2, 'scarico', null, undefined, undefined, undefined, 1]); assert.equal(categoria(c, s.S), 'scarico'); assert.equal(chiudiConViaggio(c, t), null); assert.equal(riapriConViaggio(c, t), null); assert.ok(c.storico.length > 5);
});
test('viaggio eliminato: container subito libero e annotazione nello storico; uscita senza viaggio e annullo tracciati', async () => {
  const s = await scheda(memCore()); await pronto(s, N); await s.op('intento', N, { intento: 'riconsegna' }); await s.op('riconsegna', N, ORA); const t = s.S.trips[0]; tomba(s.S, 't', t.uid, t.id); s.S.trips = []; assert.equal(categoria(s.c(N), s.S), 'riconsegna'); await s.op('rilascia', N); assert.equal(s.c(N).mag.pren, null); assert.match(s.c(N).storico.at(-1).ev, /decaduta/);
  await s.op('uscita', N, { conferma: true }); assert.match(s.c(N).mag.esito, /senza viaggio/); await s.op('annullaUscita', N, { conferma: true }); assert.equal(categoria(s.c(N), s.S), 'riconsegna'); await s.op('annulla', N, { conferma: true }); assert.equal(s.c(N).mag.fase, 'annullato'); assert.equal(risk({ ...s.c(N), scadenzaRiconsegna: '2020-01-01T00:00' }, 3e7).level, 'ok');
});
test('container ancora in un altro viaggio attivo: mai un secondo viaggio; assegnazione a mano da magazzino rifiutata', async () => {
  const s = await scheda(memCore()); s.S.trips.push({ ...export1(5), operazione: 'scarico', container: N }, export1(1)); await pronto(s, N); await ko(s.op('riserva', N, { uid: 'u-1' }), /già nel viaggio V0005/); await s.op('intento', N, { intento: 'riconsegna' }); await ko(s.op('riconsegna', N, ORA), /già nel viaggio V0005/);
  const byNum = { [N]: s.c(N) }; s.S.trips.shift(); assert.match(associateContainer(s.S.trips, 'V0001', N, { byNum }).error, /in magazzino/); assert.match(check({ operazione: 'carico', container: N, formato: '40' }, { locations: LOC, containers: s.list() }).errors.join(), /in magazzino/);
});
test('doppio clic e due schede: una sola operazione vince, l’altra non scrive nulla', async () => {
  const core = memCore(), a = await scheda(core); a.S.trips.push(export1(1), export1(2)); await pronto(a, N); await a.salva(); const b = await scheda(core), v = versione(a.c(N)); assert.equal(b.S.trips.length, 2);
  let r = await Promise.allSettled([a.op('riserva', N, { uid: 'u-1', atteso: v }), b.op('riserva', N, { uid: 'u-2', atteso: v })]); assert.deepEqual(r.map(x => x.status).sort(), ['fulfilled', 'rejected']); assert.ok(r.find(x => x.reason).reason.conflitto || /già/.test(r.find(x => x.reason).reason.message));
  for (const s of [a, b]) { await s.arch.aggiorna(s.S); await s.salva(); await s.mem.sync(); } const c = await scheda(core); for (const s of [a, b, c]) { assert.equal(attivi(s.S, N).length, 1); assert.equal(prenotato(s.c(N), s.S).uid, s.c(N).mag.pren.uid); }
  await a.op('intento', N, { intento: 'riconsegna', conferma: true }); await b.mem.sync(); const w = versione(a.c(N)); r = await Promise.allSettled([a.op('riconsegna', N, { ...ORA, atteso: w }), a.op('riconsegna', N, { ...ORA, atteso: w }), b.op('riconsegna', N, { ...ORA, atteso: w }), b.op('intento', N, { intento: 'riutilizzo', atteso: w })]); assert.equal(r.filter(x => x.status === 'fulfilled').length, 1);
  const d = await scheda(core); assert.ok(attivi(d.S, N).length <= 1); assert.deepEqual(verifica(snapshot(d.S)), []); assert.deepEqual(anomalie(d.list(), d.S), []);
});
test('vista superata e scrittura concorrente del container: ogni difesa rifiuta da sola', async () => {
  const core = memCore(), a = await scheda(core); await pronto(a, N); const v = versione(a.c(N)), conflitto = p => assert.rejects(p, e => e.mag && e.conflitto === true); await a.op('modifica', N, { ...DATI, condizioni: 'danneggiato' }); await conflitto(a.op('intento', N, { intento: 'riconsegna', atteso: v })); assert.equal(a.c(N).mag.intento, 'riutilizzo');
  const b = await scheda(core), unita = a.amb.ses.unita; a.amb.ses.unita = async x => { a.amb.ses.unita = unita; await b.op('modifica', N, { ...DATI, scadenzaRiconsegna: '2027-01-22T18:00' }); return unita(x); }; await conflitto(a.op('intento', N, { intento: 'riconsegna' })); await a.mem.sync(); assert.deepEqual([a.c(N).mag.intento, a.c(N).scadenzaRiconsegna], ['riutilizzo', '2027-01-22T18:00']);
});
test('due schede sullo stesso ordine: un solo container collegato', async () => {
  const core = memCore(), a = await scheda(core), M = num(2); a.S.trips.push(export1(1)); await pronto(a, N); await pronto(a, M); await a.salva(); const b = await scheda(core); const r = await Promise.allSettled([a.op('riserva', N, { uid: 'u-1' }), b.op('riserva', M, { uid: 'u-1' })]); assert.equal(r.filter(x => x.status === 'fulfilled').length, 1);
  const c = await scheda(core); assert.equal(saldo(c.list(), c.S).riservati, 1); assert.equal(saldo(c.list(), c.S).disponibili, 1);
});
test('guasto in scrittura: viaggi e container restano entrambi com’erano', async () => {
  const core = memCore(), s = await scheda(core); s.S.trips.push(export1(1)); await pronto(s, N); await s.salva(); const prima = JSON.stringify([...core.m]), S0 = JSON.stringify(s.S.trips), tx = core.tx; core.tx = async (k, f) => { await tx(k, c => { f(c); throw new Error('disco pieno'); }); };
  await assert.rejects(s.op('riserva', N, { uid: 'u-1' }), /disco pieno/); core.tx = tx; assert.equal(JSON.stringify([...core.m]), prima); assert.equal(JSON.stringify(s.S.trips), S0);
  const S = nuovoS(); S.trips.push(export1(1)); S.locks.V0001 = 'D1'; const z = JSON.stringify(S), f = applica(S, { elimina: ['u-1'], aggiungi: [export1(7)], seq: 9 }); assert.equal(S.trips[0].id, 'V0007'); f(); assert.equal(JSON.stringify(S), z);
});
test('riapertura, backup, rollback, esportazione e importazione: nessun duplicato e nessuna prenotazione vecchia riesumata', async () => {
  const core = memCore(), s = await scheda(core); s.S.trips.push(export1(1)); await pronto(s, N); await s.op('riserva', N, { uid: 'u-1' }); const expS = sanitize(JSON.parse(JSON.stringify(snapshot(s.S)))), expM = s.mem.exportJSON(); await backup(core, null, 'prova');
  let r = await scheda(core); assert.deepEqual([categoria(r.c(N), r.S), r.S.trips[0].mag64.ritiroPrima], ['riservati', 'DEP']);
  await s.op('intento', N, { intento: 'riconsegna', conferma: true }); await s.op('riconsegna', N, ORA); await rollback(core, (await elencaBackup(core)).at(-1).i); r = await scheda(core);
  assert.equal(attivi(r.S, N).length, 1); assert.equal(r.c(N).mag.intento, 'riconsegna', 'la memoria non torna indietro'); assert.equal(prenotato(r.c(N), r.S).uid, 'u-1');
  const m = await scheda(memCore()); await m.mem.importJSON(s.mem.exportJSON()); await m.mem.importJSON(expM); assert.equal(versione(m.c(N)), versione(s.c(N)), 'una copia più vecchia non prevale'); for (const o of JSON.parse(expM).obs) m.mem.obs.push({ ...o, id: 'M9' + o.id.slice(1) }); assert.equal(versione(m.c(N)), versione(s.c(N)), 'nemmeno con altri identificativi');
  const prima = new Set(s.S.trips.filter(t => t.uid !== 'u-1').map(t => t.uid)); s.S.trips = s.S.trips.filter(t => t.uid !== 'u-1'); ripristina(s.S, expS); assert.deepEqual(filtraImportati(s.S, prima, s.list()), ['V0001']); assert.equal(attivi(s.S, N).length, 1); assert.equal(s.S.trips.find(t => t.uid === 'u-1').ritiro, 'DEP'); assert.deepEqual(anomalie(s.list(), s.S), []);
});
test('anomalie segnalate e risolte solo con conferma', async () => {
  const s = await scheda(memCore()); s.S.trips.push(export1(1)); await pronto(s, N); await s.op('riserva', N, { uid: 'u-1' }); s.S.trips.push(export1(3, { container: N, mag64: { ciclo: s.c(N).mag.ciclo, tipo: 'riutilizzo', magazzino: 'MAG', ritiroPrima: 'DEP' }, ritiro: 'MAG' })); const a = anomalie(s.list(), s.S); assert.deepEqual(a.map(x => x.uid), ['u-3']); await assert.rejects(s.op('risolvi', N, { uid: 'u-3' }), e => e.conferma); await s.op('risolvi', N, { uid: 'u-3', conferma: true }); assert.deepEqual(anomalie(s.list(), s.S), []); assert.equal(prenotato(s.c(N), s.S).uid, 'u-1');
  s.S.trips[0].formato = '20'; assert.match(anomalie(s.list(), s.S)[0].motivo, /non è più compatibile/);
});
test('compatibilità futura D1 (spento): righe → stato senza perdere permanenza, prenotazione e autorizzazione', async () => {
  const s = await scheda(memCore()); s.S.trips.push(export1(1)); await pronto(s, N); await s.op('riserva', N, { uid: 'u-1' }); const righe = Object.values(entita(snapshot(s.S), s.mem.obs)).map(r => ({ ...JSON.parse(JSON.stringify(r)), rev: 1 })), { snap, obs } = righeASnap(righe);
  assert.deepEqual(snap.trips[0].mag64, s.S.trips[0].mag64); assert.deepEqual(testa(obs, N), JSON.parse(JSON.stringify(s.c(N)))); assert.equal(prenotato(testa(obs, N), snap).uid, 'u-1');
});
test('V6.4.1 fattibilità: conta l’arrivo reale alle tappe, non la partenza', async () => {
  const s = await scheda(memCore()); s.S.trips.push(export1(1)); await pronto(s, N); const G = '2027-01-11T', nave = (cutoff, apertura = '2027-01-01T00:00') => ({ navi: { BK1: { apertura, cutoff } } }), conLoc = (id, p) => ({ env: makeEnv(LOC.map(l => (l.id === id ? { ...l, ...p } : l)), TT) });
  const V = (x = {}, c = {}, t = {}) => { const r = valutaRiuso({ ...s.c(N), ...c }, { ...s.S.trips[0], ...t }, s.S, { ...s.x(), ...x }); return [r.blocchi.join(' | '), r.avvisi.join(' | ')]; }, blocca = (r, re) => { assert.match(r[0], re); }, avvisa = (r, re) => { assert.equal(r[0], ''); assert.match(r[1], re); };
  // partenza 09:00 + 40 percorrenza + 60 carico + 40 porto = 11:20
  assert.deepEqual(V(), ['', '']); blocca(V(nave(G + '09:10')), /oltre il cut-off \(09:10\)/); blocca(V(nave(G + '11:19')), /oltre il cut-off/); assert.deepEqual(V(nave(G + '11:20')), ['', '']); blocca(V({ navi: {} }, {}, { accettazione: { cutoff: G + '09:10', apertura: G + '08:00' } }), /oltre il cut-off/);
  blocca(V({ navi: { BK1: { apertura: '2027-01-01T00:00' } } }, {}, { accettazione: { cutoff: G + '09:10' } }), /oltre il cut-off/); blocca(V({ ...nave(G + '12:30'), cfg: { ...DEFAULTS, serviceDiretto: 180 } }), /oltre il cut-off/);
  // finestra di accettazione
  blocca(V(nave(G + '20:00', G + '13:21')), /prima dell’apertura accettazione \(13:21\)/); assert.deepEqual(V(nave(G + '20:00', G + '13:20')), ['', '']); blocca(V(nave(G + '08:00', G + '10:00')), /accettazione non valida/); blocca(V(nave('domani')), /non leggibile/); avvisa(V({ navi: {} }), /cut-off della nave non noto.*apertura accettazione non nota/); avvisa(V(nave(null)), /cut-off della nave non noto/);
  // terminal, cliente e magazzino: chiusure all’arrivo e al termine
  for (const [p, re] of [[{ orari: { '*': [[480, 660]] } }, /fuori orario/], [{ orari: { '*': [[480, 1080]] }, chiusure: [{ data: '2027-01-11', motivo: 'sciopero' }] }, /sciopero/], [{ orari: { 0: [], '*': [[480, 1080]] } }, /chiuso il giorno lun/], [{ orari: { '*': [[480, 1080]] }, ultimoIngresso: { '*': 675 } }, /ultimo ingresso/], [{ orari: { '*': [[480, 670], [700, 1080]] } }, /pausa/]]) blocca(V(conLoc('NA', p)), re);
  blocca(V(conLoc('CLI', { orari: { '*': [[600, 1080]] } })), /destinazione: Cliente: fuori orario/); blocca(V(conLoc('MAG', { orari: { '*': [[600, 1080]] } })), /ritiro: Magazzino: fuori orario/); avvisa(V(conLoc('CLI', { orari: { '*': [[480, 630]] } })), /Cliente fino alle 10:40: fuori orario/);
  const porto = { porto: 'NA', ingresso: 20, uscita: 20 }; avvisa(V({ ...conLoc('NA', { ...porto, orari: { '*': [[480, 700]] } }) }), /Porto NA fino alle 12:00: fuori orario/); avvisa(V({ ...conLoc('NA', porto), ...nave(G + '11:30') }), /completata alle 12:00, dopo il cut-off/);
  avvisa(V(conLoc('NA', { orari: undefined })), /orari di Porto NA non disponibili/); avvisa(V(conLoc('NA', { orari: { 1: [[480, 1080]] } })), /orari di Porto NA non disponibili/);
  // scadenze del container, percorrenza ignota, tempo già trascorso
  blocca(V({}, { scadenzaRiconsegna: G + '11:19' }), /arrivo a Porto NA alle 11:20 oltre la scadenza \(riconsegna\)/); assert.deepEqual(V({}, { scadenzaRiconsegna: G + '11:20' }), ['', '']); blocca(V({}, { scadenzaPortuale: G + '10:00' }), /scadenza portuale/); avvisa(V(conLoc('NA', porto), { scadenzaRiconsegna: G + '11:30' }), /completata oltre la scadenza/); avvisa(V({}, { scadenzaRiconsegna: '' }), /scadenza di riconsegna non nota/);
  const ignota = structuredClone(TT); delete ignota.CLI.NA; delete ignota.NA.CLI; avvisa(V({ env: makeEnv(LOC, ignota) }), /percorrenza non definita.*non verificabili/); blocca(V({ env: makeEnv(LOC, ignota), ...nave(G + '08:59') }), /partenza oltre/); avvisa(V({ now: Date.parse('2027-01-12T00:00Z') }), /già trascorso/); blocca(V({ now: Date.parse('2027-01-12T00:00Z'), ...nave(G + '20:00') }), /già scaduto/);
  blocca(V({ cfg: { ...DEFAULTS, divieti: [{ data: '2027-01-11', da: '10:00', a: '14:00' }] } }), /divieto di circolazione/);
});
test('V6.4.1: la prenotazione impossibile non si conferma nemmeno forzando; quella ignota solo con conferma; mai più permissiva del pianificatore', async () => {
  const nave = cutoff => ({ navi: { BK1: { apertura: '2027-01-01T00:00', cutoff } } }), s = await scheda(memCore(), nave('2027-01-11T09:10')); s.S.trips.push(export1(1)); await pronto(s, N); await ko(s.op('riserva', N, { uid: 'u-1', conferma: true }), /oltre il cut-off/); assert.equal(s.S.trips[0].container, undefined); assert.equal(suggerimenti(s.c(N), s.S, s.x()).ok.length, 0);
  const u = await scheda(memCore(), { navi: {} }); u.S.trips.push(export1(1)); await pronto(u, N); await assert.rejects(u.op('riserva', N, { uid: 'u-1' }), e => e.conferma && /cut-off/.test(e.message)); await u.op('riserva', N, { uid: 'u-1', conferma: true }); assert.equal(u.S.trips[0].container, N); assert.equal(u.S.trips[0].accettazione, undefined, 'nessun cut-off copiato nel viaggio');
  const R = rng(641); let si = 0, nn = 0; for (let i = 0; i < 400; i++) { const G = '2027-01-1' + (1 + i % 5), h = n => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'), cut = 480 + Math.floor(R() * 600), ap = 300 + Math.floor(R() * 500), da = 360 + Math.floor(R() * 300), acc = { apertura: G + 'T' + h(Math.min(ap, cut)), cutoff: G + 'T' + h(cut) }, env = makeEnv(LOC.map(l => (l.id === 'NA' ? { ...l, orari: { '*': [[da, da + 240 + Math.floor(R() * 300)]] } } : l)), TT);
    const t = export1(1, { data: G, ora: h(420 + Math.floor(R() * 300)) }), r = valutaRiuso(s.c(N), t, { trips: [t], locks: {} }, { ...s.x(), env, navi: { BK1: acc } }), P = planTrips([{ ...t, ...r.patch, accettazione: acc }], [{ id: 'X', nome: 'X', base: 'MAG', formati: ['40'], compagnie: [] }], env, DEFAULTS); assert.equal(!r.blocchi.length, !P.unassigned.length, r.blocchi.join() + ' / ' + P.unassigned.map(z => z.reason).join()); r.blocchi.length ? nn++ : si++; }
  assert.ok(si > 50 && nn > 50, `${si}/${nn}`);
});
test('V6.4.1 riconsegna: chiusura all’arrivo o al termine, orari ignoti e scadenza sull’arrivo', async () => {
  const s = await scheda(memCore()); await pronto(s, N); await s.op('intento', N, { intento: 'riconsegna' }); const V = (a, c = {}, p = {}) => valutaRiconsegna({ ...s.c(N), ...c }, { ...ORA, ...a }, s.S, { ...s.x(), env: makeEnv(LOC.map(l => (l.id === 'DEP' ? { ...l, ...p } : l)), TT) });
  assert.deepEqual([V({}).blocchi, V({}).avvisi], [[], []]); assert.match(V({ ora: '17:30' }).blocchi.join(), /fuori orario/); assert.match(V({ ora: '07:00' }).blocchi.join(), /fuori orario/); assert.match(V({}, {}, { chiusure: [{ data: ORA.data }] }).blocchi.join(), /chiusura/); assert.match(V({}, {}, { orari: undefined }).avvisi.join(), /orari di Deposito vuoti non disponibili/); assert.match(V({}, { scadenzaRiconsegna: ORA.data + 'T10:39' }).avvisi.join(), /arrivo a Deposito vuoti alle 10:40 oltre la scadenza/); assert.match(V({ data: '2027-01-02' }).avvisi.join(), /già trascorso/);
});
test('V6.4.2 sgancio: tappa cliente distinta dal futuro viaggio al porto, senza inventare riconsegne', async () => {
  const s = await scheda(memCore()), G = '2027-01-11T', nave = cutoff => ({ navi: { BK1: { apertura: '2027-01-01T00:00', cutoff } } }); s.S.trips.push(export1(1, { tipo: 'sgancio', riconsegna: '' })); await pronto(s, N); const V = (x = {}, c = {}, t = {}) => valutaRiuso({ ...s.c(N), ...c }, { ...s.S.trips[0], ...t }, s.S, { ...s.x(), ...x }), B = r => r.blocchi.join(' | '), A = r => r.avvisi.join(' | ');
  // caso segnalato: 09:00 + 40 + 15 di sgancio = 09:55, scadenza 09:10
  assert.match(B(V({}, { scadenzaRiconsegna: G + '09:10' })), /scadenza \(riconsegna\) non rispettabile: sgancio terminato alle 09:55/); assert.match(B(V({}, { scadenzaPortuale: G + '09:54' })), /scadenza portuale/); assert.match(B(V(nave(G + '09:54'))), /cut-off della nave non rispettabile/);
  for (const t of [{}, { riconsegna: 'NA' }]) { const r = V({}, {}, t); assert.equal(B(r), ''); assert.match(A(r), t.riconsegna ? /viaggio futuro verso Porto NA da programmare; arrivo, orari e cut-off non verificati/ : /viaggio futuro senza terminal indicato, da programmare/); assert.equal(r.patch.riconsegna, undefined); }
  // terminal noto: minimo teorico 09:55 + 40 = 10:35; senza terminal resta solo da verificare
  assert.match(B(V(nave(G + '10:34'), {}, { riconsegna: 'NA' })), /arrivo a Porto NA non prima delle 10:35/); assert.equal(B(V(nave(G + '10:35'), {}, { riconsegna: 'NA' })), ''); assert.equal(B(V(nave(G + '10:34'))), ''); assert.match(A(V({ navi: {} })), /cut-off della nave non noto/);
  // l'apertura dell'accettazione riguarda il porto, non lo sgancio; la chiusura del cliente sì
  assert.equal(B(V({ navi: { BK1: { apertura: '2027-01-13T08:00', cutoff: '2027-01-14T18:00' } } })), ''); const cli = o => ({ env: makeEnv(LOC.map(l => (l.id === 'CLI' ? { ...l, orari: { '*': [o] } } : l)), TT) }); assert.match(B(V(cli([600, 1080]))), /Cliente: fuori orario/); assert.match(A(V(cli([480, 585]))), /Cliente fino alle 09:55/); const ig = structuredClone(TT); delete ig.MAG.CLI; delete ig.CLI.MAG; assert.match(A(V({ env: makeEnv(LOC, ig) })), /viaggio futuro.*percorrenza non definita/);
  assert.match(B(V(nave(G + '09:10'), {}, { tipo: 'diretto', riconsegna: 'NA' })), /riconsegna oltre il cut-off/, 'il diretto resta bloccato');
  await assert.rejects(s.op('riserva', N, { uid: 'u-1' }), e => e.conferma && /viaggio futuro/.test(e.message)); await s.op('riserva', N, { uid: 'u-1', conferma: true }); const t = s.S.trips[0]; assert.deepEqual([t.riconsegna, t.tipo], ['', 'sgancio']);
  // completamento: container dal cliente, non riconsegnato; scadenza ancora attiva; recupero senza terminal inventato
  const prima = s.c(N); t.esec = 'completato'; const f = JSON.parse(JSON.stringify(chiudiConViaggio(prima, t))); assert.deepEqual([f.stato, f.direzione, f.sganciatoPresso, f.riconsegnaA, f.mag.fase], ['sganciato_cliente', 'export', 'CLI', undefined, 'uscito']); assert.deepEqual(normContainer(f).errori, []); assert.equal(risk({ ...f, scadenzaRiconsegna: '2020-01-01T00:00' }, 3e7).level, 'bad'); assert.equal(recoveries([f], 0).length, 1); assert.equal(categoria(f, s.S), 'usciti');
  const r = recoveryTrip(f, 9, { data: '2027-01-12', ora: '09:00' }); assert.deepEqual([r.operazione, r.ritiro, r.riconsegna, r.booking], ['carico', 'CLI', undefined, 'BK1']); assert.equal(chiudiConViaggio(prima, { ...t, riconsegna: 'NA' }).riconsegnaA, 'NA');
  const g = riapriConViaggio(f, t); assert.deepEqual([g.stato, g.direzione, g.riconsegnaA, g.sganciatoPresso, g.posizione, g.mag.fase, g.mag.booking], ['vuoto_disponibile', 'import', 'DEP', undefined, undefined, 'vuoto', undefined]); assert.equal(riapriConViaggio({ ...f, stato: 'riconsegnato' }, t), null, 'recupero già concluso: non si riapre'); const { riconsegnaA, ...senza } = prima; assert.equal(riapriConViaggio(JSON.parse(JSON.stringify(chiudiConViaggio(senza, { ...t, riconsegna: 'NA' }))), t).riconsegnaA, undefined);
  assert.equal(chiudiConViaggio(prima, { ...t, tipo: 'diretto', riconsegna: 'NA' }).stato, 'riconsegnato');
});
test('dati legacy: container senza magazzino invariati; prenotato: modificabile solo la scadenza', async () => {
  const s = await scheda(memCore()), leg = { id: N, numero: N, compagnia: 'MSC', formato: '40', direzione: 'import', pienoVuoto: 'vuoto', stato: 'vuoto_da_riconsegnare', posizione: 'CLI', sganciatoPresso: 'CLI', storico: [] }; await s.mem.setCatalog('container', 'cid', leg, 'reale'); assert.equal(categoria(s.c(N), s.S), null); assert.equal(recoveries(s.list(), 0).length, 1); assert.deepEqual(anomalie(s.list(), s.S), []); assert.equal(saldo(s.list(), s.S).presenti, 0);
  const n = num(4); s.S.trips.push(export1(1)); await pronto(s, n); await s.op('riserva', n, { uid: 'u-1' }); await ko(s.op('modifica', n, { ...DATI, formato: '20' }), /solo la scadenza/); await s.op('modifica', n, { ...DATI, scadenzaRiconsegna: '2027-01-21T18:00' }); assert.equal(s.c(n).scadenzaRiconsegna, '2027-01-21T18:00');
});
test('risparmio solo se misurabile; priorità alla scadenza', async () => {
  const s = await scheda(memCore()); s.S.trips.push(export1(1), export1(2, { ora: '11:00' })); await pronto(s, N); const c = s.c(N), t = s.S.trips[0], x = s.x();
  assert.deepEqual(risparmio(c, t, x), { minuti: 40, km: null, costo: null }); const r = risparmio(c, t, { ...x, km: () => 30, costi: { consumoVuoto: 25, prezzoGasolio: 1.6 } }); assert.equal(r.km, 30); assert.ok(Math.abs(r.costo - 12) < 1e-9); assert.deepEqual(risparmio({ ...c, riconsegnaA: undefined }, t, x), { minuti: null, km: null, costo: null });
  assert.equal(suggerimenti(c, s.S, x).ok.length, 2); assert.equal(s.S.trips[0].container, undefined, 'nessuna assegnazione automatica'); const now = Date.parse('2027-01-10T00:00Z') / 6e4, L = [{ numero: 'A' }, { numero: 'B', scadenzaRiconsegna: '2027-01-15T00:00' }, { numero: 'C', scadenzaRiconsegna: '2027-01-11T00:00' }]; assert.deepEqual(ordina(L, now).map(q => q.numero), ['C', 'B', 'A']);
});
test('SIMULAZIONE: 200 scenari, 25 autisti, due schede concorrenti, sempre un solo viaggio attivo per container', { timeout: 180000 }, async () => {
  const cont = { ok: 0, rifiutate: 0, riservati: 0, riconsegne: 0, usciti: 0, assegnati: 0 };
  for (let sc = 0; sc < 200; sc++) {
    const R = rng(6400 + sc), core = memCore(), navi = { ...NAVI }, a = await scheda(core, { navi }), NN = Array.from({ length: 3 + sc % 4 }, (_, i) => num(1000 + sc * 10 + i)), nT = 3 + Math.floor(R() * 5), pick = L => L[Math.floor(R() * L.length)];
    for (let i = 1; i <= nT; i++) a.S.trips.push(export1(i, { compagnia: R() < 0.8 ? 'MSC' : 'MAERSK', formato: R() < 0.85 ? '40' : '20', data: '2027-01-' + (11 + i % 4), ora: '0' + (7 + i % 3) + ':00' })); for (const t of a.S.trips) if (R() < 0.3) navi[t.booking] = { apertura: '2027-01-01T00:00', cutoff: t.data + 'T' + t.ora.slice(0, 3) + '10' }; a.S.seq = nT + 1; await a.salva();
    for (const n of NN) await pronto(a, n, { ...DATI, st: R() < 0.8, condizioni: R() < 0.9 ? 'idoneo' : 'danneggiato' }); const b = await scheda(core, { navi });
    for (let k = 0; k < 8; k++) {
      const n = pick(NN), azione = s => { const c = s.c(n), o = pick(['intento', 'uscita', 'rilascia', ...Array(5).fill(c.mag.intento === 'riconsegna' ? 'riconsegna' : 'riserva')]); return s.op(o, n, { atteso: versione(c), conferma: true, uid: o === 'riserva' ? 'u-' + (1 + Math.floor(R() * nT)) : undefined, intento: pick(['riconsegna', 'riconsegna', 'riutilizzo']), ...ORA }); };
      for (const x of await Promise.allSettled([azione(a), azione(b)])) { if (x.status === 'fulfilled') cont.ok++; else { assert.ok(x.reason.mag, x.reason.stack); cont.rifiutate++; } }
    }
    await a.salva(); await b.salva(); const f = await scheda(core), L = f.list(), q = saldo(L, f.S); assert.equal(new Set(L.map(c => c.numero)).size, NN.length); assert.equal(q.presenti + q.usciti, NN.length, 'saldo'); assert.deepEqual(verifica(snapshot(f.S)), []); assert.deepEqual(anomalie(L, f.S), []); assert.equal(f.S.trips.filter(t => t.operazione === 'carico').length, nT, 'nessun ordine perso'); assert.equal(new Set(f.S.trips.map(t => t.uid)).size, f.S.trips.length);
    for (const c of L) { const at = attivi(f.S, c.numero); assert.ok(at.length <= 1); if (at[0]?.mag64.tipo === 'riutilizzo') assert.ok(c.streetTurn.riferimento && c.condizioni === 'idoneo' && at[0].compagnia === c.compagnia && at[0].formato === c.formato && normalizeTrip(at[0]).start + 140 <= normalizeTrip({ accettazione: navi[at[0].booking] }).acc.z, 'cut-off rispettato'); if (c.mag.pren && c.mag.fase === 'vuoto') assert.equal(at[0]?.uid, c.mag.pren.uid); }
    const P = planTrips(f.S.trips, f.S.drivers, makeEnv(f.S.locations, f.S.tt), DEFAULTS), ass = P.byDriver.flatMap(d => d.trips.map(t => t.container).filter(Boolean)); assert.equal(f.S.drivers.length, 25); assert.equal(new Set(ass).size, ass.length, 'nessun container su due autisti');
    cont.riservati += f.S.trips.filter(t => t.mag64?.tipo === 'riutilizzo').length; cont.riconsegne += f.S.trips.filter(t => t.mag64?.tipo === 'riconsegna').length; cont.usciti += q.usciti; cont.assegnati += ass.length;
  }
  assert.ok(cont.riservati > 50 && cont.riconsegne > 30 && cont.rifiutate > 100 && cont.assegnati > 50, JSON.stringify(cont)); console.log('200 scenari sintetici, 25 autisti:', JSON.stringify(cont));
});
