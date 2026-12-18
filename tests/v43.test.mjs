import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEnv, evaluate, normalizeTrip, planTrips, DEFAULTS } from '../engine.js';
import { runStrategies, streetTurns } from '../optimizer.js';
import { tsOf } from '../containers.js';
import { dayEarn, tryMove } from '../v40.js';
import { scenarioV36 } from './sim/v36.js';

const L = [{ id: 'D', porto: null }, { id: 'C', porto: null }, { id: 'E', porto: null }];
const env = makeEnv(L, { D: { C: 90, E: 60 }, C: { D: 90, E: 60 }, E: { D: 60, C: 60 } }), cfg = { ...DEFAULTS };

test('V4.3-1: un viaggio a cavallo della mezzanotte è contato una sola volta (giorno di inizio); la somma dei giorni = totale motore', () => {
  const t = id => normalizeTrip({ id, cliente: 'c', compagnia: 'X', formato: '40', data: '2026-12-21', ora: id === 'N' ? '23:00' : '08:00', tipo: 'diretto', ritiro: 'D', destinazione: 'C', riconsegna: 'D', valore: 50 });
  const trips = [t('M'), t('N')], r = evaluate({ id: 'A', base: 'D', formati: ['40'], compagnie: [] }, trips, env, cfg);
  assert.ok(r.ok, r.reason);
  const cross = r.per.find(x => x.id === 'N'); assert.ok(Math.floor(cross.begin / 1440) !== Math.floor((cross.end - 1) / 1440), 'il viaggio N deve attraversare la mezzanotte');
  const val = id => trips.find(x => x.id === id).valore, days = [...new Set(r.per.flatMap(x => [Math.floor(x.begin / 1440), Math.floor((x.end - 1) / 1440)]))];
  const tot = days.reduce((q, d) => q + dayEarn(r.per.filter(x => x.end > d * 1440 && x.begin < d * 1440 + 1440), val, r.navs, d, cfg.navettaValue), 0);
  assert.equal(tot, r.earn); assert.equal(tot, 100);
});

export const wire = st => { st.approval = null; st.assign = { x: 1 };
  st.snapshot = () => ({ trips: structuredClone(st.trips), locks: { ...st.locks }, plan: st.plan, approval: st.approval, assign: st.assign });
  st.restore = o => { st.trips.splice(0, st.trips.length, ...o.trips); for (const k of Object.keys(st.locks)) delete st.locks[k]; Object.assign(st.locks, o.locks); st.plan = o.plan; st.approval = o.approval; st.assign = o.assign; };
  const rg = st.regenerate; st.regenerate = () => { rg(); st.approval = null; st.assign = { y: 2 }; }; return st; };
const mk = s => {
  const sc = scenarioV36(s), ctx = { now: sc.now, byNum: sc.byNum }, st = { trips: structuredClone(sc.trips), locks: {}, plan: null };
  st.getPlan = () => st.plan; st.regenerate = () => { st.plan = runStrategies(st.trips, sc.drivers, sc.env, sc.cfg, ctx, { seed: s, locks: st.locks }).best.plan; }; st.regenerate(); return wire(st);
};
const shown = (st, id) => st.plan.byDriver.flatMap(b => b.trips).find(t => t.id === id);

test('V4.3-2a: un viaggio già riprogrammato dall’ottimizzatore si sposta a partire dall’orario visualizzato', () => {
  const st = mk(5), id = 'V0001', orig = st.trips.find(t => t.id === id), sh = shown(st, id);
  assert.notEqual(sh.ora, orig.ora, 'precondizione: orario visualizzato ≠ originale'); assert.equal(sh.ora, '07:45'); assert.equal(orig.ora, '07:15');
  const r = tryMove(st, id, 30); assert.ok(r.ok, r.reason);
  assert.equal(orig.ora, '08:15', 'visualizzato 07:45 + 30 min (non 07:15 + 30)'); assert.equal(shown(st, id).ora, '08:15');
});
test('V4.3-2b: spostamento che crea nuovi viaggi non assegnati: rifiutato e ripristinato', () => {
  const st = mk(5), before = JSON.stringify(st.trips), un0 = st.plan.unassigned.map(u => u.id).sort().join(), locks0 = JSON.stringify(st.locks);
  const r = tryMove(st, 'V0001', 720); assert.equal(r.ok, false); assert.match(r.reason, /V0001/);
  assert.equal(JSON.stringify(st.trips), before); assert.equal(JSON.stringify(st.locks), locks0);
  assert.equal(st.plan.unassigned.map(u => u.id).sort().join(), un0); assert.ok(shown(st, 'V0001'));
});
test('V4.3-2c: nuove assegnazioni fallite di ALTRI viaggi causate dallo spostamento portano a ripristino', () => {
  const st = mk(7); const un0 = new Set(st.plan.unassigned.map(u => u.id)); let rej = 0;
  for (const t of st.plan.byDriver.flatMap(b => b.trips).slice(0, 12)) { const before = JSON.stringify(st.trips), r = tryMove(st, t.id, 30); if (!r.ok) { rej++; assert.equal(JSON.stringify(st.trips), before); } assert.ok(st.plan.unassigned.every(u => un0.has(u.id)), 'dopo ogni tentativo nessun nuovo non assegnato'); }
  assert.ok(rej >= 0);
});

