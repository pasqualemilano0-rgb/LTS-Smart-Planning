import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEnv, evaluate, normalizeTrip, DEFAULTS } from '../engine.js';
import { runStrategies } from '../optimizer.js';
import { dayEarn, atomically, tryMove } from '../v40.js';
import { scenarioV36 } from './sim/v36.js';

test('V4.4-1: i compensi giornalieri visualizzati si riconciliano col totale del motore, anche con navetta iniziata il giorno precedente', () => {
  const L = [{ id: 'NA', porto: 'NA' }, { id: 'SA', porto: 'SA' }, { id: 'D', porto: null }, { id: 'C', porto: null }];
  const env = makeEnv(L, { NA: { SA: 120, D: 30, C: 40 }, SA: { D: 50, C: 45, NA: 60 }, D: { C: 20 } }), cfg = { ...DEFAULTS, portHours: { NA: null, SA: null } };
  const tr = (id, data, ora, ritiro, dest) => normalizeTrip({ id, cliente: 'c', compagnia: 'X', formato: '40', data, ora, tipo: 'sgancio', ritiro, destinazione: dest, riconsegna: '', valore: 10 });
  const trips = [tr('1', '2026-12-20', '20:00', 'NA', 'NA'), tr('2', '2026-12-22', '01:00', 'SA', 'NA')];
  const r = evaluate({ id: 'A', base: 'NA', formati: ['40'], compagnie: [] }, trips, env, cfg); assert.ok(r.ok, r.reason);
  const shown = [...new Set(r.per.map(x => Math.floor(x.begin / 1440)))], nav = r.navs.find(n => n.credited);
  assert.ok(nav && !shown.includes(nav.day), 'precondizione: la navetta parte in un giorno in cui l’autista non ha viaggi visualizzati');
  const val = id => trips.find(t => t.id === id).valore;
  const tot = shown.reduce((q, d) => q + dayEarn(r.per, val, r.navs, d, cfg.navettaValue), 0);
  assert.equal(tot, r.earn); assert.equal(r.earn, 20 + cfg.navettaValue);
  assert.equal(dayEarn(r.per, val, r.navs, shown[1], cfg.navettaValue), 10 + cfg.navettaValue, 'la navetta appartiene al giorno del viaggio che la origina');
});

const mk = s => {
  const sc = scenarioV36(s), ctx = { now: sc.now, byNum: sc.byNum }, st = { trips: structuredClone(sc.trips), locks: {}, plan: null, approval: { hash: 'H', at: 'ieri' }, assign: { orig: 1 } };
  const gen = () => runStrategies(st.trips, sc.drivers, sc.env, sc.cfg, ctx, { seed: s, locks: st.locks }).best.plan;
  st.getPlan = () => st.plan; st.plan = gen();
  st.regenerate = () => { st.plan = gen(); st.approval = null; st.assign = { rigenerato: 1 }; };
  st.snapshot = () => ({ trips: structuredClone(st.trips), locks: { ...st.locks }, plan: st.plan, approval: st.approval, assign: st.assign });
  st.restore = o => { st.trips.splice(0, st.trips.length, ...o.trips); for (const k of Object.keys(st.locks)) delete st.locks[k]; Object.assign(st.locks, o.locks); st.plan = o.plan; st.approval = o.approval; st.assign = o.assign; };
  return st;
};
const state = st => JSON.stringify({ t: st.trips, l: st.locks, a: st.approval, g: st.assign });

test('V4.4-2a: spostamento rifiutato = ripristino integrale (piano, assegnazioni, blocchi, approvazione, viaggi)', () => {
  const st = mk(5), plan0 = st.plan, s0 = state(st);
  const r = tryMove(st, 'V0001', 720); assert.equal(r.ok, false);
  assert.equal(st.plan, plan0, 'stesso oggetto piano precedente'); assert.equal(state(st), s0);
  assert.deepEqual(st.approval, { hash: 'H', at: 'ieri' }); assert.deepEqual(st.assign, { orig: 1 });
});
test('V4.4-2b: spostamento accettato invalida l’approvazione precedente (comportamento invariato)', () => {
  const st = mk(5), r = tryMove(st, 'V0001', 30); assert.ok(r.ok, r.reason); assert.equal(st.approval, null);
});
test('V4.4-2c: modifica manuale protetta allo stesso modo: rifiutata → ripristino integrale; valida → applicata', () => {
  const st2 = mk(5); st2.locks.V0001 = st2.plan.byDriver.find(b => b.trips.some(t => t.id === 'V0001')).driver.id; st2.regenerate(); st2.approval = { hash: 'H', at: 'ieri' }; st2.assign = { orig: 1 };
  const p2 = st2.plan, s2 = state(st2);
  const r2 = atomically(st2, () => { const x = st2.trips.find(y => y.id === 'V0001'); x.ora = '19:45'; });
  assert.equal(r2.ok, false); assert.ok(r2.fresh); assert.equal(st2.plan, p2); assert.equal(state(st2), s2);
  const r3 = atomically(st2, () => { st2.trips.find(y => y.id === 'V0001').ora = '07:45'; }); assert.ok(r3.ok); assert.equal(st2.trips.find(y => y.id === 'V0001').ora, '07:45'); assert.equal(st2.approval, null);
});
test('V4.4: l’app usa lo snapshot atomico per spostamenti e modifica manuale', () => {
  const app = readFileSync('app.js', 'utf8');
  assert.match(app, /const AC = \{[\s\S]*snapshot:[\s\S]*approval: S\.approval[\s\S]*restore:/);
  assert.match(app, /atomically\(AC, \(\) => \{ t\.data = nd; t\.ora = no;/); assert.match(app, /Modifica rifiutata/);
});
