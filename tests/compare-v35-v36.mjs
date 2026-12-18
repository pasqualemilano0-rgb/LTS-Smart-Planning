import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { scenarioV36 } from './sim/v36.js';
import { rng, normalizeTrip, workingDays } from '../engine.js';
import { verify3 } from './verify3.mjs';
import { Memory, memStore } from '../memory.js';
const OLD = process.env.V35_DIR || '/tmp/v35', { runStrategies: run35 } = await import(pathToFileURL(OLD + '/optimizer.js').href), { runStrategies: run36 } = await import('../optimizer.js');
const { Memory: Mem35, memStore: ms35 } = await import(pathToFileURL(OLD + '/memory.js').href);
const [from, N, OUT] = [+process.argv[2] || 1, +process.argv[3] || 100, process.argv[4]];
const sd = a => { const m = a.reduce((s, x) => s + x, 0) / (a.length || 1); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length || 1)); };
const hash = (s, id) => { let h = s * 2654435761 >>> 0; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h / 4294967296; };
function measure(plan, sc) {
  const days = new Set(plan.byDriver.flatMap(b => b.ev.per.map(x => Math.floor(x.begin / 1440)))).size || 1, n = sc.drivers.length, earn = sc.drivers.map(d => plan.byDriver.find(b => b.driver.id === d.id)?.ev.earn || 0);
  let late = 0, tot = 0, cutOk = 0, cutN = 0, engaged = 0; const T = Object.fromEntries(sc.trips.map(t => [t.id, normalizeTrip(t)]));
  for (const b of plan.byDriver) { let delay = 0, prevPlanEnd = -1e9; engaged += b.ev.engaged;
    for (const x of b.ev.per) { const t = T[x.id]; if (!t) continue; tot++; const dur = x.end - x.begin, z = hash(sc.seed, x.id), dir = t.operazione === 'carico' ? sc.truth.exp : sc.truth.imp;
      const extra = sc.truth.dwell[t.cliente] ? sc.truth.dwell[t.cliente] - 60 : 0, real = dur * (dir + (z - 0.4) * 0.3) + Math.max(0, extra) + (t.ritiro === 'NA' && sc.cfg.portCongestion?.NA ? sc.cfg.portCongestion.NA * 0.5 : 0);
      const gap = x.begin - prevPlanEnd; delay = Math.max(0, delay - Math.max(0, gap)); if (delay > 15) late++; const endReal = x.begin + delay + real; delay += real - dur; prevPlanEnd = x.end;
      if (t.accettazione?.cutoff) { cutN++; if (endReal <= Date.parse(t.accettazione.cutoff + ':00Z') / 60000) cutOk++; } } }
  return { daily: earn.reduce((s, x) => s + x, 0) / (n * days), disp: sd(earn), empty: plan.byDriver.reduce((s, b) => s + b.ev.empty, 0), done: sc.trips.length - plan.unassigned.length, un: plan.unassigned.length, hours: engaged / 60 / n / days, late, tot, cutOk, cutN };
}
const rows = [], t0 = performance.now(), WD = workingDays(2026, 12, 2);
for (let s = from; s < from + N; s++) {
  const sc = scenarioV36(s); sc.seed = s; const ctx = { now: sc.now, byNum: sc.byNum }, out = { s, n: sc.trips.length };
  for (const [k, run] of [['v35', run35], ['v36', run36]]) {
    const t1 = performance.now(); const R = run(sc.trips, sc.drivers, sc.env, sc.cfg, ctx, { seed: s }), ms = performance.now() - t1;
    const viol = verify3(R.best.plan, R.best.trips, sc.env, sc.trailers, sc.byNum).length; out[k] = { ...measure(R.best.plan, sc), ms, viol, best: R.best.id, merges: R.best.plan.merges?.length || 0 };
  }
  // ETA: stesse osservazioni per entrambi; v35 = modello aggregato, v36 = per flusso e stato pieno/vuoto
  const r = rng(s * 17 + 5), a = 'NA', b = 'C1', M5 = await new Mem35(ms35(), { origini: ['reale'] }).load(), M6 = await new Memory(memStore(), { origini: ['reale'] }).load(), real = (dir, pv) => 30 * (dir === 'import' ? sc.truth.imp : sc.truth.exp) * (0.9 + r() * 0.2);
  for (let i = 0; i < 12; i++) { const dir = i % 2 ? 'import' : 'export', pv = dir === 'import' ? 'pieno' : 'vuoto', e = Math.round(real(dir, pv)); await M5.registerRoute({ a, b, previsti: 30, effettivi: e, pienoVuoto: pv }); await M6.registerRoute({ a, b, previsti: 30, effettivi: e, dir, pienoVuoto: pv }); }
  let e5 = 0, e6 = 0, ne = 0; for (const dir of ['import', 'export']) for (let i = 0; i < 5; i++) { const y = real(dir), pv = dir === 'import' ? 'pieno' : 'vuoto'; const p5 = M5.etaEstimate(a, b, 30, {}), p6 = M6.etaFlow(a, b, 30, {}, { dir, pienoVuoto: pv }); const pr = o => o?.likely ?? 30; e5 += Math.abs(pr(p5) - y); e6 += Math.abs(pr(p6) - y); ne++; }
  out.eta = { v35: e5 / ne, v36: e6 / ne }; rows.push(out);
}
const o = { rows, ms: performance.now() - t0, WD }; if (OUT) writeFileSync(OUT, JSON.stringify(o)); else console.log(JSON.stringify(o.rows[0]));
