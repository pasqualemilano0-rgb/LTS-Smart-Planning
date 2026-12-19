/** V5.2: 200 scenari con 25 autisti, ruoli IMPORT/EXPORT validi, container assenti/presenti, orari terminal e festivi. Dati sintetici di collaudo. */
import { writeFileSync } from 'node:fs';
import { planTrips, makeEnv, rng, DEFAULTS } from '../engine.js';
import { demoDrivers, COMPAGNIE } from './sim/demo.js';
import { verify } from './verify.mjs';
import { pendingContainer } from '../pending.js';

export function scenario52(s) {
  const r = rng(s * 7919), pick = a => a[Math.floor(r() * a.length)];
  const locations = [
    { id: 'NA', nome: 'Porto di Napoli', tipo: 'porto', porto: 'NA', orari: { '*': [[360, 1320]] } },
    { id: 'SA', nome: 'Porto di Salerno', tipo: 'porto', porto: 'SA', orari: { '*': [[360, 1320]] }, chiusure: [{ data: '2026-12-24', da: 720, a: 1440, motivo: 'chiusura straordinaria di prova' }] },
    { id: 'DEP', nome: 'Deposito vuoti', tipo: 'deposito', porto: null, orari: { '*': [[420, 1080]] } },
  ];
  for (let i = 1; i <= 8; i++) locations.push({ id: 'C' + i, nome: 'Cliente ' + i, tipo: 'cliente', porto: null });
  const xy = Object.fromEntries(locations.map(l => [l.id, [r() * 60, r() * 60]])), tt = {};
  for (const a of locations) { tt[a.id] = {}; for (const b of locations) if (a.id !== b.id) tt[a.id][b.id] = Math.max(5, Math.round(Math.hypot(xy[a.id][0] - xy[b.id][0], xy[a.id][1] - xy[b.id][1]) * 0.8 + 5)); }
  for (const a of locations) for (const b of locations) if (a.id < b.id) tt[b.id][a.id] = tt[a.id][b.id];
  const env = makeEnv(locations, tt), n = 30 + Math.floor(r() * 120), days = 1 + Math.floor(r() * 6), d0 = Date.parse('2026-12-21T00:00:00Z') / 86400000;
  const trips = Array.from({ length: n }, (_, i) => {
    const imp = r() < 0.5, p = pick(['NA', 'SA']), c = 'C' + (1 + Math.floor(r() * 8)), num = r() < 0.5;
    return { id: 'V' + String(i + 1).padStart(4, '0'), cliente: 'Cliente ' + c.slice(1), compagnia: pick(COMPAGNIE), formato: pick(['20', '40', '40', '40HC']),
      data: new Date((d0 + Math.floor(r() * days)) * 86400000).toISOString().slice(0, 10), ora: String(7 + Math.floor(r() * 9)).padStart(2, '0') + ':' + pick(['00', '15', '30', '45']),
      tipo: 'diretto', operazione: imp ? 'scarico' : 'carico', ritiro: imp ? p : 'DEP', destinazione: c, riconsegna: imp ? 'DEP' : p,
      valore: Math.round((20 + r() * 60) * 100) / 100, ...(num ? { container: 'CSQU3054383' } : {}) };
  });
  const nums = trips.filter(t => t.container); nums.forEach((t, i) => { t.container = 'MSKU' + String(100000 + i).padStart(6, '0') + '0'; });
  return { env, trips, drivers: demoDrivers(25) };
}
export function run52(N = 200) {
  const fail = [], rows = [];
  for (let s = 1; s <= N; s++) {
    const sc = scenario52(s), plan = planTrips(sc.trips, sc.drivers, sc.env, { ...DEFAULTS });
    for (const e of verify(plan, sc.trips, sc.env)) fail.push(`scenario ${s}: ${e}`);
    const stripped = sc.trips.map(({ container, ...t }) => t), again = planTrips(stripped, sc.drivers, sc.env, { ...DEFAULTS });
    const sig = p => JSON.stringify([p.byDriver.map(b => [b.driver.id, b.trips.map(t => t.id)]), p.unassigned.map(u => [u.id, u.code])]);
    if (sig(plan) !== sig(again)) fail.push(`scenario ${s}: il piano dipende dal numero container`);
    if (sig(plan) !== sig(planTrips(sc.trips, sc.drivers, sc.env, { ...DEFAULTS }))) fail.push(`scenario ${s}: non deterministico`);
    const open = new Set(plan.unassigned.filter(u => u.code === 'PORTO_CHIUSO').map(u => u.id));
    rows.push({ s, viaggi: sc.trips.length, senzaNumero: sc.trips.filter(pendingContainer).length, assegnati: plan.kpi.assigned, nonAssegnati: plan.kpi.unassigned, portoChiuso: open.size, mediaGiornalieraAutista: +plan.kpi.avgDayPerDriver.toFixed(2), proiezioneMensile: +plan.kpi.monthProjection.toFixed(0), autistiAlTarget: plan.kpi.driversAtTarget, vuotoMin: plan.kpi.emptyMin, attesaMin: plan.kpi.waitMin });
  }
  const m = k => +(rows.reduce((a, r) => a + r[k], 0) / rows.length).toFixed(2);
  return { fail, rows, summary: { scenari: N, autisti: 25, viaggiTotali: rows.reduce((a, r) => a + r.viaggi, 0), senzaNumero: rows.reduce((a, r) => a + r.senzaNumero, 0), assegnatiMedi: m('assegnati'), nonAssegnatiMedi: m('nonAssegnati'), portoChiusoTotale: rows.reduce((a, r) => a + r.portoChiuso, 0), mediaGiornalieraAutista: m('mediaGiornalieraAutista'), proiezioneMensileMedia: m('proiezioneMensile'), obiettivi: { giornaliero: 35, mensile: 980 }, errori: fail.length } };
}
if (import.meta.url === 'file://' + process.argv[1]) {
  const N = +process.argv[2] || 200, { fail, rows, summary } = run52(N);
  console.log(JSON.stringify(summary, null, 1)); if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify({ summary, scenari: rows }, null, 1));
  if (fail.length) { console.error(fail.slice(0, 30).join('\n')); process.exit(1); }
}
