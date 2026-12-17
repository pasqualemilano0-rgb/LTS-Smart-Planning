import { planTrips, evaluate, normalizeTrip, compat } from '../engine.js';
import { runStrategies } from '../optimizer.js';
import { scenarioV30 } from './sim/v30.js';
/** Riferimento esatto (enumerazione) su scenari minuscoli: confronta il numero di viaggi assegnati. */
export function exact(trips, drivers, env, cfg) {
  const T = trips.map(normalizeTrip).sort((a, b) => a.start - b.start); let best = 0;
  const seqs = Object.fromEntries(drivers.map(d => [d.id, []]));
  (function rec(i, n) {
    if (n + (T.length - i) <= best) return; if (i === T.length) { best = Math.max(best, n); return; }
    for (const d of drivers) { if (!compat(d, T[i])) continue; const arr = [...seqs[d.id], T[i]]; if (evaluate(d, arr, env, cfg).ok) { const o = seqs[d.id]; seqs[d.id] = arr; rec(i + 1, n + 1); seqs[d.id] = o; } }
    rec(i + 1, n);
  })(0, 0);
  return best;
}
const N = +process.argv[2] || 300; let gapB = 0, gapA = 0, opt = 0, optA = 0, tot = 0, bad = 0;
for (let s = 1; s <= N; s++) {
  const sc = scenarioV30(s * 7), ts = sc.trips.filter(t => !t.id.startsWith('X') && !t.id.startsWith('S')).slice(0, 7).map(({ finestra, container, ...t }) => t), dr = sc.drivers.slice(0, 2);
  const ex = exact(ts, dr, sc.env, sc.cfg), base = planTrips(ts, dr, sc.env, sc.cfg).kpi.assigned, R = runStrategies(ts, dr, sc.env, sc.cfg, { now: sc.now, byNum: {} }, { seed: s, only: ['base', 'alns'] }), al = R.risultati.find(r => r.id === 'alns').plan.kpi.assigned, bst = R.best.plan.kpi.assigned;
  if (base > ex || al > ex || bst > ex) bad++; tot++; gapB += ex - base; gapA += ex - Math.max(al, bst); if (base === ex) opt++; if (Math.max(al, bst) === ex) optA++;
}
console.log(JSON.stringify({ scenariPiccoli: tot, viaggiPerScenario: 7, autisti: 2, baseOttima: opt, alnsOMiglioreOttima: optA, gapMedioBase: +(gapB / tot).toFixed(3), gapMedioAlnsMigliore: +(gapA / tot).toFixed(3), superioriAllEsatto: bad }));
