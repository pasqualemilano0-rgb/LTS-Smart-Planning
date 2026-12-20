/** V5.3: confronto motore precedente / nuovo su scenari identici (200 × 25 autisti). Stato mensile degli autisti (maturato, già programmato, giornate disponibili) e volumi sono IPOTESI dichiarate, non misure. */
import { writeFileSync } from 'node:fs';
import { planTrips, DEFAULTS, rng } from '../engine.js';
import { scenario52, IPOTESI } from './simulate-v52.mjs';
import { verify } from './verify.mjs';
import { applyCalibration } from '../calibration.js';
import { suggerisci, economia, equita, targets } from '../assign53.mjs';

export const IPOTESI53 = { oggi: '2027-01-11', maturatoQuota: [0.15, 0.75], viaggiPrevistiMax: 6, feriePerc: 0.3, ferieGiorni: [2, 8], prevMese: '2027-01' };
export function stato53(s, sc) {
  const r = rng(s * 104729), H = IPOTESI53, completed = [], assign = {}, sched = [], drivers = sc.drivers.map(d => ({ ...d }));
  drivers.forEach((d, i) => {
    const q = H.maturatoQuota[0] + r() * (H.maturatoQuota[1] - H.maturatoQuota[0]); d.mtd = { earned: Math.round(q * 980 * 100) / 100 };
    if (r() < H.feriePerc) { const n = H.ferieGiorni[0] + Math.floor(r() * (H.ferieGiorni[1] - H.ferieGiorni[0])); d.indisponibile = Array.from({ length: n }, (_, k) => '2027-01-' + String(20 + k).padStart(2, '0')); }
    const np = Math.floor(r() * (H.viaggiPrevistiMax + 1));
    for (let k = 0; k < np; k++) { const id = `P${i}-${k}`; sched.push({ id, autista: d.id, data: '2027-01-' + String(18 + Math.floor(r() * 2)).padStart(2, '0'), valore: Math.round((12 + r() * 20) * 100) / 100, esec: 'programmato' }); assign[id] = d.id; }
  });
  return { drivers, tuttiViaggi: sched, assign, completed };
}
export function run53(N = 200, { iters } = {}) {
  const fail = [], rows = [], cfg0 = applyCalibration({ ...DEFAULTS, navettaValue: IPOTESI.valoreNavetta }), oggi = IPOTESI53.oggi, T = targets(cfg0).mensile;
  for (let s = 1; s <= N; s++) {
    const sc = scenario52(s), st = stato53(s, sc), cfg = { ...cfg0 };
    const old = planTrips(sc.trips, st.drivers, sc.env, cfg), nw = suggerisci({ trips: sc.trips, drivers: st.drivers, env: sc.env, cfg, assign: st.assign, tuttiViaggi: [...st.tuttiViaggi, ...sc.trips], oggi });
    for (const [nome, p] of [['precedente', old], ['nuovo', nw.plan]]) for (const e of verify(p, sc.trips, sc.env)) fail.push(`scenario ${s} ${nome}: ${e}`);
    const eco = economia({ drivers: st.drivers, trips: st.tuttiViaggi, assign: st.assign, cfg, oggi }), eqOld = equita(eco, old.byDriver, cfg), eqNew = nw.equita;
    const m = p => ({ assegnati: p.kpi.assigned, nonAssegnati: p.kpi.unassigned, vuotoMin: p.kpi.emptyMin, guadagnoTotale: p.kpi.earnTotal });
    rows.push({ s, precedente: { ...m(old), ...eqOld }, nuovo: { ...m(nw.plan), ...eqNew }, spostamenti: nw.spostamenti, avvisi: nw.avvisi.map(a => a.code) });
  }
  const avg = (v, k) => +(rows.reduce((a, r) => a + r[v][k], 0) / rows.length).toFixed(3), cmp = k => ({ precedente: avg('precedente', k), nuovo: avg('nuovo', k) });
  const meglio = k => rows.filter(r => r.nuovo[k] < r.precedente[k] - 1e-9).length, peggio = k => rows.filter(r => r.nuovo[k] > r.precedente[k] + 1e-9).length;
  const summary = { scenari: N, autisti: 25, obiettivoMensile: T, dispersioneProiezione: cmp('dev'), gini: cmp('gini'), autistiSottoObiettivo: cmp('sottoObiettivo'), mancanteMedio: cmp('mancanteMedio'), minProiezione: cmp('min'),
    assegnati: cmp('assegnati'), nonAssegnati: cmp('nonAssegnati'), guidaVuotoMin: cmp('vuotoMin'), guadagnoTotale: cmp('guadagnoTotale'),
    scenariDispersioneMigliore: meglio('dev'), scenariDispersionePeggiore: peggio('dev'), scenariAssegnatiPeggiore: rows.filter(r => r.nuovo.assegnati < r.precedente.assegnati).length,
    avvisiVolume: rows.filter(r => r.avvisi.includes('VOLUME_INSUFFICIENTE')).length, violazioni: fail.length, ipotesi: IPOTESI53 };
  return { fail, rows, summary };
}
if (import.meta.url === 'file://' + process.argv[1]) {
  const N = +process.argv[2] || 200, { fail, rows, summary } = run53(N); console.log(JSON.stringify(summary, null, 1));
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify({ summary, scenari: rows }, null, 1));
  if (fail.length) { console.error(fail.slice(0, 30).join('\n')); process.exit(1); }
}
