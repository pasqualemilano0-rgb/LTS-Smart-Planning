import { writeFileSync } from 'node:fs';
import { planTrips, makeEnv } from '../engine.js';
import { runStrategies, planMetrics } from '../optimizer.js';
import { scenarioV30 } from './sim/v30.js';
import { train, replay } from './sim/simulation.js';
import { verify3 } from './verify3.mjs';
/** Pianificazione con ETA appreso (quantile P50/P80) vs matrice statica, stessi scenari e semi. Addestramento ≠ validazione. Solo test. */
const N = +process.argv[2] || 10000, OUT = process.argv[3], from = +process.argv[4] || 1, NT = [0, 3, 10, 30];
const A = {}, fails = [], t0 = Date.now(), add = (g, m, v) => { (A[g] ||= {})[m] = (A[g][m] || 0) + v; };
for (let s = from; s < from + N; s++) {
  const sc = scenarioV30(s), nTrain = NT[s % 4], mem = await train(sc.env, sc.truth, nTrain, s * 17), plain = sc.env, ctx = { now: sc.now, byNum: sc.byNum };
  const mk = h => makeEnv(plain.locations, plain.tt, h ? { adj: h } : {});
  const V = { statico: null, 'media(V2)': mem.adjHook(), 'P50': mem.etaHook(0.5), 'P80': mem.etaHook(0.8) };
  for (const [name, hook] of Object.entries(V)) {
    const env = mk(hook); let plan, ms = Date.now();
    const b = runStrategies(sc.trips, sc.drivers, env, sc.cfg, ctx, { only: ['base'], seed: s }).risultati[0]; plan = b.plan; ms = Date.now() - ms;
    for (const e of verify3(plan, b.trips, env, sc.trailers, sc.byNum)) fails.push(`s${s} ${name}: ${e}`);
    const rp = replay(plan, plain, sc.truth, s * 5), m = b.m;
    for (const g of ['ALL', 'n' + nTrain]) { const k = g + '|' + name; add(k, 'n', 1); add(k, 'punt', rp.puntuali); add(k, 'ritardo', rp.ritardoMedio); add(k, 'nonAss', m.nonAssegnati); add(k, 'vuoto', m.vuotoMin); add(k, 'attesa', m.attesaMin); add(k, 'cv', m.cvGuadagno); add(k, 'stdOre', m.stdOre); add(k, 'ms', ms); add(k, 'mae', rp.maeDwell ?? 0); }
  }
  { const env = mk(mem.etaHook(0.8)); const R = runStrategies(sc.trips, sc.drivers, env, sc.cfg, ctx, { only: ['alns'], seed: s }), r = R.risultati[0]; for (const e of verify3(r.plan, r.trips, env, sc.trailers, sc.byNum)) fails.push(`s${s} alns+P80: ${e}`); const rp = replay(r.plan, plain, sc.truth, s * 5); for (const g of ['ALL', 'n' + nTrain]) { const k = g + '|ALNS+P80'; add(k, 'n', 1); add(k, 'punt', rp.puntuali); add(k, 'ritardo', rp.ritardoMedio); add(k, 'nonAss', r.m.nonAssegnati); add(k, 'vuoto', r.m.vuotoMin); add(k, 'attesa', r.m.attesaMin); add(k, 'cv', r.m.cvGuadagno); add(k, 'stdOre', r.m.stdOre); add(k, 'ms', r.ms); add(k, 'mae', 0); } }
}
const out = { scenari: N, violazioni: fails.length, durataSec: +((Date.now() - t0) / 1000).toFixed(1), A };
if (OUT) writeFileSync(OUT, JSON.stringify(out)); console.log(JSON.stringify({ ...out, A: undefined }));
if (fails.length) { console.error(fails.slice(0, 20).join('\n')); process.exit(1); }
