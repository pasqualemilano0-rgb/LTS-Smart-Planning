import { planTrips, rng, DEFAULTS, normalizeTrip, travel, makeEnv } from '../../engine.js';
import { demoEnv, demoDrivers, demoTrips } from './demo.js';
import { Memory, memStore } from '../../memory.js';

export const TIPI_SCENARIO = ['base', 'sovrapposti', 'traffico', 'congestione-porto', 'permanenze-lunghe', 'sganci', 'indisponibilita', 'riposi', 'incompatibilita', 'squilibri', 'dati-mancanti', 'mezzanotte'];
const CLIENTI = Array.from({ length: 12 }, (_, i) => 'Cliente demo ' + (i + 1));
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

export function world(s) {
  const r = rng(s * 104729), type = TIPI_SCENARIO[s % 12];
  const truth = { dwell: Object.fromEntries(CLIENTI.map(c => [c, [30, 45, 60, 90, 150, 220][Math.floor(r() * 6)]])), traffic: type === 'traffico' ? 1.2 + r() * 0.3 : 1 + r() * 0.1, port: type === 'congestione-porto' ? 30 + Math.floor(r() * 30) : 0, noise: 0.18 };
  if (type === 'permanenze-lunghe') for (const c of CLIENTI.slice(0, 4)) truth.dwell[c] = 180 + Math.floor(r() * 120);
  return { r, type, truth };
}
const sample = (truth, client, r) => Math.max(5, Math.round(truth.dwell[client] * Math.exp(truth.noise * gauss(r))));

export async function train(env, truth, n, seed, origine = 'simulazione') {
  const mem = await new Memory(memStore(), { origini: [origine] }).load(), r = rng(seed);
  for (const c of CLIENTI) for (const site of ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8']) for (let i = 0; i < n; i++) {
    const h = 6 + Math.floor(r() * 12), min = sample(truth, c, r), a = h * 60, p = (a + min) % 1440;
    await mem.registerDwell({ cliente: c, sito: site, op: r() < 0.5 ? 'carico' : 'scarico', data: '2026-11-' + String(1 + Math.floor(r() * 28)).padStart(2, '0'), arrivo: `${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`, partenza: `${String(Math.floor(p / 60)).padStart(2, '0')}:${String(p % 60).padStart(2, '0')}`, formato: '40', origine });
  }
  if (n > 0) for (const a of ['NA', 'SA', 'DEP', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8']) for (const b of ['NA', 'SA', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8']) { if (a === b) continue; const base = travel(env, a, b); if (!base) continue; for (let i = 0; i < Math.min(n, 6); i++) await mem.add({ tipo: 'percorrenza', origine, a, b, previsti: base, effettivi: Math.round(base * truth.traffic * Math.exp(0.08 * gauss(r))) }); }
  if (n > 0 && truth.port > 0) for (const p of ['NA', 'SA']) for (let i = 0; i < Math.min(n, 8); i++) await mem.add({ tipo: 'ritardo', origine, causa: 'porto', porto: p, minuti: Math.max(0, Math.round(truth.port + 5 * gauss(r))) });
  return mem;
}
/** Esecuzione con durate "vere": misura puntualità, vuoto, attese, errore di previsione. */
export function replay(plan, env, truth, seed) {
  const r = rng(seed), cfg = plan.cfg; let late = 0, onTime = 0, n = 0, lateMin = 0, empty = 0, wait = 0, absErr = 0, ne = 0;
  const earn = [], hours = [];
  for (const b of plan.byDriver) {
    let loc = b.driver.base, now = null, e = 0, start0 = null, end = null;
    for (const t0 of b.trips) {
      const t = normalizeTrip(t0), tt = Math.round((travel(env, loc, t.ritiro) ?? 0) * truth.traffic);
      const arr = (now ?? t.start - tt) + tt, begin = Math.max(arr, t.start);
      if (start0 === null) start0 = Math.min(arr - tt, t.start - tt);
      const dwell = t.tipo === 'diretto' ? sample(truth, t.cliente, r) : cfg.serviceSgancio;
      const pred = b.ev.per.find(p => p.id === t.id)?.dwell;
      if (t.tipo === 'diretto' && pred != null) { absErr += Math.abs(pred - dwell); ne++; }
      const leg1 = Math.round((travel(env, t.ritiro, t.destinazione) ?? 0) * truth.traffic), leg2 = t.tipo === 'diretto' ? Math.round((travel(env, t.destinazione, t.riconsegna) ?? 0) * truth.traffic) : 0;
      const ps = (env.loc[t.ritiro].porto ? cfg.portService + truth.port : 0) + (t.tipo === 'diretto' && env.loc[t.riconsegna]?.porto ? cfg.portService + truth.port : 0);
      const lateBy = Math.max(0, arr - t.start); n++;
      if (lateBy > cfg.tolerance) { late++; lateMin += lateBy; } else onTime++;
      empty += tt; wait += Math.max(0, t.start - arr);
      now = begin + ps + leg1 + dwell + leg2; end = now; loc = t.tipo === 'diretto' ? t.riconsegna : t.destinazione; e += t.valore || 0;
    }
    earn.push(e); hours.push(start0 === null ? 0 : (end - start0) / 60);
  }
  const m = a => a.reduce((s, x) => s + x, 0) / (a.length || 1), sd = a => Math.sqrt(m(a.map(x => (x - m(a)) ** 2)));
  return { n, puntuali: n ? onTime / n : 1, ritardoMedio: late ? lateMin / late : 0, vuoto: empty, attese: wait, maeDwell: ne ? absErr / ne : null, stdEarn: sd(earn), stdOre: sd(hours) };
}

