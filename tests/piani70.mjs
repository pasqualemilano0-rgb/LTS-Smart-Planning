/** V7.0 — banco di pianificazione SINTETICO: stesse richieste e stessi autisti, piano con tempi attuali (Memory V6.8) e con tempi appresi, poi esecuzione con i tempi «veri». Ogni scenario anche con rotazioni sgancio/aggancio. Uso: node tests/piani70.mjs da a (reti; 50 scenari ciascuna) */
import { DEFAULTS, rng, makeEnv, planTrips, normalizeTrip, dayToDate } from '../engine.js';
import { applyCalibration } from '../calibration.js';
import { Memory, memStore, fascia } from '../memory.js';
import { dirOf } from '../flow.js';
import { isOpen } from '../terminals.js';
import { scenario52, IPOTESI } from './simulate-v52.mjs';
import { verify } from './verify.mjs';
import { creaIntelligenza, daMemoria } from '../intelligenza70.mjs';
import { agganci } from '../intelligenza70-piani.mjs';
import { programmatiDaPiano, euroCent } from '../compensi70.mjs';

const G0 = Math.floor(Date.parse('2027-01-11') / 864e5), hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
/** Rete con un anno di misure sintetiche nella Memory a perdere, lette poi dal contratto `daMemoria`. */
export async function rete(n) {
  const sc = scenario52(9000 + n), r = rng(n * 7717), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), K = {}, k = (x, sd) => (K[x] ??= Math.exp(sd * g())), C = sc.env.locations.filter(l => l.tipo === 'cliente').map(l => l.id), ts = d => (G0 - 365 + d) * 864e5;
  const vero = { viaggio: (a, b, at) => { const h = (((at % 1440) + 1440) % 1440) / 60, v = sc.env.tt[a][b]; return v * k(a + b, 0.1) * (h >= 7 && h < 10 ? 1.25 : h >= 16 && h < 19 ? 1.15 : 1); }, sosta: (c, op, at) => sc.env.dwell({ destinazione: c }).min * k(c + op, 0.15) * k(c + fascia(((at % 1440) + 1440) % 1440), 0.3), porto: (p, d, at) => (p === 'NA' ? 40 : 30) * k(p + d, 0.1) * (at % 1440 < 600 ? 1.25 : 1) };
  const obs = []; for (let i = 0; i < 6000; i++) { const d = Math.floor(i * 365 / 6000), c = C[Math.floor(r() * 10)], p = r() < 0.5 ? 'NA' : 'SA', op = r() < 0.5 ? 'carico' : 'scarico', at = 360 + Math.floor(r() * 660), data = dayToDate(G0 - 365 + d), t = ts(d) + at * 6e4, x = i % 3, fine = m => hm((at + m) % 1440), giorno = new Date(data).getUTCDay(), base = { id: 'M' + (i + 1), ts: t, origine: 'simulazione', data, giorno }; const rum = s => Math.exp(s * g());
    if (x === 0) { const min = Math.max(5, Math.round(vero.sosta(c, op, at) * rum(0.2))); obs.push({ ...base, tipo: 'permanenza', cliente: 'CLIENTE ' + c.slice(1), sito: c, op, arrivo: hm(at), partenza: fine(min), min, fascia: fascia(at) }); }
    else if (x === 1) { const L = [p, 'DEP'], z = L[Math.floor(r() * 2)], [a, b] = r() < 0.5 ? [z, c] : [c, z]; obs.push({ ...base, tipo: 'percorrenza', a, b, previsti: sc.env.tt[a][b], effettivi: Math.max(1, Math.round(vero.viaggio(a, b, at) * rum(0.08))), ora: hm(at) }); }
    else { const dir = r() < 0.5 ? 'import' : 'export', min = Math.max(5, Math.round(vero.porto(p, dir, at) * rum(0.25))); obs.push({ ...base, tipo: 'terminale', sito: p, dir, arrivo: hm(at), uscita: fine(min), min, fascia: fascia(at) }); } }
  const mem = new Memory(memStore(), { origini: ['simulazione'], now: () => G0 * 864e5 }); mem.obs = obs; mem.inval(); const IA = creaIntelligenza({ laboratorio: true, adesso: () => G0 * 1440 }), z = IA.applica('memoria', { generazione: 1, completa: true, eventi: daMemoria(obs, 'simulazione') });
  return { sc, vero, mem, IA, z, obs };
}
/** Rotazioni sintetiche: dopo parte degli sganci, aggancio presso lo stesso cliente con stessa tariffa. Il numero arriva dal cliente; se manca (15%) la richiesta resta fuori dal piano, nessun container viene scelto. */
export function conRotazioni(trips, sc, seme) {
  const r = rng(seme * 104729 + 7), chiude = id => sc.env.loc[id].orari['*'][0][1], H = [];
  for (const t of trips) { if (t.tipo !== 'sgancio' || r() >= 0.7) continue; const scarico = r() < 0.5, dest = scarico ? 'DEP' : r() < 0.5 ? 'NA' : 'SA', noto = r() < 0.85, s = normalizeTrip(t).start, m = Math.ceil((s % 1440 + sc.env.tt[t.ritiro][t.destinazione] * 1.25 + 110) / 15) * 15; if (m + sc.env.tt[t.destinazione][dest] * 1.3 + 60 > chiude(dest)) continue; H.push({ ...t, id: 'R' + t.id.slice(1), tipo: 'diretto', dh: true, recupero: true, operazione: scarico ? 'scarico' : 'carico', ora: hm(m), ritiro: t.destinazione, destinazione: dest, riconsegna: dest, container: noto ? 'TGHU' + t.id.slice(1).padStart(7, '0') : undefined }); }
  return [...trips, ...H];
}
export const pianificabili = trips => trips.filter(t => !t.recupero || t.container);
/** Causa unica di mancata assegnazione; per la capacità, il vincolo che ferma più autisti. */
export const causa = u => (u.code === 'IMPOSSIBILE_DA_SOLO' ? 'IMPOSSIBILE_DA_SOLO/' + (/(riconsegna|destinazione): /.test(u.reason) ? 'RICONSEGNA_CHIUSA' : /guida/.test(u.reason) ? 'LIMITE_GUIDA' : /impegno|riposo|lavoro/.test(u.reason) ? 'LIMITE_ORARIO' : 'ALTRO') : u.code !== 'CAPACITA' ? u.code : 'CAPACITA/' + ([...u.reason.matchAll(/([A-Z_]+)×(\d+)/g)].sort((a, b) => b[2] - a[2])[0]?.[1] ?? 'n/d'));
const devStd = L => { const m = L.reduce((a, b) => a + b, 0) / L.length; return Math.sqrt(L.reduce((a, b) => a + (b - m) ** 2, 0) / L.length); };
/** Esecuzione: si parte all'ora prevista dal piano, poi valgono i tempi veri (gli stessi per i due piani). Ogni viaggio ha un solo esito: riuscito, oppure non riuscito per ritardo, terminal chiuso o entrambi. km sintetici: inverso della formula del generatore (min = km × 0,8 + 5). */
export function esegui(plan, trips, sc, vero, seme) {
  const O = { richieste: trips.length, assegnati: 0, riusciti: 0, soloRitardo: 0, soloChiuso: 0, ritardoEChiuso: 0, inRitardo: 0, minutiRitardo: 0, chiusi: 0, vuoto: 0, vuotoKm: 0, cause: {} }, rum = (id, s) => { const r = rng([...(id + seme)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0); r(); return Math.exp(s * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())); }, V = (a, b, at, id) => (a === b ? 0 : vero.viaggio(a, b, at) * rum(id, 0.08)), T = new Map(trips.map(t => [t.id, normalizeTrip(t)]));
  for (const b of plan.byDriver) { let ora = null, qui = b.driver.base; for (const x of b.trips) { const t = T.get(x.id), p = b.ev.per.find(y => y.id === x.id), guida = b.ev.seg.find(s => s.trip === x.id), via = Math.max(ora ?? -Infinity, guida?.from ?? p.begin ?? t.start), d = dirOf(t), dv = V(qui, t.ritiro, via, t.id + 'a'), arr = via + dv, rit = arr - t.start - plan.cfg.tolerance; let chiuso = false; O.assegnati++; O.vuoto += dv; if (qui !== t.ritiro) O.vuotoKm += Math.max(0, ((sc.env.tt[qui]?.[t.ritiro] ?? sc.env.tt[t.ritiro]?.[qui]) - 5) / 0.8); if (rit > 0) { O.inRitardo++; O.minutiRitardo += rit; }
    const po = (l, at, z) => (sc.env.loc[l].porto ? vero.porto(l, d, at) * rum(t.id + z, 0.25) : 0); ora = Math.max(arr, t.start); ora += po(t.ritiro, ora, 'p'); ora += V(t.ritiro, t.destinazione, ora, t.id + 'b'); ora += t.tipo === 'diretto' && !t.dh ? vero.sosta(t.destinazione, t.operazione, ora) * rum(t.id + 's', 0.2) : plan.cfg.serviceSgancio; qui = t.destinazione;
    if (t.tipo === 'diretto') { ora += V(qui, t.riconsegna, ora, t.id + 'c'); qui = t.riconsegna; if (!isOpen(sc.env.loc[qui], Math.round(ora)).ok) { chiuso = true; O.chiusi++; } ora += po(qui, ora, 'q'); }
    O[rit > 0 ? (chiuso ? 'ritardoEChiuso' : 'soloRitardo') : chiuso ? 'soloChiuso' : 'riusciti']++; } }
  for (const u of plan.unassigned) O.cause[causa(u)] = (O.cause[causa(u)] ?? 0) + 1; const muti = trips.length - pianificabili(trips).length; if (muti) O.cause.NUMERO_NON_COMUNICATO = muti;
  const P = programmatiDaPiano(plan, trips, { oggi: '2027-01-01', mese: '2027-01' }), per = plan.byDriver.map(b => P.filter(p => p.autista === b.driver.id).reduce((a, p) => a + p.cents, 0) / 100), lordo = plan.byDriver.reduce((a, b) => a + euroCent(b.ev.earn), 0) / 100;
  O.compensi = per.reduce((a, b) => a + b, 0); O.doppiEvitati = lordo - O.compensi; O.rotazioni = P.filter(p => p.rotazione).length / 2; O.dispersione = devStd(per); O.minimo = Math.min(...per); O.massimo = Math.max(...per); return O;
}
export async function banco(n, casi = 50, rotazione = false) {
  const R = await rete(n), cfg = applyCalibration({ ...DEFAULTS, navettaValue: IPOTESI.valoreNavetta }), err = [], righe = [], modi = { attuale: { dwell: R.mem.dwellHook(), adj: R.mem.etaCtx(0.8), term: R.mem.termHook() }, B: agganci(R.IA, { quando: G0 * 1440, servizio: cfg.serviceDiretto }) };
  R.IA.addestra(); for (let j = 0; j < casi; j++) {
    const D = scenario52(n * 1000 + j), stress = j % 5 === 0, base = stress ? D.trips : D.trips.filter(t => t.data <= '2027-01-12'), trips = rotazione ? conRotazioni(base, R.sc, n * 1000 + j) : base, si = pianificabili(trips), drivers = stress ? D.drivers : D.drivers.slice(0, 8 + j % 13), riga = { rete: n, j, stress, rotazione, agganci: trips.length - base.length, viaggi: trips.length, autisti: drivers.length, sganci: trips.filter(t => t.tipo === 'sgancio').length };
    for (const [m, h] of Object.entries(modi)) { const env = makeEnv(R.sc.env.locations, R.sc.env.tt, h), P = planTrips(si, drivers, env, cfg), O = riga[m] = esegui(P, trips, R.sc, R.vero, n + '|' + j), no = e => err.push(`rete ${n}/${j} ${m}: ${e}`); verify(P, si, env).forEach(no);
      if (O.assegnati !== P.kpi.assigned || O.assegnati + Object.values(O.cause).reduce((a, b) => a + b, 0) !== O.richieste || O.riusciti + O.soloRitardo + O.soloChiuso + O.ritardoEChiuso !== O.assegnati) no('conteggi non quadrano'); if (P.byDriver.some(b => b.trips.some(t => t.container !== si.find(x => x.id === t.id).container))) no('container sostituito'); } righe.push(riga);
  }
  return { err, righe };
}
if (import.meta.url === 'file://' + process.argv[1]) { const E = [], R = []; for (let n = +process.argv[2]; n <= +process.argv[3]; n++) { for (const rot of [false, true]) { const x = await banco(n, +process.argv[4] || 50, rot); E.push(...x.err); R.push(...x.righe); } } console.log(JSON.stringify({ err: E, righe: R })); }
