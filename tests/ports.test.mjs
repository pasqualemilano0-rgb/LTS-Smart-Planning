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
import { sideKinds, portFilterActive, sectionOf, buildStructure, usageOf, purgeDeleted } from '../ports.js';
import { roles } from '../flow.js';
test('direzione: IMPORT porto pieno → cliente → terminal vuoto; EXPORT terminal vuoto → cliente → porto pieno', () => {
  const im = roles({ operazione: 'scarico', tipo: 'diretto' }), ex = roles({ operazione: 'carico', tipo: 'diretto' });
  const L = [{ tipo: 'deposito' }];
  assert.ok(!sideKinds(im.ritiro.k, L).includes('deposito') && sideKinds(im.ritiro.k, L).includes('terminal'));
  assert.deepEqual(sideKinds(im.riconsegna.k, L), ['deposito', 'terminal_esterno']); assert.deepEqual(sideKinds(ex.ritiro.k, L), ['deposito', 'terminal_esterno']);
  assert.deepEqual(sideKinds(im.riconsegna.k, []), im.riconsegna.k, 'senza terminal vuoti salvati: invariato');
  assert.ok(sideKinds(ex.riconsegna.k, L).includes('terminal') && !sideKinds(ex.riconsegna.k, L).includes('deposito'));
});
test('sezioni Porti/Terminal: salvataggio con solo nome e orari, nessun orario inventato, modifica, eliminazione protetta', () => {
  const L = seedPorts(base()); assert.deepEqual(sectionOf(L, 'pieni').map(l => l.nome), ['CONATECO', 'TFG']); assert.deepEqual(sectionOf(L, 'vuoti'), []);
  const d = buildStructure(L, 'vuoti', { nome: 'Deposito A' }); assert.equal(d.tipo, 'deposito'); assert.ok(!d.orari); L.push(d);
  assert.throws(() => buildStructure(L, 'vuoti', { nome: 'deposito a' }), /già presente/); assert.throws(() => buildStructure(L, 'vuoti', { nome: 'X', apertura: '06:00' }), /sia l’apertura/);
  const e = buildStructure(L, 'vuoti', { id: d.id, nome: 'Deposito A', apertura: '07:00', chiusura: '17:00' }); assert.deepEqual(hoursOf(e), { apertura: '07:00', chiusura: '17:00' });
  assert.ok(!buildStructure([e], 'vuoti', { id: d.id, nome: 'Deposito A' }).orari, 'orari azzerabili');
  const c = buildStructure(L, 'pieni', { id: 'T-CONATECO', nome: 'CONATECO', apertura: '06:00', chiusura: '22:00' }); assert.equal(c.porto, 'NA');
  assert.equal(usageOf([{ ritiro: 'T-TFG' }, { riconsegna: 'T-TFG' }], 'T-TFG'), 2);
  const M = [...L, { id: 'T-TFG', nome: 'TFG', tipo: 'terminal', eliminata: true }]; const gone = purgeDeleted(M); assert.ok(gone.has('TFG') && !M.some(l => l.eliminata));
  const R = seedPorts(M.filter(l => l.nome !== 'TFG'), gone); assert.ok(!R.some(l => l.nome === 'TFG'), 'non rigenerato');
  assert.equal(portFilterActive(L), false);
});
import { hoursText } from '../ports.js';
test('regressione: salvare senza cambiare gli orari non perde pause né orari per giorno; modifica orari e testo elenco', () => {
  const L = seedPorts(base()), c = L.find(l => l.id === 'T-CONATECO'); c.orari = { '*': [[360, 720], [780, 1320]], 5: [[360, 720]] };
  const u = buildStructure(L, 'pieni', { id: c.id, nome: 'CONATECO', apertura: '06:00', chiusura: '22:00' });
  assert.deepEqual(u.orari, c.orari, 'invariato'); assert.equal(hoursText(u), '06:00 – 12:00, 13:00 – 22:00');
  const m = buildStructure(L, 'pieni', { id: c.id, nome: 'CONATECO', apertura: '05:30', chiusura: '22:00' }); assert.deepEqual(m.orari['*'], [[330, 1320]]); assert.deepEqual(m.orari[5], [[360, 720]], 'orario del venerdì conservato');
  const n = buildStructure(L, 'pieni', { id: c.id, nome: 'CONATECO Srl', apertura: '', chiusura: '' }); assert.ok(!n.orari['*'] && n.orari[5]); assert.equal(hoursText(n), 'orari per giorno (avanzate)');
  assert.equal(hoursText({}), 'orari non indicati'); assert.equal(c.orari['*'].length, 2, 'input non mutato');
});
