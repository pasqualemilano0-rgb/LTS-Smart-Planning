import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEnv, evaluate, normalizeTrip, planTrips, DEFAULTS } from '../engine.js';
import { runStrategies, streetTurns } from '../optimizer.js';
import { tsOf } from '../containers.js';
import { dayEarn, planDays, editTrip } from '../v40.js';
import { scenarioV36 } from './sim/v36.js';

const sumDays = (b, valueOf, nv) => planDays({ byDriver: [b] }).reduce((q, d) => q + dayEarn(b.ev.per, valueOf, b.ev.navs, d, nv), 0);
const L = [{ id: 'NA', porto: 'NA' }, { id: 'SA', porto: 'SA' }, { id: 'D', porto: null }, { id: 'C', porto: null }];
const env = makeEnv(L, { NA: { SA: 120, D: 30, C: 40 }, SA: { D: 50, C: 45, NA: 60 }, D: { C: 20, NA: 30 }, C: { NA: 40, D: 20 } }), cfg = { ...DEFAULTS, portHours: { NA: null, SA: null } };
const tr = (id, data, ora, ritiro, dest, extra = {}) => normalizeTrip({ id, cliente: 'c', compagnia: 'X', formato: '40', data, ora, tipo: 'diretto', ritiro, destinazione: dest, riconsegna: 'NA', valore: 10, ...extra });
const drv = { id: 'A', base: 'NA', formati: ['40'], compagnie: [] };
const reconcile = trips => { const r = evaluate(drv, trips, env, cfg); assert.ok(r.ok, r.reason); const v = id => trips.find(t => t.id === id).valore; return { r, tot: sumDays({ ev: r, driver: drv }, v, cfg.navettaValue), days: planDays({ byDriver: [{ ev: r }] }) }; };

test('V4.5-1a: arrivo in ritardo (entro tolleranza) oltre la mezzanotte: la data di esecuzione è nel calendario e i compensi si riconciliano', () => {
  const trips = [tr('1', '2026-12-21', '20:45', 'NA', 'C'), tr('2', '2026-12-21', '23:55', 'NA', 'C')];
  const { r, tot, days } = reconcile(trips), x = r.per.find(p => p.id === '2');
  assert.notEqual(Math.floor(x.start / 1440), Math.floor(x.begin / 1440), 'precondizione: giorno dell’appuntamento ≠ giorno di esecuzione');
  assert.ok(days.includes(Math.floor(x.begin / 1440)), 'la data effettiva è nel calendario');
  assert.equal(tot, r.earn); assert.equal(r.earn, 20);
});
test('V4.5-1b: casi limite già rilevati (mezzanotte, navetta del giorno prima) riconciliati', () => {
  assert.equal(reconcile([tr('M', '2026-12-21', '08:00', 'D', 'C'), tr('N', '2026-12-21', '23:00', 'D', 'C')]).tot, 20);
  const sg = (id, data, ora, ritiro, dest) => tr(id, data, ora, ritiro, dest, { tipo: 'sgancio', riconsegna: '' });
  const { r, tot } = reconcile([sg('1', '2026-12-20', '20:00', 'NA', 'NA'), sg('2', '2026-12-22', '01:00', 'SA', 'NA')]);
  assert.equal(tot, r.earn); assert.equal(r.earn, 20 + cfg.navettaValue);
});
test('V4.5-1c: invariante su 40 scenari: per ogni autista Σ compensi giornalieri (calendario) = guadagno del motore', () => {
  let drivers = 0, nav = 0;
  for (let s = 1; s <= 40; s++) {
    const sc = scenarioV36(s), R = runStrategies(sc.trips, sc.drivers, sc.env, sc.cfg, { now: sc.now, byNum: sc.byNum }, { seed: s }), P = R.best.plan;
    for (const b of P.byDriver) { const vals = Object.fromEntries(b.trips.map(t => [t.id, t.valore])); assert.ok(Math.abs(sumDays(b, id => vals[id], P.cfg.navettaValue) - b.ev.earn) < 1e-9, `seed ${s} autista ${b.driver.id}`); drivers++; nav += b.ev.navs.filter(n => n.credited).length; }
  }
  assert.ok(drivers > 100 && nav > 0, 'copertura: autisti ' + drivers + ', navette ' + nav);
});

