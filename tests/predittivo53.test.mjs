import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, DEFAULTS } from '../engine.js';
import { applyCalibration } from '../calibration.js';
import { analizzaAutista, PARAM } from '../predittivo53.mjs';
const mkEnv = riposoTF => { const L = ['NA', 'T1', 'BASE', 'F', 'G', 'TF'].map(id => ({ id, nome: id, tipo: id === 'NA' ? 'porto' : id === 'F' || id === 'G' ? 'cliente' : 'deposito', porto: id === 'NA' ? 'NA' : null, orari: { '*': [[0, 1440]] }, ...(id === 'TF' && riposoTF !== undefined ? { riposo: riposoTF } : {}) }));
  const tt = { NA: { T1: 20, BASE: 30, F: 240, G: 40, TF: 230 }, T1: { BASE: 30, F: 230, G: 35, TF: 225 }, BASE: { F: 250, G: 40, TF: 250 }, F: { G: 230, TF: 15 }, G: { TF: 220 }, TF: {} };
  return makeEnv(L, tt, { dwell: () => ({ min: 40, source: 'ipotesi' }) }); };
const cfg = applyCalibration({ ...DEFAULTS }), drv = (o = {}) => ({ id: 'D1', nome: 'Rossi', base: 'BASE', targa: 'AB123CD', formati: ['20', '40', '40HC', '45'], compagnie: [], ...o });
const tr = (id, data, ora, dest, o = {}) => ({ id, compagnia: 'MSC', formato: '40', tipo: 'diretto', operazione: 'scarico', ritiro: 'NA', destinazione: dest, riconsegna: 'T1', data, ora, ...o });
const ex = (id, data, ora, dest) => ({ ...tr(id, data, ora, dest), operazione: 'carico', ritiro: 'TF', riconsegna: 'NA' });
const FAR = [tr('a', '2027-01-12', '06:00', 'F', { riconsegna: 'TF' }), ex('b', '2027-01-13', '07:00', 'F'), tr('c', '2027-01-14', '09:00', 'G')];
const run = (o = {}) => analizzaAutista({ driver: drv(), trips: FAR, env: mkEnv(true), cfg, extras: { pernotto: 3500 }, da: '2027-01-12', ...o });
test('orizzonte mobile ≥ 7 giorni e confronto rientro / pernotto anticipato / successivo', () => {
  const r = run(); assert.ok(r.orizzonte.giorniCalendario >= PARAM.giorniMin); assert.deepEqual(Object.keys(r.confronto), ['rientro', 'pernottoAnticipato', 'pernottoSuccessivo']); assert.equal(r.confermaAmministratore, true);
  assert.equal(r.confronto.rientro.fattibile, true); assert.equal(r.confronto.pernottoAnticipato.fattibile, true);
  assert.equal(r.consiglio, 'pernotto-anticipato'); assert.ok(r.confronto.pernottoAnticipato.costo < r.confronto.rientro.costo && r.confronto.pernottoAnticipato.km < r.confronto.rientro.km); assert.ok(r.risparmio > 0);
  assert.equal(r.confronto.pernottoAnticipato.compensoPernotto, 35);
});
test('rientro odierno che costringe a pernottare domani: il pernotto anticipato viene valutato', () => {
  const T = [tr('a', '2027-01-12', '06:00', 'F', { riconsegna: 'TF' }), ex('b', '2027-01-13', '03:30', 'F')], r = analizzaAutista({ driver: drv(), trips: T, env: mkEnv(true), cfg, extras: { pernotto: 3500 }, da: '2027-01-12' });
  assert.equal(r.confronto.rientro.fattibile, false, 'rientro impossibile: serve il pernotto'); assert.equal(r.inevitabilePernotto, true); assert.equal(r.consiglio, 'pernotto-anticipato');
});
test('nessun pernotto inutile per distanze ridotte', () => {
  const T = [tr('a', '2027-01-12', '10:00', 'G'), tr('b', '2027-01-13', '08:00', 'G')], r = analizzaAutista({ driver: drv(), trips: T, env: mkEnv(true), cfg, extras: { pernotto: 3500 }, da: '2027-01-12' });
  assert.equal(r.consiglio, 'rientro'); assert.equal(r.scelta.notti, 0); assert.equal(r.confronto.pernottoAnticipato.fattibile, false);
});
test('compenso pernotto assente: pernotto non proposto, programmazione da verificare', () => {
  const r = run({ extras: {} }); assert.notEqual(r.consiglio, 'pernotto-anticipato'); assert.equal(r.stato, 'da-verificare'); assert.ok(r.daVerificare.some(x => /compenso pernotto/.test(x)));
});
test('ore residue mancanti → da verificare; con ore note il messaggio sparisce; limiti settimanali rispettati', () => {
  assert.ok(run().daVerificare.some(x => /ore di guida residue/.test(x)));
  assert.ok(!run({ driver: drv({ ore: { guidaSettimana: 0, guidaSettimanaPrec: 0 } }) }).daVerificare.some(x => /ore di guida residue/.test(x)));
  const l = run({ driver: drv({ ore: { guidaSettimana: 3300, guidaSettimanaPrec: 0 } }) }); assert.equal(l.sequenzeFattibili, 0); assert.equal(l.consiglio, 'nessuna-sequenza-fattibile');
});
test('luogo di riposo: non idoneo escluso, non dichiarato da verificare', () => {
  const n = analizzaAutista({ driver: drv(), trips: FAR, env: mkEnv(false), cfg, extras: { pernotto: 3500 }, da: '2027-01-12' }); assert.equal(n.confronto.pernottoAnticipato.fattibile, false); assert.equal(n.consiglio, 'rientro');
  const u = analizzaAutista({ driver: drv(), trips: FAR, env: mkEnv(undefined), cfg, extras: { pernotto: 3500 }, da: '2027-01-12' }); assert.ok(u.daVerificare.some(x => /luogo di riposo/.test(x)));
});
test('vincolo semirimorchio mantenuto; le attese non sono riposo', () => {
  const s = analizzaAutista({ driver: drv({ semirimorchio: true }), trips: [tr('a', '2027-01-12', '06:00', 'F', { tipo: 'sgancio', riconsegna: '' }), FAR[1]], env: mkEnv(true), cfg, extras: { pernotto: 3500 }, da: '2027-01-12' });
  assert.equal(s.stato, 'da-verificare'); assert.equal(s.sequenzeFattibili, 0);
  const T = [tr('a', '2027-01-12', '20:00', 'G'), tr('b', '2027-01-13', '03:00', 'G')], r = analizzaAutista({ driver: drv(), trips: T, env: mkEnv(true), cfg, extras: { pernotto: 3500 }, da: '2027-01-12' });
  assert.equal(r.sequenzeFattibili, 0, 'riposo giornaliero non sostituibile da attese'); assert.ok(run().daVerificare.some(x => /pause dedotte da attese/.test(x)));
});
test('tempi più lunghi del previsto (fattore appreso) cambiano la fattibilità', () => {
  const a = run({ fattore: 1 }), b = run({ fattore: 1.35 }); assert.ok(b.scelta == null || b.scelta.km > a.scelta.km || b.sequenzeFattibili < a.sequenzeFattibili);
});
import { registraEsito, fattoreAppreso } from '../predittivo53.mjs';
test('apprendimento esiti: idempotente, soglia n≥3, limiti del fattore', () => {
  let e = null; for (const [i, q] of [1.2, 1.1, 1.3].entries()) { if (i === 2) assert.equal(fattoreAppreso(e), 1, 'sotto soglia'); e = registraEsito(e, { id: 'x' + i, previsto: 100, reale: 100 * q, autista: 'D1' }); }
  assert.equal(registraEsito(e, { id: 'x0', previsto: 100, reale: 500 }).es.length, 3); assert.equal(fattoreAppreso(e), 1.2);
  assert.equal(fattoreAppreso({ es: [{ q: 3 }, { q: 3 }, { q: 3 }] }), 1.4); assert.equal(fattoreAppreso({ es: [{ q: .1 }, { q: .1 }, { q: .1 }] }), 0.8); assert.equal(registraEsito(null, { id: 'a', previsto: 0, reale: 5 }), null);
});
