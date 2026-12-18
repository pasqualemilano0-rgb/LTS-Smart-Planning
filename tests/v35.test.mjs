import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, planTrips, DEFAULTS, normalizeTrip, validateTrip } from '../engine.js';
import { dirOf, faseOf, phases, roles, roleProblems, reuseEval, findCombos, comboType } from '../flow.js';
import { availAdjust, streetTurns, runStrategies } from '../optimizer.js';
import { recoveryTrip } from '../containers.js';
import { Memory, memStore } from '../memory.js';
import { verify3 } from './verify3.mjs';

const L = [
  { id: 'NA', nome: 'Porto Napoli', tipo: 'porto', porto: 'NA' }, { id: 'SA', nome: 'Porto Salerno', tipo: 'porto', porto: 'SA' },
  { id: 'TN', nome: 'Terminal Napoli', tipo: 'terminal', porto: 'NA', formati: ['20', '40', '40HC'], operazioni: ['ritiro_pieno', 'consegna_pieno', 'ritiro_vuoto'] },
  { id: 'TE', nome: 'Terminal esterno', tipo: 'terminal_esterno', porto: 'NA' }, { id: 'DV', nome: 'Deposito vuoti', tipo: 'deposito', formati: ['40'], operazioni: ['ritiro_vuoto', 'riconsegna_vuoto'] },
  { id: 'X', nome: 'Cliente X', tipo: 'cliente' }, { id: 'Y', nome: 'Cliente Y', tipo: 'cliente' }];
const ids = L.map(l => l.id), tt = Object.fromEntries(ids.map(a => [a, Object.fromEntries(ids.filter(b => b !== a).map(b => [b, 20]))]));
const env = makeEnv(L, tt), drivers = [{ id: 'A1', nome: 'A1', base: 'DV', formati: ['20', '40', '40HC'], compagnie: [] }, { id: 'A2', nome: 'A2', base: 'DV', formati: ['20', '40', '40HC'], compagnie: [] }];
const tr = (id, o) => ({ id, cliente: 'C', compagnia: 'MSC', formato: '40', data: '2026-12-22', ora: '08:00', tipo: 'diretto', operazione: 'scarico', priorita: 'normale', ritiro: 'TN', destinazione: 'X', riconsegna: 'DV', valore: 50, ...o });
const ex = (id, o) => tr(id, { operazione: 'carico', ritiro: 'DV', riconsegna: 'TN', booking: 'BK1', ...o });
const codes = t => roleProblems(env, normalizeTrip(t)).map(x => x[0]);

