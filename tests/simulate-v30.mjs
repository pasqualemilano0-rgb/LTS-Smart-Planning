import { writeFileSync } from 'node:fs';
import { planTrips, makeEnv, normalizeTrip } from '../engine.js';
import { runStrategies, planMetrics } from '../optimizer.js';
import { assignTrailers } from '../resources.js';
import { scenarioV30, shiftWindows } from './sim/v30.js';
import { train, replay } from './sim/simulation.js';
import { verify3 } from './verify3.mjs';

const N = +process.argv[2] || 10000, OUT = process.argv[3], from = +process.argv[4] || 1;
const agg = {}, fails = [], rows = [], t0 = Date.now(); let accTrips = 0, accAssigned = 0, accUn = 0, varOk = 0, varN = 0, learnN = 0, learnA = 0, learnB = 0, trUnmetScen = 0, merges = 0, stBad = 0, dhTrips = 0, dhAssigned = 0;
for (let s = from; s < from + N; s++) {
  const sc = scenarioV30(s), ctx = { now: sc.now, byNum: sc.byNum }, env = sc.env, R = runStrategies(sc.trips, sc.drivers, env, sc.cfg, ctx, { seed: s });
  const tripOf = r => Object.fromEntries(r.trips.map(t => [t.id, normalizeTrip(t)]));
  for (const r of R.risultati) {
    for (const e of verify3(r.plan, r.trips, env, sc.trailers, sc.byNum)) fails.push(`s${s} ${r.id}: ${e}`);
    const cover = r.plan.byDriver.reduce((c, b) => c + b.trips.length, 0) + r.plan.unassigned.length; if (cover !== sc.trips.length - (r.plan.merges || []).length) fails.push(`s${s} ${r.id}: copertura`);
    for (const m of r.plan.merges || []) { merges++; const c = sc.byNum[m.container]; if (!c?.streetTurn?.autorizzato || !c.streetTurn.riferimento) { stBad++; fails.push(`s${s} ${r.id}: street turn non autorizzato`); } }
    const rp = replay(r.plan, env, sc.truth, s * 5), tr = assignTrailers(r.plan, sc.trailers, id => tripOf(r)[id]);
    const a = (agg[r.id] ||= { n: 0, nonAss: 0, vuoto: 0, attesa: 0, cv: 0, stdOre: 0, penale: 0, aRischio: 0, score: 0, ms: 0, wins: 0, punt: 0, trUnmet: 0, trUtil: 0, scadRischio: 0 });
    a.n++; a.nonAss += r.m.nonAssegnati; a.vuoto += r.m.vuotoMin; a.attesa += r.m.attesaMin; a.cv += r.m.cvGuadagno; a.stdOre += r.m.stdOre; a.penale += r.m.penale; a.aRischio += r.m.aRischio; a.score += r.m.score; a.ms += r.ms; a.punt += rp.puntuali; a.trUnmet += tr.unmet.length; a.trUtil += tr.utilizzo; a.scadRischio += r.m.scadenzeInRischio;
    if (r.id === R.best.id) a.wins++;
  }
  const byId = Object.fromEntries(sc.trips.map(t => [t.id, t]));
  for (const t of sc.trips) { if (t.accettazione) { accTrips++; } if (t.dh) dhTrips++; }
  for (const b of R.best.plan.byDriver) for (const t of b.trips) { if (byId[t.id]?.accettazione) accAssigned++; if (byId[t.id]?.dh) dhAssigned++; }
  for (const u of R.best.plan.unassigned) if (/^ACCETTAZIONE/.test(u.code)) accUn++;
  if (assignTrailers(R.best.plan, sc.trailers, id => tripOf(R.best)[id]).unmet.length) trUnmetScen++;
  if (R.best.m.score > R.base.m.score + 1e-9) fails.push(`s${s}: migliore peggiore della base`);
  if (sc.variazione) { varN++; const t2 = shiftWindows(sc.trips, 180), R2 = runStrategies(t2, sc.drivers, env, sc.cfg, ctx, { only: [R.best.id], seed: s }); const e = R2.risultati.flatMap(r => verify3(r.plan, r.trips, env, sc.trailers, sc.byNum)); if (e.length) fails.push(`s${s} variazione: ${e[0]}`); else varOk++; }
  if (s % 5 === 0) { const mem = await train(env, sc.truth, 10, s * 17); const mk = m => { const e = makeEnv(env.locations, env.tt, m ? { dwell: m.dwellHook(), adj: m.adjHook() } : {}); return planTrips(sc.trips, sc.drivers, e, sc.cfg); }; learnN++; learnA += replay(mk(null), env, sc.truth, s * 5).puntuali; const pm = mk(mem); learnB += replay(pm, makeEnv(env.locations, env.tt, { dwell: mem.dwellHook(), adj: mem.adjHook() }), sc.truth, s * 5).puntuali; }
  rows.push([s, sc.type, sc.trips.length, R.best.id, +R.base.m.score.toFixed(1), +R.best.m.score.toFixed(1)]);
}
const out = { scenari: rows.length, viaggi: rows.reduce((a, r) => a + r[2], 0), perStrategia: agg, accTrips, accAssigned, accUnassigned: accUn, variazioniNave: { scenari: varN, ricalcoliValidi: varOk }, apprendimento: { scenari: learnN, puntSenza: learnA, puntCon: learnB }, scenariSemirimorchiInsufficienti: trUnmetScen, streetTurn: merges, streetTurnNonAutorizzati: stBad, dhTrips, dhAssigned, violazioni: fails.length, durataSec: +((Date.now() - t0) / 1000).toFixed(1) };
if (OUT) writeFileSync(OUT, JSON.stringify({ riepilogo: out, scenari: rows }));
console.log(JSON.stringify({ ...out, perStrategia: undefined }));
if (fails.length) { console.error(fails.slice(0, 30).join('\n')); process.exit(1); }
