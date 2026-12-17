import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STATES, tripState, nextExec, execSeq, shiftDate, weekRange, hints, filterTrips, isDhTrip } from '../trips.js';
import { parseCsv } from '../resources.js';
const R = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const T = (o = {}) => ({ id: 'V1', cliente: 'X', data: '2026-12-22', ora: '08:00', operazione: 'scarico', tipo: 'diretto', ritiro: 'NA', destinazione: 'K', riconsegna: 'NA', ...o });

test('stati: 10 stati richiesti, con descrizione', () => {
  assert.deepEqual(STATES.map(s => s.t), ['Da ritirare', 'Pronto', 'In attesa di disponibilità', 'Da verificare', 'Programmato', 'In viaggio', 'Sganciato', 'Pronto da agganciare', 'Da riconsegnare', 'Completato']);
  assert.ok(STATES.every(s => s.i && s.d && s.c));
});
test('stato derivato: precedenza e distinzione prevista/confermata', () => {
  assert.equal(tripState(T(), {}), 'da_ritirare'); assert.equal(tripState(T({ operazione: 'carico' }), {}), 'pronto');
  assert.equal(tripState(T(), { assigned: true }), 'programmato');
  assert.equal(tripState(T(), { cont: {}, contWaiting: true, assigned: true }), 'attesa_disp');
  assert.equal(tripState(T(), { issues: ['x'], cont: {}, contWaiting: true }), 'da_verificare');
  assert.equal(tripState(T({ esec: 'in_viaggio' }), { issues: ['x'] }), 'in_viaggio');
  assert.equal(tripState(T(), { cont: {}, contWaiting: false, assigned: false }), 'da_ritirare');
});
test('avanzamento: diretto 2 passi, sgancio/aggancio 5 passi', () => {
  assert.deepEqual(execSeq(T()), ['in_viaggio', 'completato']); assert.equal(execSeq(T({ dh: true })).length, 5); assert.ok(isDhTrip(T({ tipo: 'sgancio' })));
  let t = T({ dh: true }); const seen = []; while (nextExec(t)) { t = { ...t, esec: nextExec(t) }; seen.push(t.esec); } assert.deepEqual(seen, ['in_viaggio', 'sganciato', 'pronto_agganciare', 'da_riconsegnare', 'completato']);
});
test('date: spostamento e settimana lun–dom', () => {
  assert.equal(shiftDate('2026-12-31', 1), '2027-01-01'); assert.equal(shiftDate('2026-03-01', -1), '2026-02-28');
  assert.deepEqual(weekRange('2026-12-17'), ['2026-12-14', '2026-12-20']); assert.deepEqual(weekRange('2026-12-20'), ['2026-12-14', '2026-12-20']);
});
test('combinazioni evidenziate: dh stesso cliente, catena, Napoli↔Salerno, disponibilità successiva, urgenza, rischio', () => {
  const a = T({ id: 'A', dh: true }), b = T({ id: 'B', dh: true }), c = T({ id: 'C', ritiro: 'NA', riconsegna: 'SA' }), d = T({ id: 'D', ritiro: 'SA', riconsegna: 'NA' });
  const all = [a, b, c, d], portOf = id => ({ NA: 'NA', SA: 'SA' })[id];
  assert.ok(hints(a, all, { portOf }).some(h => h.k === 'dh'));
  assert.ok(hints(c, all, { portOf }).some(h => h.k === 'catena')); assert.ok(hints(c, all, { portOf }).some(h => h.k === 'na_sa'));
  assert.ok(hints(a, all, { portOf, cont: { dispPrevista: '2026-12-24T08:00' } }).some(h => h.k === 'disp'));
  const now = Date.parse('2026-12-22T00:00:00Z'); assert.ok(hints(a, all, { portOf, now, nave: { cutoff: '2026-12-22T12:00' } }).some(h => h.k === 'urg'));
  assert.ok(!hints(a, all, { portOf, now, nave: { cutoff: '2026-12-30T12:00' } }).some(h => h.k === 'urg')); assert.ok(hints(a, all, { atRisk: true }).some(h => h.k === 'rischio'));
  assert.ok(!hints(T({ id: 'Z', data: '2026-12-23' }), all, { portOf }).some(h => h.k === 'dh'));
});
test('filtri e ricerca', () => {
  const L = [T({ id: 'A', cliente: 'De Matteis', booking: 'BK1' }), T({ id: 'B', cliente: 'Rossi', data: '2026-12-23' })], sf = t => (t.id === 'A' ? 'pronto' : 'da_ritirare');
  const F = o => filterTrips(L, { stateFn: sf, hintFn: () => [], drvFn: () => null, ...o }).map(t => t.id);
  assert.deepEqual(F({ q: 'bk1' }), ['A']); assert.deepEqual(F({ from: '2026-12-23', to: '2026-12-23' }), ['B']); assert.deepEqual(F({ state: 'pronto' }), ['A']); assert.deepEqual(F({ qf: 'senza_autista' }), ['A', 'B']);
});
test('importazione: separatore tabulazione (incolla da Excel), ; e ,', () => {
  assert.equal(parseCsv('cliente\tcompagnia\nA\tB').rows[0].compagnia, 'B'); assert.equal(parseCsv('cliente;compagnia\nA;B').rows[0].cliente, 'A'); assert.equal(parseCsv('cliente,compagnia\nA,B').rows[0].cliente, 'A');
});
test('UI V3.4: funzioni richieste presenti nel codice, nessun demo', () => {
  const app = R('app.js'), sw = R('sw.js');
  for (const k of ['Salva e inserisci altro', 'Importa viaggi', 'Nuovo viaggio', 'Genera programmazione', 'Selezione multipla', 'Modifica rapida', 'Duplica', 'Sposta', 'Giorno', 'Settimana', 'Ricerca istantanea', 'Filtri rapidi']) assert.ok(app.includes(k), k);
  assert.match(app, /xlsx\?\|pdf/); assert.match(sw, /trips\.js/); assert.doesNotMatch(app, /modalità demo/i);
  assert.match(app, /isDH\(f\.cliente\)/); assert.match(app, /esec !== 'completato'/);
});
