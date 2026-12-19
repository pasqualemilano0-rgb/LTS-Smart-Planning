import test from 'node:test';
import assert from 'node:assert/strict';
import { run52, scenario52 } from './simulate-v52.mjs';
import { planTrips, DEFAULTS } from '../engine.js';
import { applyCalibration } from '../calibration.js';

test('V5.2: 6 scenari × 25 autisti, nessuna violazione, piano indipendente dal numero container', () => {
  const { fail, summary } = run52(6); assert.deepEqual(fail, []); assert.equal(summary.autisti, 25); assert.ok(summary.senzaNumero > 0);
});
test('V5.2: obiettivi 35 €/giorno e 980 €/mese nel piano; ritiro presso terminal/deposito con guida a vuoto', () => {
  const sc = scenario52(3), p = planTrips(sc.trips, sc.drivers, sc.env, applyCalibration({ ...DEFAULTS }));
  assert.equal(p.kpi.targetDay, 38.57); assert.equal(p.kpi.targetMonth, 980); assert.ok(p.kpi.monthProjection > 0);
  const pend = new Set(sc.trips.filter(t => !t.container).map(t => t.id));
  const segs = p.byDriver.flatMap(b => b.ev.seg).filter(g => g.k === 'guida-vuoto' && pend.has(g.trip));
  assert.ok(pend.size > 0 && p.byDriver.some(b => b.trips.some(t => pend.has(t.id))), 'viaggi senza numero assegnati');
  assert.ok(segs.length > 0, 'trasferimento a vuoto verso terminal/deposito per il ritiro');
});
