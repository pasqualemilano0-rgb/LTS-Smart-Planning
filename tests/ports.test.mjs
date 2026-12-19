import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REFERENCE_PORT, seedPorts, portsOf, terminalsOfPort, portPredicate, hoursOf, setHours } from '../ports.js';
import { isOpen } from '../terminals.js';

const base = () => [{ id: 'NA', nome: 'Porto di Napoli', tipo: 'porto', porto: 'NA' }, { id: 'SA', nome: 'Porto di Salerno', tipo: 'porto', porto: 'SA' }];
test('Napoli porto di riferimento; CONATECO e TFG associati, senza orari inventati', () => {
  const L = seedPorts(base()); assert.equal(REFERENCE_PORT, 'NA');
  assert.deepEqual(terminalsOfPort(L, 'NA').map(l => l.nome).sort(), ['CONATECO', 'TFG']); assert.deepEqual(terminalsOfPort(L, 'SA'), []);
  assert.ok(L.filter(l => l.tipo === 'terminal').every(l => !l.orari && isOpen(l, 1e6).noData));
  assert.equal(portsOf(L)[0].porto, 'NA');
});
test('seed idempotente, non duplica né sovrascrive strutture esistenti', () => {
  const L = base(); L.push({ id: 'X1', nome: 'Conateco', tipo: 'terminal', orari: { '*': [[360, 720]] } }); seedPorts(L); seedPorts(L);
  assert.equal(L.filter(l => /conateco/i.test(l.nome)).length, 1); assert.equal(L.find(l => l.id === 'X1').porto, 'NA'); assert.deepEqual(L.find(l => l.id === 'X1').orari, { '*': [[360, 720]] });
  assert.equal(L.filter(l => l.nome === 'TFG').length, 1);
});
test('altri porti e terminal aggiungibili; filtro per porto selezionato', () => {
  const L = seedPorts(base()); L.push({ id: 'T-SCT', nome: 'SCT', tipo: 'terminal', porto: 'SA' }, { id: 'D1', nome: 'Deposito', tipo: 'deposito' }, { id: 'U1', nome: 'Terminal senza porto', tipo: 'terminal' }, { id: 'P3', nome: 'Porto di Gioia Tauro', tipo: 'porto', porto: 'GT' });
  assert.deepEqual(L.filter(portPredicate('NA')).filter(l => l.tipo === 'terminal').map(l => l.nome).sort(), ['CONATECO', 'TFG', 'Terminal senza porto']);
  assert.deepEqual(L.filter(portPredicate('SA')).filter(l => l.tipo === 'terminal').map(l => l.nome), ['SCT', 'Terminal senza porto']);
  assert.ok(L.filter(portPredicate('NA')).some(l => l.id === 'D1')); assert.equal(portsOf(L).length, 3);
});
test('apertura e chiusura separate per terminal', () => {
  const [c, t] = terminalsOfPort(seedPorts(base()), 'NA');
  assert.deepEqual(hoursOf(c), { apertura: null, chiusura: null });
  setHours(c, '06:00', '22:00'); assert.deepEqual(hoursOf(c), { apertura: '06:00', chiusura: '22:00' }); assert.equal(hoursOf(t).apertura, null);
  assert.equal(isOpen(c, Date.parse('2027-01-12T10:00:00Z') / 60000).ok, true); assert.equal(isOpen(c, Date.parse('2027-01-12T23:00:00Z') / 60000).ok, false);
  assert.throws(() => setHours(t, '06:00', ''), /sia l’apertura sia la chiusura/); assert.throws(() => setHours(t, '10:00', '09:00'), /successiva/); assert.throws(() => setHours(t, '25:00', '26:00'), /non valido/);
  assert.equal(setHours(t, '', '').orari, undefined);
});
test('Booking TFG esistente preservato', () => {
  const a = readFileSync(new URL('../app.js', import.meta.url), 'utf8'), l = readFileSync(new URL('../lts-adapter.mjs', import.meta.url), 'utf8');
  assert.match(a, /tfg: 'tfg_schedule\.json'/); assert.match(l, /tfg: \{ close: 'custom_close_time' \}/); assert.match(l, /Napoli \(TFG\)/);
});
