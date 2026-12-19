import test from 'node:test';
import assert from 'node:assert/strict';
import { isoToIt, itToIso, parseHm, modeOf, stepsOf, isDirty, check, newSite, structNames, MODES, recoveryRoles, siteMismatch, reconcile, verifiche } from '../v47.js';
import { roles } from '../flow.js';
const L = [
  { id: 'P1', nome: 'Porto di Salerno', tipo: 'porto', porto: 'SA' }, { id: 'P2', nome: 'Porto di Napoli', tipo: 'porto', porto: 'NA' },
  { id: 'T1', nome: 'SCT Salerno', tipo: 'terminal', porto: 'SA' }, { id: 'D1', nome: 'Deposito Nord', tipo: 'deposito', porto: 'SA' },
  { id: 'C1', nome: 'Alfa — Nola', tipo: 'cliente', cliente: 'Alfa', citta: 'Nola' },
];
const base = (o = {}) => ({ operazione: 'scarico', mode: 'diretto', cliente: 'Alfa', destinazione: 'C1', dataIt: '05/01/2027', ora: '14:30', compagnia: 'MSC', formato: '40', ritiro: 'T1', riconsegna: 'D1', prov: {}, ...o });
const run = (f, extra = {}) => check(f, { locations: L, containers: [], today: '2027-01-01', ...extra });