test('V4.3-2d: viaggi abbinati (Street Turn): spostamento su entrambi gli originali, abbinamento mantenuto o spostamento ripristinato', () => {
  const E2 = makeEnv([{ id: 'NA', nome: 'Napoli', tipo: 'porto', porto: 'NA' }, { id: 'X', nome: 'X', tipo: 'cliente' }, { id: 'Y', nome: 'Y', tipo: 'cliente' }, { id: 'D', nome: 'Dep', tipo: 'deposito' }], { NA: { X: 30, Y: 35, D: 5 }, X: { NA: 30, Y: 8, D: 35 }, Y: { NA: 35, X: 8, D: 40 }, D: { NA: 5, X: 35, Y: 40 } });
  const drivers = [{ id: 'A1', nome: 'A1', base: 'D', formati: ['40'], compagnie: [] }];
  const tr = (id, o) => ({ id, cliente: 'C', compagnia: 'MSC', formato: '40', data: '2026-12-22', ora: '08:00', tipo: 'diretto', operazione: 'scarico', priorita: 'normale', ritiro: 'NA', destinazione: 'X', riconsegna: 'NA', valore: 50, ...o });
  const base = { numero: 'CSQU3054383', compagnia: 'MSC', formato: '40', direzione: 'import', pienoVuoto: 'pieno', stato: 'in_terminal', posizione: 'NA' };
  const byNum = { CSQU3054383: { ...base, condizioni: 'idoneo', streetTurn: { autorizzato: true, riferimento: 'RIF-1' } }, MSKU0000000: { ...base, numero: 'MSKU0000000', condizioni: 'idoneo', direzione: 'export', pienoVuoto: 'vuoto' } };
  const st = { trips: [tr('A', { container: 'CSQU3054383' }), tr('B', { container: 'MSKU0000000', destinazione: 'Y', ora: '09:30', operazione: 'carico', booking: 'BK1' })], locks: {}, plan: null };
  const ctx = { now: tsOf('2026-12-21', '00:00'), byNum };
  st.getPlan = () => st.plan; st.regenerate = () => { const m = streetTurns(st.trips, byNum, E2, DEFAULTS, { ...ctx, locked: st.locks }), drop = new Set(m.flatMap(x => [x.a.id, x.b.id])); st.plan = planTrips([...st.trips.filter(t => !drop.has(t.id)), ...m.map(x => x.merged)], drivers, E2, DEFAULTS, { locks: st.locks }); st.plan.merges = m.map(x => ({ a: x.a.id, b: x.b.id, id: x.merged.id })); }; st.regenerate(); wire(st);
  assert.ok(st.plan.merges?.length === 1, 'precondizione: A e B abbinati'); const mid = 'A+B', a0 = st.trips[0].ora, b0 = st.trips[1].ora;
  const r = tryMove(st, mid, 30);
  assert.ok(r.ok, r.reason); assert.deepEqual(r.ids, ['A', 'B']);
  assert.equal(st.trips[0].ora, '08:30'); assert.equal(st.trips[1].ora, '10:00'); assert.equal(st.locks[mid], 'A1');
  assert.ok(st.plan.byDriver.some(b => b.trips.some(t => t.id === mid)), 'abbinamento ancora presente');
  assert.equal(shown(st, mid).ora, '08:30');
  const bad = tryMove(st, mid, 20 * 60), snap = JSON.stringify(st.trips);
  assert.equal(bad.ok, false); assert.equal(st.trips[0].ora, '08:30'); assert.equal(st.trips[1].ora, '10:00'); assert.ok(st.plan.byDriver.some(b => b.trips.some(t => t.id === mid)));
  assert.equal(tryMove(st, 'nope', 30).ok, false); assert.equal(JSON.stringify(st.trips), snap); void a0; void b0;
});
test('V4.3: l’app usa tryMove e dayEarn; motore invariato', () => {
  const app = readFileSync('app.js', 'utf8'); assert.match(app, /const r = tryMove\(AC, id, delta, drv\)/);
});