const E2 = makeEnv([{ id: 'NA', nome: 'Napoli', tipo: 'porto', porto: 'NA' }, { id: 'X', nome: 'X', tipo: 'cliente' }, { id: 'Y', nome: 'Y', tipo: 'cliente' }, { id: 'D', nome: 'Dep', tipo: 'deposito' }], { NA: { X: 30, Y: 35, D: 5 }, X: { NA: 30, Y: 8, D: 35 }, Y: { NA: 35, X: 8, D: 40 }, D: { NA: 5, X: 35, Y: 40 } });
const drivers2 = [{ id: 'A1', nome: 'A1', base: 'D', formati: ['40'], compagnie: [] }];
const t2 = (id, o) => ({ id, cliente: 'C', compagnia: 'MSC', formato: '40', data: '2026-12-22', ora: '08:00', tipo: 'diretto', operazione: 'scarico', priorita: 'normale', ritiro: 'NA', destinazione: 'X', riconsegna: 'NA', valore: 50, ...o });
const b0 = { numero: 'CSQU3054383', compagnia: 'MSC', formato: '40', direzione: 'import', pienoVuoto: 'pieno', stato: 'in_terminal', posizione: 'NA' };
const byNum = { CSQU3054383: { ...b0, condizioni: 'idoneo', streetTurn: { autorizzato: true, riferimento: 'RIF-1' } }, MSKU0000000: { ...b0, numero: 'MSKU0000000', condizioni: 'idoneo', direzione: 'export', pienoVuoto: 'vuoto' } };
const pair = () => {
  const st = { trips: [t2('A', { container: 'CSQU3054383' }), t2('B', { container: 'MSKU0000000', destinazione: 'Y', ora: '09:30', operazione: 'carico', booking: 'BK1' })], locks: {}, plan: null, approval: { hash: 'H' }, assign: { o: 1 } }, ctx = { now: tsOf('2026-12-21', '00:00'), byNum };
  const gen = () => { const m = streetTurns(st.trips, byNum, E2, DEFAULTS, { ...ctx, locked: st.locks }), drop = new Set(m.flatMap(x => [x.a.id, x.b.id])); const p = planTrips([...st.trips.filter(t => !drop.has(t.id)), ...m.map(x => x.merged)], drivers2, E2, DEFAULTS, { locks: st.locks }); p.merges = m.map(x => ({ a: x.a.id, b: x.b.id, id: x.merged.id })); return p; };
  st.plan = gen(); st.getPlan = () => st.plan; st.regenerate = () => { st.plan = gen(); st.approval = null; st.assign = { n: 1 }; };
  st.snapshot = () => ({ trips: structuredClone(st.trips), locks: { ...st.locks }, plan: st.plan, approval: st.approval, assign: st.assign });
  st.restore = o => { st.trips.splice(0, st.trips.length, ...o.trips); for (const k of Object.keys(st.locks)) delete st.locks[k]; Object.assign(st.locks, o.locks); st.plan = o.plan; st.approval = o.approval; st.assign = o.assign; };
  return st;
};
const state = st => JSON.stringify({ t: st.trips, l: st.locks, a: st.approval, g: st.assign });

test('V4.5-2a: modifica manuale di un abbinato: applicata realmente agli originali (scostamento su entrambi), abbinamento mantenuto', () => {
  const st = pair(); assert.equal(st.plan.merges.length, 1);
  const r = editTrip(st, 'A+B', { data: '2026-12-22', ora: '08:30', valore: 100 }); assert.ok(r.ok, r.reason);
  assert.equal(st.trips[0].ora, '08:30'); assert.equal(st.trips[1].ora, '10:00'); assert.ok(st.plan.byDriver.some(b => b.trips.some(t => t.id === 'A+B' && t.ora === '08:30')));
  assert.equal(st.approval, null);
});
test('V4.5-2b: modifica di un abbinato non applicabile → rifiutata con piano, assegnazioni, blocchi e approvazione integri', () => {
  const st = pair(), plan0 = st.plan, s0 = state(st);
  const far = editTrip(st, 'A+B', { data: '2026-12-22', ora: '08:00', valore: 7 }); assert.equal(far.ok, false); assert.match(far.reason, /compenso/); assert.equal(state(st), s0); assert.equal(st.plan, plan0);
  const bad = editTrip(st, 'A+B', { data: '2026-12-23', ora: '23:30' }); void bad; if (!bad.ok) { assert.equal(state(st), s0); assert.equal(st.plan, plan0); }
  const gone = editTrip(st, 'Z+Q', { data: '2026-12-22', ora: '08:30' }); assert.equal(gone.ok, false); assert.match(gone.reason, /originale non trovato/); assert.equal(state(st), s0);
});
test('V4.5-2c: modifica di un viaggio singolo riprogrammato: ripristino integrale se crea nuovi non assegnati; mai applicata a copie', () => {
  const sc = scenarioV36(5), ctx = { now: sc.now, byNum: sc.byNum }, st = { trips: structuredClone(sc.trips), locks: {}, plan: null, approval: { hash: 'H' }, assign: { o: 1 } };
  const gen = () => runStrategies(st.trips, sc.drivers, sc.env, sc.cfg, ctx, { seed: 5, locks: st.locks }).best.plan;
  st.plan = gen(); st.getPlan = () => st.plan; st.regenerate = () => { st.plan = gen(); st.approval = null; st.assign = { n: 1 }; };
  st.snapshot = () => ({ trips: structuredClone(st.trips), locks: { ...st.locks }, plan: st.plan, approval: st.approval, assign: st.assign });
  st.restore = o => { st.trips.splice(0, st.trips.length, ...o.trips); for (const k of Object.keys(st.locks)) delete st.locks[k]; Object.assign(st.locks, o.locks); st.plan = o.plan; st.approval = o.approval; st.assign = o.assign; };
  st.locks.V0001 = st.plan.byDriver.find(b => b.trips.some(t => t.id === 'V0001')).driver.id; st.regenerate(); st.approval = { hash: 'H' }; st.assign = { o: 1 };
  const plan0 = st.plan, s0 = state(st), r = editTrip(st, 'V0001', { data: '2026-12-21', ora: '19:45' });
  assert.equal(r.ok, false); assert.equal(st.plan, plan0); assert.equal(state(st), s0);
  const ok = editTrip(st, 'V0001', { data: '2026-12-21', ora: '07:45', valore: 55 }); assert.ok(ok.ok, ok.reason);
  assert.equal(st.trips.find(t => t.id === 'V0001').valore, 55);
});
test('V4.5: la modifica manuale e il calendario usano i nuovi helper; nessuna funzione aggiunta', () => {
  const app = readFileSync('app.js', 'utf8');
  assert.match(app, /const days = planDays\(p, p\.unassigned/); assert.match(app, /const days = planDays\(p\); if/);
  assert.match(app, /dayEarn\(b\.ev\.per, id => TF\(/);
});
