import { writeFileSync } from 'node:fs';
import { planTrips, normalizeTrip } from '../engine.js';
import { runStrategies, planMetrics } from '../optimizer.js';
import { scenarioV24 } from './sim/v24.js';
import { verify } from './verify.mjs';
import { tsOf } from '../containers.js';

const N = +process.argv[2] || 5000, OUT = process.argv[3], from = +process.argv[4] || 1;
const rows = [], fails = [], t0 = Date.now(), mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const KEYS = ['nonAssegnati', 'vuotoMin', 'attesaMin', 'stdGuadagno', 'cvGuadagno', 'stdOre', 'aRischio', 'penale', 'penaleIncognita', 'scadenzeInRischio'];
let merges = 0, stBad = 0, winMoves = 0, chosen = {};
for (let s = from; s < from + N; s++) {
  const sc = scenarioV24(s), ctx = { now: sc.now, byNum: sc.byNum };
  const env = sc.env;
  const base = planTrips(sc.trips, sc.drivers, env, sc.cfg);
  const bm = planMetrics(base, { ...ctx, trips: sc.trips, byId: Object.fromEntries(sc.trips.map(t => [t.id, t])) });
  for (const e of verify(base, sc.trips, env)) fails.push(`s${s} base: ${e}`);
  const R = runStrategies(sc.trips, sc.drivers, env, sc.cfg, ctx);
  chosen[R.best.id] = (chosen[R.best.id] || 0) + 1;
  for (const r of R.risultati) {
    for (const e of verify(r.plan, r.trips, env)) fails.push(`s${s} ${r.id}: ${e}`);
    const ids = new Set(); for (const b of r.plan.byDriver) for (const t of b.trips) ids.add(t.id); for (const u of r.plan.unassigned) ids.add(u.id);
    for (const m of r.plan.merges || []) { merges++; const c = sc.byNum[m.container]; if (!c?.streetTurn?.autorizzato || !c.streetTurn.riferimento) { stBad++; fails.push(`s${s} ${r.id}: street turn senza autorizzazione ${m.id}`); } if (!(m.save > 0)) fails.push(`s${s} street turn senza risparmio`); }
    const byId = Object.fromEntries(sc.trips.map(t => [t.id, t]));
    for (const b of r.plan.byDriver) for (const t of b.trips) { const o = byId[t.id]; if (o?.finestra) { const st = normalizeTrip(t).start, w = [tsOf(o.finestra.da.slice(0, 10), o.finestra.da.slice(11, 16)), tsOf(o.finestra.a.slice(0, 10), o.finestra.a.slice(11, 16))]; if (st < w[0] || st > w[1]) fails.push(`s${s} ${r.id}: ${t.id} fuori finestra`); else if (st !== normalizeTrip(o).start) winMoves++; } }
    const cover = r.plan.byDriver.reduce((c, b) => c + b.trips.length, 0) + r.plan.unassigned.length, expect = sc.trips.length - (r.plan.merges || []).length;
    if (cover !== expect) fails.push(`s${s} ${r.id}: copertura viaggi ${cover} != ${expect}`);
  }
  if (R.best.m.score > R.base.m.score + 1e-9) fails.push(`s${s}: migliore peggiore della base`);
  rows.push({ s, tipo: sc.type, n: sc.trips.length, V21: bm, V24: R.best.m, strategia: R.best.id, merges: (R.best.plan.merges || []).length });
}
const sum = k => ({ V21: +mean(rows.map(r => r.V21[k])).toFixed(2), V24: +mean(rows.map(r => r.V24[k])).toFixed(2) });
const tot = k => ({ V21: rows.reduce((a, r) => a + r.V21[k], 0), V24: rows.reduce((a, r) => a + r.V24[k], 0) });
const out = { scenari: rows.length, viaggiTotali: rows.reduce((a, r) => a + r.n, 0), mediaPerScenario: Object.fromEntries(KEYS.map(k => [k, sum(k)])), totali: Object.fromEntries(['nonAssegnati', 'vuotoMin', 'penale', 'aRischio', 'scadenzeInRischio'].map(k => [k, tot(k)])), scenariMigliorati: rows.filter(r => r.V24.score < r.V21.score - 1e-9).length, scenariUguali: rows.filter(r => Math.abs(r.V24.score - r.V21.score) <= 1e-9).length, scenariPeggiorati: rows.filter(r => r.V24.score > r.V21.score + 1e-9).length, strategieScelte: chosen, streetTurnApplicati: merges, streetTurnNonAutorizzati: stBad, viaggiSpostatiInFinestra: winMoves, violazioni: fails.length, durataSec: +((Date.now() - t0) / 1000).toFixed(1) };
console.log(JSON.stringify(out, null, 1));
if (OUT) writeFileSync(OUT, JSON.stringify({ riepilogo: out, scenari: rows }, null, 1));
if (fails.length) { console.error(fails.slice(0, 30).join('\n')); process.exit(1); }
