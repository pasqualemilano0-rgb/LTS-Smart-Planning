import test from 'node:test';
import assert from 'node:assert/strict';
import { isoToIt, itToIso, parseHm, modeOf, stepsOf, isDirty, check, newSite, structNames, MODES } from '../v47.js';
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
test('V4.7-9: aggancio richiede un container sganciato e una riconsegna ammessa', () => {
  const c = { numero: 'CSQU3054383', compagnia: 'MSC', formato: '40', riconsegnaA: 'D1' };
  assert.equal(run({ mode: 'aggancio', cs: c.numero, dataIt: '05/01/2027', ora: '09:00', prov: {} }, { containers: [c] }).complete, true);
  assert.equal(run({ mode: 'aggancio', dataIt: '05/01/2027', ora: '09:00', prov: {} }, { containers: [c] }).complete, false);
  const senza = { ...c, riconsegnaA: '' };
  assert.match(run({ mode: 'aggancio', cs: senza.numero, dataIt: '05/01/2027', ora: '09:00', prov: {} }, { containers: [senza] }).errors.join(), /riconsegna/i);
  assert.match(run({ mode: 'aggancio', cs: senza.numero, riconsegna: 'C1', dataIt: '05/01/2027', ora: '09:00', prov: {} }, { containers: [senza] }).errors.join(), /non è ammesso/);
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
