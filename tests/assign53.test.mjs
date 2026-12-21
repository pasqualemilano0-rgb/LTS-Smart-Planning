import test from 'node:test';
import assert from 'node:assert/strict';
import { planTrips, DEFAULTS, needDaily } from '../engine.js';
import { demoEnv, demoDrivers, demoTrips } from './sim/demo.js';
import { verify } from './verify.mjs';
import { applyCalibration } from '../calibration.js';
import { Memory, memStore } from '../memory.js';
import { targets, giornateDisponibili, economia, preparaAutisti, suggerisci, riequilibra, avvisi, equita, firma, bloccaConfermati, scostamenti, combinazioniEfficienti } from '../assign53.mjs';

const OGGI = '2027-01-11', cfg = () => applyCalibration({ ...DEFAULTS });
const mk = () => { const env = demoEnv(7); return { env, drivers: demoDrivers(6), trips: demoTrips(env, 11, 14, 2, '2027-01-12', { sgancio: 0.3 }) }; };
const past = (id, autista, data, valore, esec = 'completato') => ({ id, autista, data, valore, esec });

test('obiettivi modificabili con valori di partenza dalla calibrazione', () => {
  assert.deepEqual(targets({}), { feriale: 38.57, sabato: 65.73, mensile: 980 });
  assert.deepEqual(targets({ targetDay: 40, targetSaturday: 70, targetMonth: 1000 }), { feriale: 40, sabato: 70, mensile: 1000 });
});
test('economia: maturato ≠ previsto, tariffe mancanti non inventate, giornate disponibili e medie', () => {
  const d = [{ id: 'A', nome: 'A', indisponibile: ['2027-01-20', '2027-01-21'] }, { id: 'B', nome: 'B', mtd: { earned: 100, giorni: 4 } }];
  const T = [past('1', 'A', '2027-01-05', 30), past('2', 'A', '2027-01-06', 20), past('3', 'A', '2027-01-25', 40, 'programmato'), { id: '4', autista: 'A', data: '2027-01-26', esec: 'programmato' }, past('5', 'B', '2026-12-30', 99)];
  const [a, b] = economia({ drivers: d, trips: T, cfg: cfg(), oggi: OGGI });
  assert.deepEqual([a.maturato, a.previsto, a.proiezione, a.senzaTariffa, a.gap], [50, 40, 90, 1, 890]);
  assert.equal(a.mediaGiornaliera, 25); assert.equal(b.maturato, 100); assert.equal(b.mediaGiornaliera, 25); assert.equal(b.previsto, 0, 'mese diverso escluso');
  assert.equal(a.giornateDisponibili, b.giornateDisponibili - 2); assert.equal(a.fabbisognoGiorno, +(890 / a.giornateDisponibili).toFixed(2));
  assert.equal(giornateDisponibili({ indisponibile: ['2027-01-20'] }, { ...cfg(), workSaturdays: false }, '2027-01-31'), 0, 'domenica: nessuna giornata');
});
test('il motore vede il fabbisogno reale: gap / giornate disponibili del singolo autista', () => {
  const c = cfg(), d = [{ id: 'A', nome: 'A', indisponibile: ['2027-01-20', '2027-01-21', '2027-01-22'] }, { id: 'B', nome: 'B' }], eco = economia({ drivers: d, trips: [past('1', 'A', '2027-01-05', 200)], cfg: c, oggi: OGGI }), p = preparaAutisti(d, eco, c);
  for (const [i, e] of eco.entries()) assert.ok(Math.abs(needDaily(c, p[i]) - e.fabbisognoGiorno) < 0.01, e.nome);
  assert.ok(needDaily(c, p[0]) > needDaily(c, p[1]) * 0.8);
});
test('priorità all’autista più distante dall’obiettivo; piano valido e solo bozza', () => {
  const { env, drivers, trips } = mk(), c = cfg(), T = [past('m1', 'A01', '2027-01-04', 900), ...drivers.slice(1).map((d, i) => past('m' + (i + 2), d.id, '2027-01-04', 100))];
  const r = suggerisci({ trips: trips.slice(0, 6), drivers, env, cfg: c, assign: {}, tuttiViaggi: [...T, ...trips.slice(0, 6)], oggi: OGGI });
  assert.equal(r.bozza, true); assert.deepEqual(verify(r.plan, trips.slice(0, 6), env), []);
  const earn = id => r.plan.byDriver.find(b => b.driver.id === id).ev.earn; assert.ok(earn('A01') <= Math.min(...drivers.slice(1).map(d => earn(d.id))) + 1e-9, 'chi è già vicino all’obiettivo riceve meno');
});
test('riequilibrio: riduce la dispersione, non aumenta i non assegnati né la guida a vuoto, risultato valido', () => {
  const { env, drivers, trips } = mk(), c = cfg(), eco = economia({ drivers, trips, cfg: c, oggi: OGGI }), p0 = planTrips(trips, preparaAutisti(drivers, eco, c), env, c);
  const r = riequilibra(p0, trips, preparaAutisti(drivers, eco, c), env, c, eco);
  assert.ok(r.plan.unassigned.length <= p0.unassigned.length && r.plan.kpi.emptyMin <= p0.kpi.emptyMin + 1e-9); assert.deepEqual(verify(r.plan, trips, env), []);
  assert.ok(equita(eco, r.plan.byDriver, c).dev <= equita(eco, p0.byDriver, c).dev + 1e-9);
});
test('avvisi: volume insufficiente e autisti sotto obiettivo segnalati', () => {
  const { env, drivers, trips } = mk(), c = cfg(), r = suggerisci({ trips: trips.slice(0, 3), drivers, env, cfg: c, oggi: OGGI, tuttiViaggi: trips.slice(0, 3) });
  assert.ok(r.avvisi.some(a => a.code === 'VOLUME_INSUFFICIENTE') && r.avvisi.some(a => a.code === 'SOTTO_OBIETTIVO'));
  assert.deepEqual(avvisi([{ id: 'A', nome: 'A', proiezione: 1500, gap: 0, giornateDisponibili: 5 }], { byDriver: [{ driver: { id: 'A' }, ev: { earn: 0 } }], kpi: { missingValue: 0 } }, c), []);
});
test('ricalcolo: restano bloccati solo i viaggi confermati e non modificati; annullati e modificati si riassegnano', () => {
  const { env, drivers, trips } = mk(), c = cfg(), r1 = suggerisci({ trips, drivers, env, cfg: c, oggi: OGGI, tuttiViaggi: trips }), assign = Object.fromEntries(r1.plan.byDriver.flatMap(b => b.trips.map(t => [t.id, b.driver.id])));
  const conf = Object.fromEntries(trips.filter(t => assign[t.id]).map(t => [t.id, firma(t)])), mod = trips.map((t, i) => (i === 0 ? { ...t, ora: '16:00' } : t)).filter((_, i) => i !== 1);
  const L = bloccaConfermati(mod, assign, conf); assert.ok(!(mod[0].id in L) && !(trips[1].id in L)); assert.ok(Object.keys(L).length >= mod.filter(t => assign[t.id]).length - 1);
  const r2 = suggerisci({ trips: mod, drivers, env, cfg: c, oggi: OGGI, tuttiViaggi: mod, locks: L, assign });
  for (const [id, d] of Object.entries(L)) assert.equal(r2.plan.byDriver.find(b => b.trips.some(t => t.id === id))?.driver.id, d);
  assert.deepEqual(verify(r2.plan, mod, env), []);
});
test('container DA RITIRARE (senza numero) restano programmabili e il piano non dipende dal numero', () => {
  const { env, drivers, trips } = mk(), c = cfg(), a = trips.map(({ container, ...t }) => t), r = suggerisci({ trips: a, drivers, env, cfg: c, oggi: OGGI, tuttiViaggi: a }), r2 = suggerisci({ trips: a.map((t, i) => (i % 2 ? { ...t, container: 'MSKU1234560' } : t)), drivers, env, cfg: c, oggi: OGGI, tuttiViaggi: a });
  assert.ok(r.plan.kpi.assigned > 0); assert.deepEqual(r.plan.byDriver.map(b => b.trips.map(t => t.id)), r2.plan.byDriver.map(b => b.trips.map(t => t.id)));
});
test('compensi: nessuna tariffa inventata, viaggi senza tariffa contati', () => {
  const { env, drivers, trips } = mk(), c = cfg(), a = trips.map((t, i) => (i < 3 ? { ...t, valore: null } : t)), r = suggerisci({ trips: a, drivers, env, cfg: c, oggi: OGGI, tuttiViaggi: a });
  assert.equal(r.plan.kpi.missingValue, 3); assert.ok(r.avvisi.some(x => x.code === 'TARIFFE_MANCANTI'));
});
test('apprendimento: previsto vs effettivo da osservazioni reali; stime aggiornabili solo con ≥3 misure; tariffe intatte', async () => {
  const mem = await new Memory(memStore()).load(), idx = Object.freeze({ fares: Object.freeze(new Map([['X', 2000]])), extras: Object.freeze({}) });
  for (const [p, e] of [[60, 70], [60, 80], [60, 75]]) await mem.registerRoute({ a: 'NA', b: 'C1', previsti: p, effettivi: e, origine: 'reale' });
  await mem.registerRoute({ a: 'NA', b: 'C2', previsti: 60, effettivi: 90, origine: 'stima' });
  await mem.registerDwell({ cliente: 'X', sito: 'S', op: 'scarico', data: '2027-01-05', arrivo: '08:00', partenza: '09:30', origine: 'reale', prevista: 60 });
  const s = Object.fromEntries(scostamenti(mem).map(x => [x.grandezza, x]));
  assert.deepEqual([s.percorrenza.n, s.percorrenza.bias, s.percorrenza.stimaAggiornabile], [3, 15, true]); assert.deepEqual([s.permanenza.n, s.permanenza.bias, s.permanenza.stimaAggiornabile], [1, 30, false]);
  assert.deepEqual(scostamenti(null), []); assert.equal(idx.fares.get('X'), 2000);
  assert.deepEqual(combinazioniEfficienti(mem), []);
});
test('navetta: una sola al giorno per autista e regole trasferte (verificatore indipendente) su scenario calibrato', async () => {
  const { scenario52 } = await import('./simulate-v52.mjs'), sc = scenario52(2), c = applyCalibration({ ...DEFAULTS, navettaValue: 10 });
  const r = suggerisci({ trips: sc.trips, drivers: sc.drivers, env: sc.env, cfg: c, oggi: OGGI, tuttiViaggi: sc.trips });
  assert.deepEqual(verify(r.plan, sc.trips, sc.env), []); for (const b of r.plan.byDriver) { const days = b.ev.navs.map(n => Math.floor(n.start / 1440)); assert.equal(new Set(days).size, days.length, 'una navetta al giorno'); }
});
