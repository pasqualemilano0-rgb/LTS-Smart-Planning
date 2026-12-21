import test from 'node:test';
import assert from 'node:assert/strict';
import { planTrips, DEFAULTS } from '../engine.js';
import { scenario52, IPOTESI } from './simulate-v52.mjs';
import { stato53, IPOTESI53 } from './simulate-v53.mjs';
import { verify } from './verify.mjs';
import { applyCalibration } from '../calibration.js';
import { suggerisci, economia, preparaAutisti, migliora } from '../assign53.mjs';
/** Audit V5.3: il miglioramento a valle non aumenta non assegnati né guida a vuoto e non viola i vincoli (stessi scenari del confronto). */
test('migliora: mai peggio del piano di partenza su non assegnati e vuoto, nessuna violazione normativa', () => {
  const cfg = applyCalibration({ ...DEFAULTS, navettaValue: IPOTESI.valoreNavetta });
  for (const s of [1, 2, 3]) {
    const sc = scenario52(s), st = stato53(s, sc), eco = economia({ drivers: st.drivers, trips: st.tuttiViaggi, assign: st.assign, cfg, oggi: IPOTESI53.oggi }), prep = preparaAutisti(st.drivers, eco, cfg), p0 = planTrips(sc.trips, prep, sc.env, cfg);
    const r = migliora(p0, sc.trips, prep, sc.env, cfg, eco); assert.ok(r.plan.unassigned.length <= p0.unassigned.length, 's' + s);
    if (r.plan !== p0) assert.ok(r.plan.unassigned.length < p0.unassigned.length || r.plan.kpi.emptyMin < p0.kpi.emptyMin, 'miglioramento reale'); assert.deepEqual(verify(r.plan, sc.trips, sc.env), []);
    const g = suggerisci({ trips: sc.trips, drivers: st.drivers, env: sc.env, cfg, assign: st.assign, tuttiViaggi: [...st.tuttiViaggi, ...sc.trips], oggi: IPOTESI53.oggi }); assert.deepEqual(verify(g.plan, sc.trips, sc.env), []);
  }
});
