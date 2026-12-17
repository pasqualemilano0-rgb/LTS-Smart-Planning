import { writeFileSync } from 'node:fs';
import { planTrips, makeEnv } from '../engine.js';
import { scenario, train, replay, TIPI_SCENARIO } from './sim/simulation.js';
import { verify } from './verify.mjs';

const N = +process.argv[2] || 2000, OUT = process.argv[3];
const rows = [], failures = [], t0 = Date.now();
const planWith = (sc, mem) => {
  const env = makeEnv(sc.env.locations, sc.env.tt, mem ? { dwell: mem.dwellHook(), adj: mem.adjHook() } : {});
  const cfg = mem ? { ...sc.cfg, portCongestion: { NA: mem.portCongestion('NA') ?? 0, SA: mem.portCongestion('SA') ?? 0 } } : sc.cfg;
  return { env, plan: planTrips(sc.trips, sc.drivers, env, cfg) };
};
const inj = { PERCORRENZA: 0, DATI: 0, NESSUN_MEZZO_COMPATIBILE: 0, PORTO_CHIUSO: 0, IMPOSSIBILE_DA_SOLO: 0, CAPACITA: 0, DIVIETO: 0 };
let injChecked = 0;
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;

for (let s = 1; s <= N; s++) {
  const sc = scenario(s);
  const A = planWith(sc, null), mem = await train(sc.env, sc.truth, 10, s * 17), B = planWith(sc, mem);
  for (const [tag, x] of [['A', A], ['B', B]]) {
    for (const e of verify(x.plan, sc.trips, x.env)) failures.push(`scenario ${s} (${sc.type}) ${tag}: ${e}`);
    const un = Object.fromEntries(x.plan.unassigned.map(u => [u.id, u.code]));
    for (const [id, code] of Object.entries(sc.inj)) { injChecked++; if (un[id] !== code) failures.push(`scenario ${s} ${tag}: ${id} atteso ${code}, ottenuto ${un[id] || 'assegnato'}`); else inj[code]++; }
    if (sc.sat) { const ok = x.plan.byDriver.reduce((c, b) => c + b.trips.filter(t => t.id.startsWith('S')).length, 0); injChecked++; if (ok > 25) failures.push(`scenario ${s} ${tag}: ${ok} viaggi simultanei con 25 autisti`); else inj.CAPACITA++; }
    if (sc.cfg.divieti?.length) { injChecked++; const bad = x.plan.byDriver.some(b => b.ev.seg.some(g => /guida/.test(g.k) && g.from < (Date.parse('2026-12-26T00:00:00Z') / 60000) && g.to > (Date.parse('2026-12-25T00:00:00Z') / 60000))); if (bad) failures.push(`scenario ${s} ${tag}: guida in giorno di divieto`); else inj.DIVIETO++; }
  }
  if (s % 25 === 0) { const again = planWith(sc, mem); if (again.plan.kpi.objective !== B.plan.kpi.objective) failures.push(`scenario ${s}: non deterministico`); }
  const ra = replay(A.plan, A.env, sc.truth, s * 5), rb = replay(B.plan, B.env, sc.truth, s * 5);
  const row = { s, tipo: sc.type, n: sc.trips.length, A: { ass: A.plan.kpi.assigned, nonAss: A.plan.kpi.unassigned, ...ra, stdEarnPiano: A.plan.kpi.stdEarn, stdOrePiano: A.plan.kpi.stdHours, vuotoPiano: A.plan.kpi.emptyMin, rischio: A.plan.kpi.atRisk }, B: { ass: B.plan.kpi.assigned, nonAss: B.plan.kpi.unassigned, ...rb, stdEarnPiano: B.plan.kpi.stdEarn, stdOrePiano: B.plan.kpi.stdHours, vuotoPiano: B.plan.kpi.emptyMin, rischio: B.plan.kpi.atRisk, appresi: B.plan.kpi.learnedDwell } };
  if (s % 4 === 0) { row.curva = {}; for (const k of [0, 3, 10, 30]) { const m = k === 10 ? mem : await train(sc.env, sc.truth, k, s * 17), x = k === 0 ? A : k === 10 ? B : planWith(sc, m); const r = replay(x.plan, x.env, sc.truth, s * 5); row.curva[k] = { puntuali: r.puntuali, mae: r.maeDwell }; } }
  rows.push(row);
}
const agg = (k, f) => mean(rows.map(r => f(r[k])).filter(v => v != null));
const pick = k => ({ puntualita: +(100 * agg(k, x => x.puntuali)).toFixed(2), ritardoMedioMin: +agg(k, x => x.ritardoMedio).toFixed(2), maeDwellMin: +agg(k, x => x.maeDwell).toFixed(2), vuotoMinPerPiano: +agg(k, x => x.vuotoPiano).toFixed(0), attese_min_replay: +agg(k, x => x.attese).toFixed(0), stdGuadagno: +agg(k, x => x.stdEarnPiano).toFixed(2), stdOreImpegno: +agg(k, x => x.stdOrePiano).toFixed(2), nonAssegnabili: +agg(k, x => x.nonAss).toFixed(2), viaggiARischio: +agg(k, x => x.rischio).toFixed(2) });
const curve = {}; for (const k of [0, 3, 10, 30]) { const c = rows.filter(r => r.curva).map(r => r.curva[k]); curve[k] = { puntualita: +(100 * mean(c.map(x => x.puntuali))).toFixed(2), maeDwell: +mean(c.map(x => x.mae).filter(v => v != null)).toFixed(2), scenari: c.length }; }
const perTipo = Object.fromEntries(TIPI_SCENARIO.map(t => { const rr = rows.filter(r => r.tipo === t); return [t, { scenari: rr.length, puntualitaA: +(100 * mean(rr.map(r => r.A.puntuali))).toFixed(1), puntualitaB: +(100 * mean(rr.map(r => r.B.puntuali))).toFixed(1) }]; }));
const out = { scenari: N, tipi: TIPI_SCENARIO.length, viaggiTotali: rows.reduce((s, r) => s + r.n, 0), senzaApprendimento: pick('A'), conApprendimento: pick('B'), scenariConMiglioramentoPuntualita: rows.filter(r => r.B.puntuali > r.A.puntuali + 1e-9).length, scenariPeggiorati: rows.filter(r => r.B.puntuali < r.A.puntuali - 1e-9).length, curvaApprendimento_osservazioniPerCliente: curve, perTipo, iniezioniVerificate: injChecked, iniezioniCorrette: Object.values(inj).reduce((a, b) => a + b, 0), violazioniNormativeEVincoli: failures.length, durataSec: +((Date.now() - t0) / 1000).toFixed(1) };
console.log(JSON.stringify(out, null, 1));
if (OUT) writeFileSync(OUT, JSON.stringify({ riepilogo: out, scenari: rows }, null, 1));
if (failures.length) { console.error(failures.slice(0, 30).join('\n')); process.exit(1); }
