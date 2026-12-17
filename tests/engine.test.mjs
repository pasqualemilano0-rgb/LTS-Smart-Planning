import test from 'node:test';
import assert from 'node:assert/strict';
import { planTrips, evaluate, normalizeTrip, DEFAULTS, makeEnv } from '../engine.js';
import { demoEnv, demoDrivers, demoTrips } from './sim/demo.js';

const L = [{ id: 'NA', porto: 'NA' }, { id: 'SA', porto: 'SA' }, { id: 'D', porto: null }, { id: 'C', porto: null }];
const tt = { NA: { SA: 60, D: 30, C: 40 }, SA: { D: 50, C: 45 }, D: { C: 20 } };
const env = makeEnv(L, tt), cfg = { ...DEFAULTS };
const drv = { id: 'A', base: 'D', formati: ['40'], compagnie: [] };
const tr = (id, ora, ritiro, extra = {}) => normalizeTrip({ id, cliente: 'c', compagnia: 'X', formato: '40', data: '2026-12-21', ora, tipo: 'sgancio', ritiro, destinazione: 'C', riconsegna: '', valore: 10, ...extra });

test('navetta conteggiata una sola volta al giorno', () => {
  const r = evaluate({ ...drv, base: 'NA' }, [tr('1', '08:00', 'SA', { destinazione: 'NA' }), tr('2', '12:00', 'SA', { destinazione: 'NA' }), tr('3', '16:00', 'SA', { destinazione: 'NA' })], env, cfg);
  assert.ok(r.ok); assert.equal(r.navs.length, 3); assert.equal(r.navs.filter(n => n.credited).length, 1);
  assert.equal(r.earn, 30 + cfg.navettaValue);
});
test('appuntamento irraggiungibile', () => {
  const r = evaluate(drv, [tr('1', '08:00', 'NA'), tr('2', '08:10', 'SA')], env, cfg);
  assert.equal(r.ok, false); assert.equal(r.code, 'APPUNTAMENTO');
});
test('porto chiuso', () => {
  assert.equal(evaluate(drv, [tr('1', '03:00', 'NA')], env, cfg).code, 'PORTO_CHIUSO');
});
test('compatibilità formato', () => {
  assert.equal(evaluate(drv, [tr('1', '09:00', 'C', { formato: '45' })], env, cfg).code, 'COMPAT');
});
test('limite settimanale di guida', () => {
  const big = makeEnv(L, { ...tt, D: { C: 260 } });
  const r = evaluate(drv, [tr('a', '08:00', 'D'), tr('b', '08:00', 'D', { data: '2026-12-22' })], big, { ...cfg, weekDrive: 400 });
  assert.equal(r.ok, false); assert.equal(r.code, 'LIMITE_GUIDA');
});
test('percorrenza mancante non inventata', () => {
  const p = planTrips([{ id: 't', cliente: 'c', compagnia: 'X', formato: '40', data: '2026-12-21', ora: '09:00', tipo: 'sgancio', ritiro: 'C', destinazione: 'SA', valore: 5 }], [drv], makeEnv(L, { NA: { SA: 60, D: 30, C: 40 }, SA: { D: 50 }, D: { C: 20 } }), cfg);
  assert.equal(p.unassigned[0].code, 'PERCORRENZA');
});
test('25 autisti, deterministico, nessun viaggio perso', () => {
  const e = demoEnv(3), d = demoDrivers(25), t = demoTrips(e, 9, 120, 2);
  const a = planTrips(t, d, e, {}), b = planTrips(t, d, e, {});
  assert.equal(a.byDriver.length, 25);
  assert.equal(a.kpi.assigned + a.kpi.unassigned, 120);
  assert.deepEqual(a.byDriver.map(x => x.trips.map(y => y.id)), b.byDriver.map(x => x.trips.map(y => y.id)));
});
