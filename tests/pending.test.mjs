import test from 'node:test';
import assert from 'node:assert/strict';
import { pendingContainer, containerPhase, numberGate, associateContainer, tripStateP as tripState, withoutPendingGaps } from '../pending.js';
import { tripGaps } from '../v36.js';

const T = (o = {}) => ({ id: 'V1', operazione: 'scarico', formato: '40', data: '2027-01-05', ...o });

test('senza numero: DA RITIRARE automatico per IMPORT e EXPORT, mai un numero inventato', () => {
  for (const op of ['scarico', 'carico']) { const t = T({ operazione: op }); assert.ok(pendingContainer(t)); assert.equal(tripState(t, { pending: true }), 'da_ritirare'); assert.equal(containerPhase(t).t, 'DA RITIRARE'); assert.equal(t.container, undefined); }
  assert.equal(tripState(T({ operazione: 'carico' }), { pending: true, assigned: true }), 'programmato');
  assert.equal(tripState(T({ operazione: 'carico' }), { pending: true, issues: ['x'] }), 'da_verificare');
});
test('tratte IMPORT/EXPORT programmabili senza numero: nessuna lacuna bloccante per il container', () => {
  const g = withoutPendingGaps(tripGaps([T({ id: 'i' }), T({ id: 'e', operazione: 'carico', booking: 'B', accettazione: { cutoff: 'x' } })], {}));
  assert.deepEqual(g, []);
});
test('fasi: programmato, da ritirare, ritirato, riconsegnato', () => {
  assert.equal(containerPhase(T({ container: 'CSQU3054383' })).k, 'programmato');
  assert.equal(containerPhase(T({ container: 'CSQU3054383', esec: 'in_viaggio' })).k, 'ritirato');
  assert.equal(containerPhase(T({ container: 'CSQU3054383', esec: 'completato' })).k, 'riconsegnato');
});
test('gate: IMPORT bloccato dal ritiro; EXPORT può ritirare il vuoto ma non proseguire', () => {
  assert.match(numberGate(T(), 'in_viaggio'), /obbligatorio/);
  assert.equal(numberGate(T({ operazione: 'carico' }), 'in_viaggio'), null);
  assert.match(numberGate(T({ operazione: 'carico' }), 'completato'), /obbligatorio/);
  assert.equal(numberGate(T({ container: 'CSQU3054383' }), 'in_viaggio'), null);
  assert.equal(numberGate(T({ recupero: true }), 'in_viaggio'), null);
});
test('associazione successiva: stesso viaggio, validazione ISO 6346, niente duplicati', () => {
  const L = [T({ id: 'A' }), T({ id: 'B' })];
  assert.match(associateContainer(L, 'A', 'ABCD1234567').error, /controllo|formato/);
  assert.equal(associateContainer(L, 'A', 'csqu 305438-3').numero, 'CSQU3054383');
  assert.equal(L.length, 2); assert.equal(L[0].container, 'CSQU3054383'); assert.equal(L[0].id, 'A');
  assert.match(associateContainer(L, 'B', 'CSQU3054383').error, /già nel viaggio A/);
  assert.match(associateContainer(L, 'Z', 'CSQU3054383').error, /non trovato/);
  assert.match(associateContainer(L, 'B', 'CSQU3054383', { byNum: {} }).error, /già/);
  const k = [T({ id: 'C' })]; assert.match(associateContainer(k, 'C', 'CSQU3054383', { byNum: { CSQU3054383: { formato: '20' } } }).error, /formato 20/);
});