test('fasi e stato pieno/vuoto: IMPORT e EXPORT, diretta/sgancio/recupero', () => {
  assert.deepEqual(phases(tr('a')).map(p => p.stato), ['pieno', 'vuoto']);
  assert.deepEqual(phases(ex('b')).map(p => p.stato), ['vuoto', 'pieno']);
  assert.deepEqual(phases(tr('c', { tipo: 'sgancio' })).map(p => p.stato), ['pieno']);
  assert.deepEqual(phases(ex('d', { tipo: 'sgancio' })).map(p => p.stato), ['vuoto']);
  assert.equal(faseOf(tr('e', { recupero: true })), 'recupero'); assert.deepEqual(phases(ex('f', { recupero: true })).map(p => p.stato), ['pieno']);
  assert.deepEqual(phases(tr('g', { recupero: true })).map(p => p.stato), ['vuoto']);
  assert.equal(dirOf(ex('h')), 'export'); assert.equal(dirOf(tr('i')), 'import');
});
test('ruoli: combinazioni valide IMPORT/EXPORT senza problemi', () => {
  for (const t of [tr('1'), tr('2', { riconsegna: 'TE' }), tr('3', { tipo: 'sgancio', riconsegna: '' }), ex('4'), ex('5', { ritiro: 'TE' }), ex('6', { ritiro: 'TN' }), ex('7', { tipo: 'sgancio', riconsegna: '' })]) assert.deepEqual(codes(t), [], t.id);
});
test('ruoli: strutture non ammesse bloccate con codice chiaro', () => {
  assert.ok(codes(tr('a', { ritiro: 'DV' })).includes('STRUTTURA_RUOLO'), 'IMPORT: ritiro pieno da deposito vietato');
  assert.ok(codes(tr('b', { ritiro: 'TE' })).includes('STRUTTURA_RUOLO'), 'IMPORT: ritiro pieno da terminal esterno vietato');
  assert.ok(codes(ex('c', { riconsegna: 'DV' })).includes('STRUTTURA_RUOLO'), 'EXPORT: consegna pieno a deposito vietata');
  assert.ok(codes(ex('d', { riconsegna: 'TE' })).includes('STRUTTURA_RUOLO'));
  assert.ok(codes(tr('e', { destinazione: 'TN' })).includes('STRUTTURA_RUOLO'), 'cliente deve essere uno stabilimento');
  assert.ok(codes(tr('f', { formato: '45' })).includes('STRUTTURA_FORMATO'));
  assert.ok(codes(tr('g', { riconsegna: 'TN' })).includes('STRUTTURA_OPERAZIONE'), 'TN non dichiara riconsegna vuoto');
  assert.ok(codes(ex('h', { formato: '20' })).includes('STRUTTURA_FORMATO'), 'DV gestisce solo 40');
  assert.ok(validateTrip(normalizeTrip(tr('i', { ritiro: 'DV' })), env).length);
  const p = planTrips([tr('j', { ritiro: 'DV' })], drivers, env, DEFAULTS); assert.equal(p.unassigned.length, 1);
});
test('recupero: ruoli e operazione dipendono dalla direzione del container', () => {
  const ci = { numero: 'CSQU3054383', direzione: 'import', compagnia: 'MSC', formato: '40', sganciatoPresso: 'X', riconsegnaA: 'DV' }, ce = { ...ci, direzione: 'export', riconsegnaA: 'TN' };
  const ri = recoveryTrip(ci, 1, { data: '2026-12-22', ora: '08:00' }), re = recoveryTrip(ce, 2, { data: '2026-12-22', ora: '08:00' });
  assert.equal(ri.operazione, 'scarico'); assert.equal(re.operazione, 'carico');
  assert.deepEqual(roleProblems(env, normalizeTrip(ri)), []); assert.deepEqual(roleProblems(env, normalizeTrip(re)), []);
  assert.ok(roleProblems(env, normalizeTrip({ ...re, riconsegna: 'DV', destinazione: 'DV' })).length, 'EXPORT recupero pieno non va in un deposito');
});
test('riconsegna vuoto IMPORT: solo deposito autorizzato per il container', () => {
  const byNum = { CSQU3054383: { compagnia: 'MSC', riconsegnaA: 'DV' } };
  assert.equal(availAdjust([tr('a', { container: 'CSQU3054383' })], byNum).held.length, 0);
  const r = availAdjust([tr('b', { container: 'CSQU3054383', riconsegna: 'TE' })], byNum); assert.equal(r.held[0].code, 'RICONSEGNA_NON_AUTORIZZATA'); assert.equal(r.trips.length, 0);
});
test('classificazione combinazioni', () => {
  const a = tr('a'), b = ex('b', { data: '2026-12-22', ora: '12:00' });
  const cs = findCombos([a, b], { portOf: id => L.find(l => l.id === id)?.porto || null });
  assert.equal(cs.length, 1); assert.equal(cs[0].tipo, 'IMPORT + EXPORT'); assert.ok(cs[0].riuso && !cs[0].riuso.ok, 'senza autorizzazione nessun riutilizzo');
  const c = findCombos([ex('c'), tr('d', { ritiro: 'Y', riconsegna: 'TE', destinazione: 'Y' })], {}); assert.equal(c.length, 0);
  const n = findCombos([tr('e', { riconsegna: 'SA' }), tr('f', { ritiro: 'SA', data: '2026-12-23' })], { portOf: id => L.find(l => l.id === id)?.porto || null });
  assert.ok(n[0].tags.includes('Multigiorno') && n[0].tipo === 'IMPORT + IMPORT');
  const sg = findCombos([tr('g', { tipo: 'sgancio', riconsegna: '' }), ex('h', { tipo: 'sgancio', riconsegna: '', ritiro: 'DV', data: '2026-12-22', ora: '09:00' })], {}); assert.ok(sg.length === 0 || sg[0].tags.includes('Sgancio + aggancio'));
  const st = findCombos([ex('i', { tipo: 'diretto' }), ex('l', { destinazione: 'X', ora: '09:00', ritiro: 'TN' })], {}); assert.ok(st.every(x => x.tipo.includes('EXPORT')));
});
const cont = o => ({ numero: 'CSQU3054383', compagnia: 'MSC', formato: '40', condizioni: 'idoneo', streetTurn: { autorizzato: true, riferimento: 'R1' }, ...o });
test('riutilizzo del vuoto IMPORT→EXPORT: mai presunto', () => {
  const a = tr('a', { container: 'CSQU3054383' }), b = ex('b');
  const ok = (byNum, aa = a, bb = b) => reuseEval(aa, bb, { byNum, carrierAllows: () => true });
  assert.equal(ok({ CSQU3054383: cont() }).ok, true);
  assert.equal(ok({ CSQU3054383: cont({ streetTurn: undefined }) }).ok, false, 'senza autorizzazione');
  assert.equal(ok({ CSQU3054383: cont({ streetTurn: { autorizzato: true, riferimento: '' } }) }).ok, false, 'senza riferimento');
  assert.equal(ok({ CSQU3054383: cont({ formato: '20' }) }).ok, false, 'formato');
  assert.equal(ok({ CSQU3054383: cont({ compagnia: 'MAERSK' }) }).ok, false, 'compagnia container');
  assert.equal(ok({ CSQU3054383: cont() }, a, { ...b, compagnia: 'MAERSK' }).ok, false, 'booking di altra compagnia');
  assert.equal(ok({ CSQU3054383: cont() }, a, { ...b, booking: undefined }).ok, false, 'booking mancante');
  assert.equal(ok({ CSQU3054383: cont({ condizioni: 'danneggiato' }) }).ok, false, 'condizioni');
  assert.equal(ok({ CSQU3054383: cont({ condizioni: undefined }) }).ok, false, 'condizioni non verificate');
  assert.equal(reuseEval(a, a, { byNum: { CSQU3054383: cont() } }).ok, false, 'serve import+export');
  assert.equal(reuseEval(a, b, { byNum: { CSQU3054383: cont() }, carrierAllows: () => false }).ok, false, 'compagnia non abilitata');
  assert.equal(comboType(a, b), 'IMPORT + EXPORT'); assert.equal(comboType(b, a), 'EXPORT + IMPORT');
});
test('Street Turn nel piano: solo se il riutilizzo è ammesso', () => {
  const a = tr('a', { container: 'CSQU3054383', riconsegna: 'DV', ora: '08:00' }), b = ex('b', { container: 'MSKU0000000', ritiro: 'DV', destinazione: 'Y', ora: '09:30' });
  const mkn = o => ({ CSQU3054383: cont({ direzione: 'import', pienoVuoto: 'pieno', ...o }), MSKU0000000: cont({ numero: 'MSKU0000000', direzione: 'export', pienoVuoto: 'vuoto', streetTurn: undefined }) });
  assert.ok(streetTurns([a, b], mkn(), env, DEFAULTS, {}).length <= 1);
  assert.equal(streetTurns([a, b], mkn({ condizioni: 'danneggiato' }), env, DEFAULTS, {}).length, 0);
  assert.equal(streetTurns([a, { ...b, booking: '' }], mkn(), env, DEFAULTS, {}).length, 0);
});
test('navetta NA–SA conteggiata una volta al giorno anche con IMPORT+EXPORT', () => {
  const ts = [tr('a', { ritiro: 'TN', riconsegna: 'DV' }), ex('b', { ritiro: 'DV', riconsegna: 'TN', ora: '13:00' })];
  const p = planTrips(ts, drivers, env, DEFAULTS); const bad = verify3(p, ts, env, [], {}); assert.deepEqual(bad, []);
});
test('piano IMPORT/EXPORT misto: nessuna violazione del verificatore indipendente', () => {
  const ts = [tr('a'), ex('b', { ora: '10:00', destinazione: 'Y' }), tr('c', { tipo: 'sgancio', riconsegna: '', ora: '12:00', destinazione: 'Y' }), ex('d', { tipo: 'sgancio', riconsegna: '', ora: '14:00', destinazione: 'Y' }), tr('e', { data: '2026-12-23', riconsegna: 'TE' })];
  const R = runStrategies(ts, drivers, env, DEFAULTS, { now: 0, byNum: {} });
  assert.deepEqual(verify3(R.best.plan, ts, env, [], {}), []);
  assert.ok(R.best.plan.unassigned.some(u => u.id === 'e') || codes(ts[4]).length === 0);
});
test('memoria separata IMPORT/EXPORT', async () => {
  const m = await new Memory(memStore(), { origini: ['reale'] }).load();
  await m.registerTerminal({ sito: 'TN', data: '2026-12-21', arrivo: '08:00', uscita: '09:00', origine: 'reale', dir: 'import' });
  await m.registerTerminal({ sito: 'TN', data: '2026-12-21', arrivo: '08:00', uscita: '11:00', origine: 'reale', dir: 'export' });
  assert.equal(m.termStats('TN', 'import').tutte.n, 1); assert.equal(m.termStats('TN', 'export').tutte.media, 180); assert.equal(m.termStats('TN').tutte.n, 2);
  await m.registerDwell({ cliente: 'C', sito: 'X', op: 'carico', data: '2026-12-21', arrivo: '08:00', partenza: '09:30', origine: 'reale' });
  await m.registerCompenso({ dir: 'export', importo: 100, vuotoKm: 10 });
  assert.equal(m.dirStats('export').permanenzaCliente.min, 90); assert.equal(m.dirStats('import').permanenzaCliente.n, 0); assert.equal(m.dirStats('export').compensi.medio, 100);
  await assert.rejects(m.registerCompenso({ dir: 'x', importo: 1 }));
});
