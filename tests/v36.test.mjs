import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, planTrips, DEFAULTS, workingDays } from '../engine.js';
import { facilityInfo, facilityGaps, tripGaps, rankCombos } from '../v36.js';
import { equalize, runStrategies } from '../optimizer.js';
import { Memory, memStore } from '../memory.js';
import { verify3 } from './verify3.mjs';

test('sabati lavorativi: numero configurabile', () => {
  assert.equal(workingDays(2026, 12, 0), 23); assert.equal(workingDays(2026, 12, 2), 25); assert.equal(workingDays(2026, 12, true), 27);
});
const full = { id: 'TN', nome: 'TN', tipo: 'terminal', compagnie: ['MSC'], formati: ['40'], operazioni: ['ritiro_pieno'], orari: { '*': [[0, 1440]] }, senzaRestrizioni: true };
test('strutture: confermato/mancante, blocco se informazioni indispensabili mancano', () => {
  assert.deepEqual(Object.values(facilityInfo(full)).filter(v => v === 'mancante'), ['mancante']); // solo "tempi"
  const thin = { id: 'D', nome: 'Dep', tipo: 'deposito', compagnie: [] };
  const g = facilityGaps([{ id: 'a', ritiro: 'TN', riconsegna: 'D' }], [full, thin, { id: 'C', tipo: 'cliente' }]);
  assert.equal(g.length, 1); assert.deepEqual(g[0].mancanti, ['compagnie', 'formati', 'operazioni', 'orari', 'restrizioni']);
  assert.equal(facilityInfo({ ...full, id: 'x' }, { x: true }).tempi, 'stimato');
  assert.equal(facilityGaps([{ id: 'a', ritiro: 'TN', riconsegna: 'TN', esec: 'completato' }], [thin]).length, 0);
});
test('lacune viaggio: booking, accettazione, container, deposito', () => {
  const L = [{ id: 'D', nome: 'D', tipo: 'deposito', compagnie: ['MSC'] }, { id: 'X', tipo: 'cliente' }, { id: 'TN', tipo: 'terminal' }];
  const g = tripGaps([{ id: 'e1', operazione: 'carico' }, { id: 'e2', operazione: 'carico', booking: 'B' }, { id: 'e3', operazione: 'carico', booking: 'B', accettazione: { cutoff: 'x' } }, { id: 'i1', operazione: 'scarico' }, { id: 'i2', operazione: 'scarico', container: 'C1', compagnia: 'MSC', riconsegna: 'D' }, { id: 'i3', operazione: 'scarico', container: 'C1', riconsegna: 'D', compagnia: 'ZIM' }], { byNum: { C1: { dispConfermata: '2026-12-21T08:00' } }, locations: L });
  const m = Object.fromEntries(g.map(x => [x.id, x.motivo]));
  assert.ok(/senza booking/.test(m.e1) && /cut-off/.test(m.e2) && !m.e3 && /senza container/.test(m.i1) && !m.i2 && /deposito non verificato/.test(m.i3));
});
test('combinazioni ordinate: fattibilità e punteggio, nessun riutilizzo presunto', () => {
  const L = [{ id: 'TN', nome: 'TN', tipo: 'terminal', porto: 'NA' }, { id: 'DV', nome: 'DV', tipo: 'deposito' }, { id: 'X', tipo: 'cliente', nome: 'X' }, { id: 'Y', tipo: 'cliente', nome: 'Y' }];
  const a = { id: 'a', data: '2026-12-22', ora: '08:00', operazione: 'scarico', ritiro: 'TN', destinazione: 'X', riconsegna: 'DV', compagnia: 'MSC', formato: '40', container: 'C1' };
  const b = { id: 'b', data: '2026-12-22', ora: '11:00', operazione: 'carico', ritiro: 'DV', destinazione: 'Y', riconsegna: 'TN', compagnia: 'MSC', formato: '40', booking: 'B1' };
  const by = { C1: { compagnia: 'MSC', formato: '40', condizioni: 'idoneo', dispConfermata: 'x', streetTurn: { autorizzato: true, riferimento: 'R' } } };
  const r = rankCombos([a, b], { byNum: by, navi: { B1: { cutoff: 'x' } }, travel: (p, q) => (p === q ? 0 : 20), loc: Object.fromEntries(L.map(l => [l.id, l])) });
  assert.equal(r.length, 1); assert.equal(r[0].fattibile, true); assert.ok(r[0].riuso.ok);
  const r2 = rankCombos([a, b], { byNum: { C1: { ...by.C1, streetTurn: undefined } }, navi: {}, travel: () => 20, loc: {} });
  assert.equal(r2[0].riuso.ok, false); assert.equal(r2[0].fattibile, false); assert.ok(r2[0].motivi.some(x => /accettazione/.test(x)));
});
test('riequilibrio compensi: validato dal motore, nessun peggioramento dei non assegnati', () => {
  const ids = ['NA', 'X1', 'X2', 'X3'], tt = Object.fromEntries(ids.map(a => [a, Object.fromEntries(ids.filter(b => b !== a).map(b => [b, 15]))]));
  const env = makeEnv([{ id: 'NA', nome: 'NA', tipo: 'porto', porto: 'NA' }, ...ids.slice(1).map(i => ({ id: i, nome: i, tipo: 'cliente' }))], tt), drivers = [1, 2, 3].map(i => ({ id: 'A' + i, nome: 'A' + i, base: 'NA', formati: ['40'], compagnie: [] }));
  const T = Array.from({ length: 9 }, (_, i) => ({ id: 'T' + i, cliente: 'C', compagnia: 'MSC', formato: '40', data: '2026-12-22', ora: ['06:00', '10:00', '14:00'][i % 3], tipo: 'diretto', operazione: 'scarico', priorita: 'normale', ritiro: 'NA', destinazione: ids[1 + i % 3], riconsegna: 'NA', valore: 20 + i * 15 }));
  const R = runStrategies(T, drivers, env, DEFAULTS, { now: 0, byNum: {} }); assert.deepEqual(verify3(R.best.plan, T, env, [], {}), []);
  for (const r of R.risultati) assert.deepEqual(verify3(r.plan, T, env, [], {}), [], r.id);
  assert.ok(R.risultati.some(r => r.id === 'completa-v36'));
});
test('apprendimento separato: ETA per flusso, attese per struttura, combinazioni', async () => {
  const m = await new Memory(memStore(), { origini: ['reale'] }).load();
  for (let i = 0; i < 4; i++) { await m.registerRoute({ a: 'A', b: 'B', previsti: 30, effettivi: 40, dir: 'import', pienoVuoto: 'pieno', data: '2026-12-1' + i }); await m.registerRoute({ a: 'A', b: 'B', previsti: 30, effettivi: 25, dir: 'export', pienoVuoto: 'vuoto', data: '2026-12-1' + i }); }
  const imp = m.etaFlow('A', 'B', 30, {}, { dir: 'import', pienoVuoto: 'pieno' }), ex = m.etaFlow('A', 'B', 30, {}, { dir: 'export', pienoVuoto: 'vuoto' });
  assert.ok(imp.flusso === 'import/pieno' && !imp.ripiego && ex.flusso === 'export/vuoto'); assert.ok(JSON.stringify(imp) !== JSON.stringify(ex));
  assert.equal(m.etaFlow('A', 'B', 30, {}, { dir: 'import', pienoVuoto: 'vuoto' }).ripiego, true);
  await m.registerWait({ sito: 'TN', kind: 'terminal', dir: 'import', data: '2026-12-21', arrivo: '08:00', uscita: '09:00' }); await m.registerWait({ sito: 'DV', kind: 'deposito', dir: 'import', data: '2026-12-21', arrivo: '08:00', uscita: '08:20' });
  assert.equal(m.waitStats('terminal', 'import').media, 60); assert.equal(m.waitStats('deposito', 'import').media, 20); assert.equal(m.waitStats('deposito', 'export').n, 0);
  await m.registerCombo({ firma: 'IMPORT+EXPORT', esito: 'riuscita', kmVuoto: 30 }); await m.registerCombo({ firma: 'IMPORT+EXPORT', esito: 'inefficiente' });
  assert.equal(m.comboReport()[0].tasso, 0.5); await assert.rejects(m.registerCombo({ firma: 'x', esito: '?' }));
});
