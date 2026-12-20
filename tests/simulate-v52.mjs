/** V5.2: 200 scenari × 25 autisti calibrati sui parametri derivati dell'analisi reale (calibration.js). Navette, trasferte, attese clienti, guida, impegno, riposi. Valori e durate non osservati sono ipotesi dichiarate. */
import { writeFileSync } from 'node:fs';
import { planTrips, makeEnv, rng, DEFAULTS } from '../engine.js';
import { demoDrivers, COMPAGNIE } from './sim/demo.js';
import { verify } from './verify.mjs';
import { pendingContainer } from '../pending.js';
import { CALIBRATION as C, applyCalibration } from '../calibration.js';

const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const lognormal = (r, mean, sigma) => mean * Math.exp(sigma * gauss(r) - sigma * sigma / 2);
export const IPOTESI = { sigmaTariffa: 0.45, quotaConExtra: 0.24, quotaTrasferte: 0.08, trasferteMinuti: [150, 240], attesaClienteMinuti: [30, 180], valoreNavetta: 10, margineMargine: 15 };

/** feasibile=true: l'orario di inizio è scelto in modo che il ciclo stimato (percorrenze + attesa cliente + margine) termini entro la chiusura della struttura di riconsegna; il generatore non produce appuntamenti già impossibili. false = distribuzione originale (stress). */
export function scenario52(s, { feasibile = true } = {}) {
  const r = rng(s * 7919), pick = a => a[Math.floor(r() * a.length)], H = IPOTESI;
  const locations = [
    { id: 'NA', nome: 'Porto di Napoli', tipo: 'porto', porto: 'NA', orari: { '*': [[360, 1320]] } },
    { id: 'SA', nome: 'Porto di Salerno', tipo: 'porto', porto: 'SA', orari: { '*': [[360, 1320]] }, chiusure: [{ data: '2027-01-12', da: 720, a: 1440, motivo: 'chiusura di prova' }] },
    { id: 'DEP', nome: 'Deposito vuoti', tipo: 'deposito', porto: null, orari: { '*': [[420, 1080]] } },
  ];
  for (let i = 1; i <= 10; i++) locations.push({ id: 'C' + i, nome: 'Cliente ' + i, tipo: 'cliente', porto: null });
  const far = new Set(['C9', 'C10']), xy = Object.fromEntries(locations.map(l => [l.id, [r() * 50, r() * 50]])), tt = {};
  for (const a of locations) { tt[a.id] = {}; for (const b of locations) if (a.id !== b.id) tt[a.id][b.id] = Math.max(5, Math.round(Math.hypot(xy[a.id][0] - xy[b.id][0], xy[a.id][1] - xy[b.id][1]) * 0.8 + 5)); }
  for (const f of far) for (const a of locations) if (a.id !== f) { const m = H.trasferteMinuti[0] + Math.round(r() * (H.trasferteMinuti[1] - H.trasferteMinuti[0])); tt[f][a.id] = m; tt[a.id][f] = m; }
  const dwell = Object.fromEntries(locations.filter(l => l.tipo === 'cliente').map(l => [l.id, H.attesaClienteMinuti[0] + Math.round(r() * (H.attesaClienteMinuti[1] - H.attesaClienteMinuti[0]))]));
  const env = makeEnv(locations, tt, { dwell: t => ({ min: dwell[t.destinazione] ?? 60, source: 'ipotesi' }) });
  const days = 3 + Math.floor(r() * 4), d0 = Date.parse('2027-01-11T00:00:00Z') / 86400000, trips = [];
  for (let d = 0; d < days; d++) {
    const date = new Date((d0 + d) * 86400000).toISOString().slice(0, 10), sat = d === 5, n = Math.max(10, Math.round(25 * C.tripsPerDriverDay + 4 * gauss(r)));
    for (let i = 0; i < n; i++) {
      const imp = r() < 0.5, p = pick(['NA', 'SA']), c = 'C' + (1 + Math.floor(r() * 10)), trasf = far.has(c) || r() < H.quotaTrasferte / 4;
      let v = lognormal(r, C.meanTariff, H.sigmaTariffa) + (r() < H.quotaConExtra ? lognormal(r, C.meanExtraPerTrip / H.quotaConExtra, 0.4) : 0);
      if (sat) v *= C.saturdayRatio;
      trips.push({ id: 'V' + String(trips.length + 1).padStart(4, '0'), cliente: 'Cliente ' + c.slice(1), compagnia: pick(COMPAGNIE), formato: pick(['20', '40', '40', '40HC']), data: date, ora: String(7 + Math.floor(r() * 9)).padStart(2, '0') + ':' + pick(['00', '15', '30', '45']),
        tipo: r() < 0.25 ? 'sgancio' : 'diretto', operazione: imp ? 'scarico' : 'carico', ritiro: imp ? p : 'DEP', destinazione: c, riconsegna: '', trasferta: trasf, sabato: sat, valore: Math.round(v * 100) / 100, ...(r() < 0.5 ? { container: 'X' } : {}) });
    }
  }
  trips.forEach((t, i) => { if (t.tipo === 'diretto') t.riconsegna = t.operazione === 'scarico' ? 'DEP' : pick(['NA', 'SA']); if (t.container) t.container = 'MSKU' + String(100000 + i).padStart(6, '0') + '0'; });
  if (feasibile) {
    const L = Object.fromEntries(locations.map(l => [l.id, l])), close = id => L[id]?.orari?.['*']?.[0]?.[1] ?? 1440, tm = (a, b) => (a === b ? 0 : tt[a]?.[b] ?? 0);
    for (const t of trips) {
      const c = t.destinazione, est = tm(t.ritiro, c) + (dwell[c] ?? 60) + (t.tipo === 'diretto' ? tm(c, t.riconsegna) : 0) + (t.tipo === 'diretto' ? DEFAULTS.serviceDiretto : DEFAULTS.serviceSgancio) + DEFAULTS.portService + DEFAULTS.tolerance + H.margineMargine, bound = t.tipo === 'diretto' ? close(t.riconsegna) : close(c) < 1440 ? close(c) : 1440;
      const [h, m] = t.ora.split(':').map(Number), cur = h * 60 + m, max = Math.max(7 * 60, Math.floor((bound - est) / 15) * 15);
      if (cur > max) t.ora = String(Math.floor(max / 60)).padStart(2, '0') + ':' + String(max % 60).padStart(2, '0');
    }
  }

  return { env, trips, drivers: demoDrivers(25) };
}
const sig = p => JSON.stringify([p.byDriver.map(b => [b.driver.id, b.trips.map(t => t.id)]), p.unassigned.map(u => [u.id, u.code])]);
/** Causa di mancata assegnazione: chiusura di prova iniettata (guasto deliberato), fuori orario di struttura, capacità autisti, altro. */
export const causa = u => (/chiusura di prova/.test(u.reason) ? 'chiusuraDiProva' : /fuori orario|PORTO_CHIUSO/.test(u.reason + u.code) ? 'fuoriOrarioStruttura' : u.code === 'CAPACITA' ? 'capacitaAutisti' : 'altro');
export function run52(N = 200, opts = {}) {
  const fail = [], rows = [];
  for (let s = 1; s <= N; s++) {
    const sc = scenario52(s, opts), cfg = applyCalibration({ ...DEFAULTS, navettaValue: IPOTESI.valoreNavetta }), plan = planTrips(sc.trips, sc.drivers, sc.env, cfg);
    for (const e of verify(plan, sc.trips, sc.env)) fail.push(`scenario ${s}: ${e}`);
    if (sig(plan) !== sig(planTrips(sc.trips.map(({ container, ...t }) => t), sc.drivers, sc.env, cfg))) fail.push(`scenario ${s}: il piano dipende dal numero container`);
    if (sig(plan) !== sig(planTrips(sc.trips, sc.drivers, sc.env, cfg))) fail.push(`scenario ${s}: non deterministico`);
    const byId = Object.fromEntries(sc.trips.map(t => [t.id, t])), day = {};
    for (const b of plan.byDriver) for (const t of b.trips) { const k = b.driver.id + '|' + t.data; day[k] = (day[k] || 0) + (t.valore || 0); }
    const wk = [], sa = []; for (const [k, v] of Object.entries(day)) (byId[plan.byDriver.flatMap(b => b.trips).find(t => k.endsWith(t.data))?.id]?.sabato ? sa : wk).push(v);
    const seg = plan.byDriver.flatMap(b => b.ev.seg), nav = seg.filter(g => g.nav).length, rip = plan.byDriver.reduce((a, b) => a + b.ev.seg.filter((g, i, A) => i && g.from - A[i - 1].to >= plan.cfg.dailyRest).length, 0);
    const m = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    rows.push({ s, viaggi: sc.trips.length, senzaNumero: sc.trips.filter(pendingContainer).length, trasferte: sc.trips.filter(t => t.trasferta).length, assegnati: plan.kpi.assigned, nonAssegnati: plan.kpi.unassigned, portoChiuso: plan.unassigned.filter(u => u.code === 'PORTO_CHIUSO').length, mediaFerialeAutistaGiorno: m(wk), mediaSabatoAutistaGiorno: m(sa), proiezioneMensile: plan.kpi.monthProjection, guidaVuotoMin: plan.kpi.emptyMin, attesaMin: plan.kpi.waitMin, impegnoMedioMin: plan.byDriver.reduce((a, b) => a + b.ev.engaged, 0) / 25, navette: nav, pause: seg.filter(g => g.k === 'pausa').length, riposi: rip, cause: plan.unassigned.reduce((a, u) => { const k = causa(u); a[k] = (a[k] || 0) + 1; return a; }, {}), codici: Object.fromEntries(plan.unassigned.map(u => u.code).filter((c, i, A) => A.indexOf(c) === i).map(c => [c, plan.unassigned.filter(u => u.code === c).length])) });
  }
  const avg = k => { const v = rows.map(r => r[k]).filter(x => x != null); return v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null; };
  const tot = k => rows.reduce((a, r) => a + r[k], 0);
  return { fail, rows, summary: { scenari: N, autisti: 25, viaggiTotali: tot('viaggi'), senzaNumero: tot('senzaNumero'), trasferte: tot('trasferte'), assegnatiMedi: avg('assegnati'), nonAssegnatiMedi: avg('nonAssegnati'), portoChiusoTotale: tot('portoChiuso'),
    mediaFerialeAutistaGiorno: avg('mediaFerialeAutistaGiorno'), mediaSabatoAutistaGiorno: avg('mediaSabatoAutistaGiorno'), obiettivi: { feriale: C.weekdayTarget, sabato: C.saturdayTarget, mensile: C.monthTarget }, proiezioneMensileMedia: avg('proiezioneMensile'), guidaVuotoMedia: avg('guidaVuotoMin'), attesaMedia: avg('attesaMin'), impegnoMedioMin: avg('impegnoMedioMin'), navette: tot('navette'), pause: tot('pause'), riposi: tot('riposi'), nonAssegnatiPerCausa: rows.reduce((a, r) => { for (const [c, n] of Object.entries(r.cause)) a[c] = (a[c] || 0) + n; return a; }, {}), nonAssegnatiPerCodice: rows.reduce((a, r) => { for (const [c, n] of Object.entries(r.codici)) a[c] = (a[c] || 0) + n; return a; }, {}), ipotesi: IPOTESI, errori: fail.length } };
}
if (import.meta.url === 'file://' + process.argv[1]) {
  const N = +process.argv[2] || 200, { fail, rows, summary } = run52(N, { feasibile: process.env.STRESS !== '1' });
  console.log(JSON.stringify(summary, null, 1)); if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify({ summary, scenari: rows }, null, 1));
  if (fail.length) { console.error(fail.slice(0, 30).join('\n')); process.exit(1); }
}
