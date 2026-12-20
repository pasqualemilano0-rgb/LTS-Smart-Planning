import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS } from '../engine.js';
import { demoEnv, demoDrivers, demoTrips } from './sim/demo.js';
import { applyCalibration } from '../calibration.js';
import { suggerisci } from '../assign53.mjs';
import { vincoliSemirimorchio, completaPiano, violazioni, sganciaAggancia } from '../autisti.js';
import { effettivi, valida } from '../sostituzioni53.mjs';
const cfg = applyCalibration({ ...DEFAULTS }), OGGI = '2027-01-11';
const run = drivers => { const env = demoEnv(7), trips = demoTrips(env, 11, 14, 2, '2027-01-12', { sgancio: 0.5 }), vin = vincoliSemirimorchio(trips, drivers, env, cfg, {}), r = suggerisci({ trips: vin.trips, drivers, env, cfg, assign: {}, locks: vin.locks, oggi: OGGI, tuttiViaggi: [] }); completaPiano(r.plan, vin); return { plan: r.plan, vin, trips }; };
test('suggerisci: con semirimorchio "Sì" nessun sgancio/aggancio, vincolo prima dell’ottimizzazione economica', () => {
  const D = demoDrivers(6).map((d, i) => ({ ...d, semirimorchio: i < 3 })), { plan, trips } = run(D);
  assert.ok(trips.some(sganciaAggancia), 'scenario con sganci');
  assert.deepEqual(violazioni(plan), []);
  for (const b of plan.byDriver) if (b.driver.semirimorchio) assert.equal(b.trips.filter(sganciaAggancia).length, 0, b.driver.nome);
});
test('sostituzione temporanea: il semirimorchio cambia solo nel periodo e il vincolo segue', () => {
  const base = demoDrivers(6).map(d => ({ ...d, semirimorchio: true })), s = valida({ autista: base[0].id, tipo: 'semirimorchio', valore: 'no', dal: '2027-01-12', al: '2027-01-30' }, base, []).ok;
  const dentro = effettivi(base, [s], '2027-01-15'), fuori = effettivi(base, [s], '2027-02-15');
  assert.equal(dentro[0].semirimorchio, false); assert.equal(fuori[0].semirimorchio, true);
  const { plan, trips } = run(dentro); assert.deepEqual(violazioni(plan), []);
  const sg = plan.byDriver.flatMap(b => b.trips.filter(sganciaAggancia).map(() => b.driver.id)); assert.ok(sg.every(id => id === base[0].id), 'solo l’autista senza semirimorchio nel periodo fa sganci'); void trips;
});