export function scenario(s) {
  const { r, type, truth } = world(s), scale = [0.5, 1, 1.5, 2, 3][Math.floor(r() * 5)];
  const env = demoEnv(s, type === 'mezzanotte' ? 2 : scale);
  let n = 20 + Math.floor(r() * 160), days = 1 + Math.floor(r() * 5), opts = { peak: r() < 0.3, sgancio: r() * 0.6 };
  if (type === 'sovrapposti') { opts.peak = true; n = Math.max(n, 120); }
  if (type === 'sganci') opts.sgancio = 0.8;
  if (type === 'permanenze-lunghe') opts.sgancio = 0.05;
  if (type === 'riposi') { days = 7; n = Math.max(n, 400); opts.peak = true; }
  const trips = demoTrips(env, s * 31, n, days, '2026-12-21', opts).map((t, i) => ({ ...t, cliente: CLIENTI[(i * 7 + s) % 12], operazione: i % 2 ? 'scarico' : 'carico', priorita: ['alta', 'normale', 'normale', 'bassa'][i % 4], destinazione: t.tipo === 'diretto' || r() < 0.5 ? t.destinazione : t.destinazione }));
  if (type === 'mezzanotte') trips.forEach((t, i) => { if (i % 3 === 0) t.ora = ['21:00', '22:00', '22:30', '23:00', '23:30'][i % 5]; });
  let drivers = demoDrivers(25), cfg = { ...DEFAULTS, targetDay: [25, 35, 35, 50][Math.floor(r() * 4)] };
  if (type === 'indisponibilita') drivers = drivers.map((d, i) => (i % 5 === 0 ? { ...d, indisponibile: ['2026-12-21', '2026-12-22'] } : d));
  if (type === 'incompatibilita') drivers = drivers.map((d, i) => (i % 2 ? { ...d, formati: d.formati.filter(f => f !== '40HC') } : d));
  if (type === 'squilibri') drivers = drivers.map((d, i) => ({ ...d, mtd: { earned: i % 3 === 0 ? 700 : i % 3 === 1 ? 200 : 0 } }));
  if (type === 'squilibri') cfg = { ...cfg, remainingDays: 10 };
  const inj = {};
  if (type === 'dati-mancanti') {
    const t = trips[0]; delete env.tt[t.ritiro][t.destinazione]; delete env.tt[t.destinazione][t.ritiro];
    trips.forEach(x => { if ((x.ritiro === t.ritiro && x.destinazione === t.destinazione) || (x.ritiro === t.destinazione && x.destinazione === t.ritiro)) inj[x.id] = 'PERCORRENZA'; });
    trips.push({ ...trips[1], id: 'X4', compagnia: '' }); inj.X4 = 'DATI';
    trips.push({ ...trips[2], id: 'X5', valore: null });
  }
  if (type === 'incompatibilita' && s % 24 === 8) { trips.push({ ...trips[0], id: 'X1', compagnia: 'Compagnia Z' }); drivers = drivers.map(d => ({ ...d, compagnie: ['Compagnia A', 'Compagnia B', 'Compagnia C', 'Compagnia D'] })); inj.X1 = 'NESSUN_MEZZO_COMPATIBILE'; }
  if (type === 'base' && s % 24 === 0) { trips.push({ ...trips[0], id: 'X2', ritiro: 'NA', destinazione: 'C1', tipo: 'sgancio', riconsegna: '', ora: '03:00' }); inj.X2 = 'PORTO_CHIUSO'; }
  if (type === 'sganci' && s % 24 === 5) { env.tt.C1.C2 = 400; env.tt.C2.C1 = 400; trips.push({ ...trips[0], id: 'X3', ritiro: 'C1', destinazione: 'C2', tipo: 'sgancio', riconsegna: '', ora: '10:00', formato: '40', compagnia: 'Compagnia A' }); inj.X3 = 'IMPOSSIBILE_DA_SOLO'; }
  let sat = null;
  if (type === 'sovrapposti' && s % 24 === 1) { const m = 30 + Math.floor(r() * 10); for (let i = 0; i < m; i++) trips.push({ ...trips[0], id: 'S' + i, formato: '40', compagnia: 'Compagnia A', ritiro: 'NA', destinazione: 'C3', tipo: 'sgancio', riconsegna: '', data: '2026-12-21', ora: '12:00' }); sat = m; }
  if (type === 'riposi' && s % 24 === 7) cfg = { ...cfg, divieti: [{ data: '2026-12-25', da: '00:00', a: '24:00', descrizione: 'divieto di prova', fonte: 'simulazione' }] };
  return { type, env, trips, drivers, cfg, truth, inj, sat, scale };
}
