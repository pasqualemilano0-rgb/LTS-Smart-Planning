import { writeFileSync } from 'node:fs';
import { planTrips, rng, DEFAULTS } from '../engine.js';
import { demoEnv, demoDrivers, demoTrips } from '../demo.js';
import { verify } from './verify.mjs';

const N = +process.argv[2] || 240;
const rows = [], failures = [], t0 = Date.now();
const inj = { PERCORRENZA: 0, NESSUN_MEZZO_COMPATIBILE: 0, PORTO_CHIUSO: 0, IMPOSSIBILE_DA_SOLO: 0, DATI: 0, CAPACITA: 0 };
let injChecked = 0;

for (let s = 1; s <= N; s++) {
  const r = rng(s * 7919);
  const n = 5 + Math.floor(r() * 250), days = 1 + Math.floor(r() * 7), scale = [0.5, 1, 1.5, 2, 3][Math.floor(r() * 5)];
  const peak = r() < 0.3, sg = r(), td = [25, 35, 35, 50][Math.floor(r() * 4)];
  const env = demoEnv(s, scale);
  let drivers = demoDrivers(25);
  const trips = demoTrips(env, s * 31, n, days, '2026-12-21', { peak, sgancio: sg });
  const cfg = { targetDay: td, targetMonth: td * 28 };
  const expect = {};
  const mode = s % 8;
  if (mode === 1) { const t = trips[0]; delete env.tt[t.ritiro][t.destinazione]; delete env.tt[t.destinazione][t.ritiro]; trips.forEach(x => { if ((x.ritiro === t.ritiro && x.destinazione === t.destinazione) || (x.ritiro === t.destinazione && x.destinazione === t.ritiro)) expect[x.id] = 'PERCORRENZA'; }); }
  if (mode === 2) { drivers = drivers.map(d => ({ ...d, formati: d.formati.filter(f => f !== '45') })); trips.forEach(x => { if (x.formato === '45') expect[x.id] = 'NESSUN_MEZZO_COMPATIBILE'; }); }
  if (mode === 3) { drivers = drivers.map(d => ({ ...d, compagnie: ['Compagnia A', 'Compagnia B', 'Compagnia C', 'Compagnia D'] })); trips.push({ ...trips[0], id: 'X1', compagnia: 'Compagnia Z' }); expect.X1 = 'NESSUN_MEZZO_COMPATIBILE'; }
  if (mode === 4) { trips.push({ ...trips[0], id: 'X2', ritiro: 'NA', destinazione: 'C1', tipo: 'sgancio', riconsegna: '', ora: '03:00' }); expect.X2 = 'PORTO_CHIUSO'; }
  if (mode === 5) { env.tt.C1.C2 = 400; env.tt.C2.C1 = 400; trips.push({ ...trips[0], id: 'X3', ritiro: 'C1', destinazione: 'C2', tipo: 'sgancio', riconsegna: '', ora: '10:00', formato: '40' }); expect.X3 = 'IMPOSSIBILE_DA_SOLO'; }
  if (mode === 6) { trips.push({ ...trips[0], id: 'X4', compagnia: '' }); expect.X4 = 'DATI'; }
  if (mode === 7) {
    const base = trips[0], m = 30 + Math.floor(r() * 10);
    for (let i = 0; i < m; i++) trips.push({ ...base, id: 'S' + i, formato: '40', compagnia: 'Compagnia A', ritiro: 'NA', destinazione: 'C3', tipo: 'sgancio', riconsegna: '', data: '2026-12-21', ora: '12:00' });
    expect.__sat = m;
  }
  const plan = planTrips(trips, drivers, env, cfg);
  const errs = verify(plan, trips, env);
  const un = Object.fromEntries(plan.unassigned.map(u => [u.id, u.code]));
  for (const [id, code] of Object.entries(expect)) {
    if (id === '__sat') continue;
    injChecked++; if (un[id] !== code) failures.push(`scenario ${s}: ${id} atteso ${code}, ottenuto ${un[id] || 'assegnato'}`); else inj[code]++;
  }
  if (expect.__sat) {
    const ok = plan.byDriver.reduce((c, b) => c + b.trips.filter(x => x.id.startsWith('S')).length, 0);
    injChecked++; if (ok > 25) failures.push(`scenario ${s}: ${ok} viaggi simultanei con 25 autisti`); else inj.CAPACITA++;
  }
  for (const e of errs) failures.push(`scenario ${s}: ${e}`);
  if (s % 25 === 0) { const again = planTrips(trips, drivers, env, cfg); if (again.kpi.objective !== plan.kpi.objective || again.unassigned.length !== plan.unassigned.length) failures.push(`scenario ${s}: non deterministico`); }
  const k = plan.kpi;
  rows.push({ s, n: trips.length, days, scale, mode, assigned: k.assigned, unassigned: k.unassigned, avgDay: +k.avgDayPerDriver.toFixed(2), targetDay: td, atTarget: k.driversAtTarget, stdEarn: +k.stdEarn.toFixed(2), stdH: +k.stdHours.toFixed(2), pairs: k.pairs, nav: k.navCredited, codes: Object.entries(plan.unassigned.reduce((a, u) => (a[u.code] = (a[u.code] || 0) + 1, a), {})) });
}
const sum = f => rows.reduce((a, r) => a + f(r), 0), tot = sum(r => r.n), asg = sum(r => r.assigned);
const codes = {}; rows.forEach(r => r.codes.forEach(([c, v]) => codes[c] = (codes[c] || 0) + v));
const reached = rows.filter(r => r.avgDay >= r.targetDay).length;
const out = { scenari: N, viaggiTotali: tot, assegnati: asg, nonAssegnati: tot - asg, percAssegnati: +(100 * asg / tot).toFixed(1), motiviNonAssegnati: codes, iniezioniVerificate: injChecked, iniezioniSegnalateCorrettamente: Object.values(inj).reduce((a, b) => a + b, 0), scenariConMediaGiornalieraAlTarget: reached, abbinamentiTotali: sum(r => r.pairs), navetteConteggiate: sum(r => r.nav), violazioni: failures.length, durataSec: +((Date.now() - t0) / 1000).toFixed(1) };
console.log(JSON.stringify(out, null, 1));
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify({ riepilogo: out, scenari: rows }, null, 1));
if (failures.length) { console.error(failures.slice(0, 30).join('\n')); process.exit(1); }