test('V4.7-1: date italiane gg/mm/aaaa e orario 24 ore, nessun AM/PM', () => {
  assert.equal(isoToIt('2026-12-19'), '19/12/2026'); assert.equal(isoToIt(''), '');
  assert.equal(itToIso('5/1/2027'), '2027-01-05'); assert.equal(itToIso('05.01.2027'), '2027-01-05');
  for (const bad of ['31/02/2027', '2027-01-05', '1/1/27', '12/13/2027', '', null]) assert.equal(itToIso(bad), null, String(bad));
  assert.equal(parseHm('7:05'), '07:05'); assert.equal(parseHm('23.59'), '23:59');
  for (const bad of ['24:00', '8:00 PM', '12:60', '8', '', 'ab:cd']) assert.equal(parseHm(bad), null, bad);
});
test('V4.7-2: modalità e passi: aggancio parte dal container, gli altri flussi dal cliente', () => {
  assert.deepEqual(MODES.map(m => m[0]), ['diretto', 'dh', 'sgancio', 'aggancio']);
  assert.equal(modeOf({ tipo: 'sgancio' }), 'sgancio'); assert.equal(modeOf({ dh: 'on' }), 'dh'); assert.equal(modeOf({}), 'diretto');
  assert.deepEqual(stepsOf({ mode: 'aggancio' }).map(s => s[0]), ['modo', 'container', 'quando', 'riepilogo']);
  assert.deepEqual(stepsOf({ mode: 'dh' }).map(s => s[0]), ['modo', 'cliente', 'quando', 'container', 'terminal', 'riepilogo']);
});
test('V4.7-3: nessun porto, terminal o deposito può essere cliente o stabilimento', () => {
  for (const n of ['Porto di Salerno', 'sct  salerno', 'DEPOSITO NORD']) assert.match(run(base({ cliente: n })).errors.join(), /non può essere un cliente/, n);
  assert.match(run(base({ destinazione: 'P1' })).errors.join(), /non è uno stabilimento cliente/);
  assert.match(run(base({ destinazione: 'T1' })).errors.join(), /non è uno stabilimento cliente/);
  assert.ok(structNames(L).has('PORTO DI NAPOLI')); assert.equal(structNames(L).has('ALFA — NOLA'), false);
});
test('V4.7-4: nessun valore assegnato d’ufficio: i campi vuoti sono mancanti', () => {
  const C = run({ prov: {} });
  for (const k of ['operazione', 'cliente', 'destinazione', 'compagnia', 'formato', 'ritiro', 'riconsegna', 'data', 'ora']) assert.equal(C.rows.find(r => r.k === k)?.st, 'mancante', k);
  assert.equal(C.complete, false); assert.deepEqual([...C.missing].sort(), ['cliente', 'container', 'modo', 'quando', 'terminal']);
});
test('V4.7-5: dati confermati, suggeriti, mancanti e facoltativi sono distinti', () => {
  const C = run(base({ prov: { ora: 'suggerito', ritiro: 'suggerito' }, riconsegna: '' }));
  const st = k => C.rows.find(r => r.k === k).st;
  assert.equal(st('cliente'), 'confermato'); assert.equal(st('ora'), 'suggerito'); assert.equal(st('ritiro'), 'suggerito'); assert.equal(st('riconsegna'), 'mancante');
  assert.equal(st('booking'), 'non indicato'); assert.equal(st('sigillo'), 'non indicato'); assert.equal(C.iso, '2027-01-05'); assert.equal(C.hm, '14:30');
});
test('V4.7-6: controlli coerenti con la tipologia: sgancio senza riconsegna ok, diretto no', () => {
  assert.equal(run(base({ mode: 'sgancio', riconsegna: '' })).complete, true);
  assert.equal(run(base({ mode: 'diretto', riconsegna: '' })).complete, false);
  assert.equal(run(base({ mode: 'dh', riconsegna: '' })).complete, false);
  assert.equal(run(base()).complete, true);
  assert.match(run(base({ ritiro: 'C1' })).errors.join(), /non ammessa/); assert.match(run(base({ riconsegna: 'C1' })).errors.join(), /non ammessa/);
  assert.equal(roles({ operazione: 'carico', tipo: 'diretto' }).destinazione.k.join(), 'cliente');
});
test('V4.7-7: booking mancante in export è un avviso, container e sigillo sono validati', () => {
  assert.match(run(base({ operazione: 'carico' })).warnings.join(), /Booking mancante/); assert.equal(run(base()).warnings.some(w => /Booking/.test(w)), false);
  assert.match(run(base({ container: 'MSKU1234567' })).errors.join(), /Container/);
  assert.equal(run(base({ container: 'CSQU3054383' })).errors.length, 0);
  assert.match(run(base({ sigillo: '!!' })).errors.join(), /Sigillo/); assert.equal(run(base({ sigillo: 'AB123456' })).errors.length, 0);
});
test('V4.7-8: date e orari non validi sono bloccati, data passata è un avviso', () => {
  assert.match(run(base({ dataIt: '31/02/2027' })).errors.join(), /Data non valida/); assert.match(run(base({ ora: '8:00 PM' })).errors.join(), /Orario non valido/);
  assert.match(run(base({ dataIt: '01/01/2020' })).warnings.join(), /passato/);
});
test('V4.7-9: aggancio richiede un container sganciato presso un cliente e una riconsegna ammessa', () => {
  const c = { numero: 'CSQU3054383', compagnia: 'MSC', formato: '40', direzione: 'import', stato: 'sganciato_cliente', sganciatoPresso: 'C1', riconsegnaA: 'D1' };
  const ag = (o = {}, cs = [c]) => run({ mode: 'aggancio', cs: c.numero, dataIt: '05/01/2027', ora: '09:00', prov: {}, ...o }, { containers: cs });
  assert.equal(ag().complete, true); assert.equal(ag({ cs: '' }).complete, false);
  const senza = { ...c, riconsegnaA: '' };
  assert.match(ag({}, [senza]).errors.join(), /riconsegna/i); assert.match(ag({ riconsegna: 'C1' }, [senza]).errors.join(), /non è ammesso/); assert.equal(ag({ riconsegna: 'D1' }, [senza]).complete, true);
  assert.match(ag({}, [{ ...c, stato: 'disponibile_terminal' }]).errors.join(), /non risulta sganciato/);
  assert.match(ag({}, [{ ...c, sganciatoPresso: 'T1' }]).errors.join(), /stabilimento cliente/);
});
test('V4.7.1-1: aggancio EXPORT: la consegna è un porto/terminal, un deposito non è ammesso; IMPORT l’opposto non vale', () => {
  const ex = { numero: 'CSQU3054383', compagnia: 'MSC', formato: '40', direzione: 'export', stato: 'sganciato_cliente', sganciatoPresso: 'C1' };
  const ag = (c, o = {}) => run({ mode: 'aggancio', cs: c.numero, dataIt: '05/01/2027', ora: '09:00', prov: {}, ...o }, { containers: [c] });
  assert.equal(ag({ ...ex, riconsegnaA: 'T1' }).complete, true); assert.equal(ag({ ...ex, riconsegnaA: 'P1' }).complete, true);
  assert.match(ag({ ...ex, riconsegnaA: 'D1' }).errors.join(), /non è ammesso come consegna/);
  const im = { ...ex, direzione: 'import' }; assert.equal(ag({ ...im, riconsegnaA: 'D1' }).complete, true);
  assert.equal(recoveryRoles(ex).riconsegna.k.includes('deposito'), false); assert.equal(recoveryRoles(im).riconsegna.k.includes('deposito'), true); assert.equal(recoveryRoles(ex).ritiro.k.join(), 'cliente');
});
test('V4.7.1-2: incongruenza cliente/stabilimento bloccante', () => {
  assert.match(run(base({ cliente: 'Beta' })).errors.join(), /Incongruenza/); assert.equal(run(base({ cliente: ' alfa ' })).errors.length, 0);
  assert.equal(siteMismatch('Beta', L[4]), true); assert.equal(siteMismatch('Alfa', L[4]), false); assert.equal(siteMismatch('', L[4]), false); assert.equal(siteMismatch('x', L[0]), false);
});
test('V4.7.1-3: cambio operazione/modalità azzera solo i campi non coerenti', () => {
  const f = base({ operazione: 'scarico', booking: 'BK1', ritiro: 'T1', riconsegna: 'D1', prov: { ritiro: 'confermato', booking: 'confermato' } });
  let r = reconcile({ ...f, operazione: 'carico' }, L); assert.equal(r.form.ritiro, 'T1'); assert.equal(r.form.riconsegna, undefined); assert.deepEqual(r.cleared, ['Riconsegna']);
  r = reconcile({ ...f, operazione: 'carico', riconsegna: 'T1' }, L); assert.deepEqual(r.cleared, []); assert.equal(r.form.booking, 'BK1');
  r = reconcile({ ...f, operazione: 'scarico', ritiro: 'D1' }, L); assert.deepEqual(r.cleared, ['Ritiro', 'Booking']); assert.equal(r.form.prov.ritiro, undefined); assert.equal(r.form.booking, undefined);
  r = reconcile({ ...f, mode: 'sgancio' }, L); assert.equal(r.form.riconsegna, undefined, 'lo sgancio non ha riconsegna nel motore'); assert.ok(r.cleared.includes('Riconsegna'));
  r = reconcile({ ...f, mode: 'aggancio', cs: 'X' }, L); assert.deepEqual(r.cleared, ['Riconsegna']); r = reconcile({ ...f, cs: 'X' }, L); assert.ok(r.cleared.includes('Container sganciato') && !('cs' in r.form));
});
test('V4.7.1-4: «Non valutabile» in assenza di dati, mai esito positivo implicito', () => {
  const v = verifiche({ ritiro: 'T1', riconsegna: 'D1', operazione: 'carico', booking: 'BK' }, {}), st = k => v.find(x => x.k === k).st;
  assert.equal(st('tariffa'), 'nv'); assert.equal(st('percorrenza'), 'nv'); assert.equal(st('compat-ritiro'), 'nv'); assert.equal(st('compat-riconsegna'), 'nv'); assert.equal(st('nave'), 'nv'); assert.match(v[0].txt, /Non valutabile/);
  const w = verifiche({ ritiro: 'T1', operazione: 'scarico' }, { tariff: 120, travel: 35, compat: { ritiro: 'incompatibile' } }); assert.deepEqual(w.map(x => x.st), ['ok', 'ok', 'bad']);
  assert.equal(verifiche({ operazione: 'scarico' }, { tariff: 0 }).find(x => x.k === 'tariffa').st, 'ok');
});
test('V4.7-10: bozza: i valori suggeriti non contano, il lavoro dell’utente sì', () => {
  assert.equal(isDirty({}), false); assert.equal(isDirty({ dataIt: '19/12/2026', prov: { data: 'suggerito' }, operazione: 'carico', mode: 'dh' }), false);
  assert.equal(isDirty({ cliente: 'Alfa' }), true); assert.equal(isDirty({ dataIt: '19/12/2026', prov: { data: 'confermato' } }), true);
  assert.equal(isDirty({ ora: '08:00', prov: { ora: 'suggerito' } }), false); assert.equal(isDirty({ note: ' ' }), false);
});
test('V4.7-11: nuova sede cliente manuale: nome, id stabile, niente duplicati né strutture', () => {
  const r = newSite({ cliente: ' Beta  Srl ', citta: 'Caserta', indirizzo: 'Via X 1' }, L);
  assert.equal(r.site.tipo, 'cliente'); assert.equal(r.site.fonte, 'manuale'); assert.equal(r.site.cliente, 'Beta  Srl'.replace(/\s+/g, ' ')); assert.match(r.site.id, /^M:/); assert.match(r.site.nome, /Caserta/);
  assert.equal(newSite({ cliente: 'Beta Srl', citta: 'Caserta', indirizzo: 'Via X 1' }, [...L, r.site]).error, 'Stabilimento già presente.');
  assert.match(newSite({ cliente: 'Porto di Napoli' }, L).error, /non può essere un cliente/); assert.match(newSite({ cliente: ' ' }, L).error, /nome del cliente/);
  assert.equal(newSite({ cliente: 'Beta Srl', citta: 'Caserta', indirizzo: 'Via X 1' }, L).site.id, r.site.id);
});
test('V4.7.2-1: compenso negativo o non numerico è bloccato', () => {
  for (const v of ['-5', 'abc', '1e']) assert.match(run(base({ valore: v })).errors.join(), /Compenso non valido/, v);
  for (const v of ['', '0', '120.5']) assert.equal(run(base({ valore: v })).errors.length, 0, v);
});
test('V4.7.2-2: secondo aggancio dello stesso container bloccato; container già in viaggio aperto segnalato', () => {
  const c = { numero: 'CSQU3054383', compagnia: 'MSC', formato: '40', direzione: 'import', stato: 'sganciato_cliente', sganciatoPresso: 'C1', riconsegnaA: 'T1' };
  const ag = trips => run({ mode: 'aggancio', cs: c.numero, dataIt: '05/01/2027', ora: '09:00', prov: {} }, { containers: [c], trips });
  assert.equal(ag([]).complete, true); assert.match(ag([{ id: 'R0001', container: c.numero, recupero: true }]).errors.join(), /già nel viaggio R0001/);
  assert.equal(ag([{ id: 'V0001', container: c.numero }]).errors.length, 0, 'il viaggio di consegna precedente non blocca');
  assert.equal(ag([{ id: 'R0001', container: c.numero, recupero: true, esec: 'completato' }]).errors.length, 0);
  assert.match(run(base({ container: c.numero }), { trips: [{ id: 'V0003', container: c.numero }] }).warnings.join(), /già nel viaggio V0003/);
});
test('V4.7.3-1: percorrenza non valutabile se manca anche un solo tratto', () => {
  const f = { operazione: 'scarico' }, st = legs => verifiche(f, { legs }).find(x => x.k === 'percorrenza');
  const full = st([{ label: 'ritiro→cliente', min: 40 }, { label: 'cliente→riconsegna', min: 25 }]); assert.equal(full.st, 'ok'); assert.match(full.txt, /40 min.*25 min/);
  const part = st([{ label: 'ritiro→cliente', min: 40 }, { label: 'cliente→riconsegna', min: null }]); assert.equal(part.st, 'nv'); assert.match(part.txt, /cliente→riconsegna/); assert.doesNotMatch(part.txt, /ritiro→cliente,/);
  assert.equal(st([]).st, 'nv'); assert.equal(st([{ label: 'a→b', min: 0 }]).st, 'ok');
});
test('V4.7.3-2: nave mai positiva senza accettazione e cut-off', () => {
  const nv = nave => verifiche({ operazione: 'carico', booking: 'B' }, { nave }).find(x => x.k === 'nave');
  for (const [n, re] of [[null, /non associata/], [{ nave: 'X' }, /accettazione e cut-off mancanti/], [{ nave: 'X', cutoff: '2027-01-04T10:00' }, /apertura accettazione mancante/], [{ nave: 'X', apertura: '2027-01-03T08:00' }, /cut-off mancante/]]) { const r = nv(n); assert.equal(r.st, 'nv'); assert.match(r.txt, re); }
  assert.equal(nv({ nave: 'X', apertura: '2027-01-03T08:00', cutoff: '2027-01-04T10:00' }).st, 'ok');
});
