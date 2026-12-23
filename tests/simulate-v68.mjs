/** V6.8: 200 scenari × 25 autisti con imprevisti, booking multipli, piazzale, cut-off, compensi, due schede e guasti. Confronto con la risposta V6.6 (`replan`) sugli stessi dati. Tutto SINTETICO: nessuna memoria reale. Uso: node simulate-v68.mjs da a [file] */
import { writeFileSync } from 'node:fs';
import { DEFAULTS, rng, makeEnv, planTrips, normalizeTrip, evaluate } from '../engine.js';
import { scenario52, IPOTESI } from './simulate-v52.mjs';
import { stato53, IPOTESI53 } from './simulate-v53.mjs';
import { verify } from './verify.mjs';
import { applyCalibration } from '../calibration.js';
import { replan, applicaEvento } from '../optimizer.js';
import { economia } from '../assign53.mjs';
import { ricalcolaMirato, simulaRitardi, equitaPreventiva, viaggiUtili } from '../potenza68.mjs';
import { memCore } from '../core60.mjs';
import { Memory, memStore } from '../memory.js';
import { scheda, num, V } from './scheda68.mjs';
import { contatori, chiaveBk } from '../booking68.mjs';
import { statoPronto, categoria } from '../magazzino64.mjs';

const asg = p => Object.fromEntries(p.byDriver.flatMap(b => b.trips.map(t => [t.id, b.driver.id]))), dev = v => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / v.length); };
const misura = (p, eco) => ({ assegnati: p.kpi.assigned, persi: p.kpi.unassigned, vuoto: p.kpi.emptyMin, attesa: p.byDriver.reduce((a, b) => a + b.ev.wait, 0), dispersione: dev(p.byDriver.map(b => (eco[b.driver.id] ?? 0) + b.ev.earn)) });
export function scenario68(s) {
  const err = [], no = (c, m) => c || err.push(`scenario ${s}: ${m}`), sc = scenario52(s), st = stato53(s, sc), r = rng(s * 65537), cfg = applyCalibration({ ...DEFAULTS, navettaValue: IPOTESI.valoreNavetta }), pick = a => a[Math.floor(r() * a.length)];
  const trips = sc.trips.map((t, i) => (t.operazione === 'carico' && t.tipo === 'diretto' ? { ...t, booking: 'BK' + (i % 12), accettazione: { cutoff: t.data.slice(0, 8) + String(+t.data.slice(8) + 2).padStart(2, '0') + 'T18:00' } } : t)), D = st.drivers, P = planTrips(trips, D, sc.env, cfg), A = asg(P), T0 = trips.filter(t => A[t.id]), eco = economia({ drivers: D, trips: st.tuttiViaggi, assign: st.assign, cfg, oggi: IPOTESI53.oggi }), ecoM = Object.fromEntries(eco.map(e => [e.id, e.proiezione])); for (const e of verify(P, trips, sc.env)) no(0, 'piano ' + e);
  const t = pick(T0), exp = pick(T0.filter(t => t.booking)), cont = pick(T0.filter(t => t.container)), eventi = [{ tipo: 'autista_indisponibile', driverId: A[pick(T0).id], data: t.data }, { tipo: 'container_non_disponibile', numero: cont.container, fino: cont.data + 'T' + String(Math.min(21, +cont.ora.slice(0, 2) + 2)).padStart(2, '0') + ':00' }, { tipo: 'accettazione', booking: exp.booking, cutoff: exp.data + 'T' + exp.ora }, { tipo: 'attesa_cliente', tripId: t.id, minuti: pick([60, 120, 180]) }, { tipo: 'ritardo_rientro', tripId: t.id, minuti: 180 }, { tipo: 'terminal_chiuso', sito: pick(['NA', 'SA']), data: t.data, da: 720, a: 1080 }];
  const q = equitaPreventiva({ drivers: D, trips: [...st.tuttiViaggi, ...T0], assign: { ...st.assign, ...A }, cfg, oggi: IPOTESI53.oggi }), byNum = Object.fromEntries(T0.filter(t => t.container).map(t => [t.container, { numero: t.container }])), base = { trips: T0, drivers: D, env: sc.env, cfg, assign: A, confermati: A, byNum, magazzino: 'DEP', eco: q.righe }, snap = JSON.stringify([T0, D, A]), righe = [];
  for (const evento of eventi) {
    const n = ricalcolaMirato({ ...base, evento }), E = applicaEvento({ trips: T0, drivers: D, env: sc.env, byNum }, evento), col = new Set(n.colpiti.map(c => c.id)), ini = new Set(n.inCorso.map(c => c.id));
    for (const e of verify(n.plan, n.trips, E.env)) no(0, `${evento.tipo}: ${e}`); for (const [id, d] of Object.entries(A)) if (!col.has(id)) no(n.assign[id] === d, `${evento.tipo}: ${id} spostato senza motivo`); no(!n.colpiti.length || n.richiedeAutorizzazione, 'autorizzazione mancante'); no(!ini.size, 'in corso inatteso');
    for (const b of n.plan.byDriver) for (const p of b.ev.per) { const z = normalizeTrip(n.trips.find(t => t.id === p.id)).acc?.z; const g = b.ev.seg.findLast(x => x.k === 'servizio' && x.trip === p.id)?.from ?? p.end; no(z == null || g <= z, `${evento.tipo}: cut-off superato ${p.id}`); }
    const row = { evento: evento.tipo, colpiti: col.size, scelte: n.colpiti.map(c => c.scelta ?? 'nessuna'), v68: { ...misura(n.plan, ecoM), cambi: n.cambi } };
    // V6.6 conosceva questi tre eventi: stessi dati, stesse assegnazioni confermate.
    const v66 = { autista_indisponibile: evento, container_non_disponibile: evento, accettazione: { ...evento, tipo: 'cutoff' } }[evento.tipo]; if (v66) { const o = replan(T0, D, sc.env, cfg, { byNum }, { approved: A, evento: v66 }), p = o.best.plan; const e = verify(p, applicaEvento({ trips: T0, drivers: D, env: sc.env, byNum }, v66).trips, sc.env); row.v66 = { ...misura(p, ecoM), cambi: o.cambi.length, violazioni: e.length }; }
    righe.push(row);
  }
  const sim = simulaRitardi(base, [t.id]); no(sim.length === 4 && sim.every(x => x.simulazione), 'simulazioni'); no(JSON.stringify([T0, D, A]) === snap, 'dati modificati dal ricalcolo');
  const sotto = q.righe[0], u = viaggiUtili(sotto.id, { plan: P, trips: T0, env: sc.env, cfg, eco: q.righe })[0]; let equo = null;
  if (u) { const A2 = { ...A, [u.id]: sotto.id }, p2 = planTrips(T0, D, sc.env, cfg, { locks: A2 }); for (const e of verify(p2, T0, sc.env)) no(0, 'equità ' + e); const a = misura(P, ecoM), b = misura(p2, ecoM); no(b.assegnati === a.assegnati && b.vuoto <= a.vuoto && asg(p2)[u.id] === sotto.id, 'suggerimento di equità non valido'); no(b.dispersione <= a.dispersione + 1e-9, 'equità peggiorata'); equo = { prima: a.dispersione, dopo: b.dispersione }; }
  return { err, row: { s, viaggi: trips.length, assegnati: P.kpi.assigned, eventi: righe, equo, fabbisogno: q.fabbisogno?.viaggi ?? 0 } };
}
/** 25 autisti/unità su 4 booking: conferme doppie, seconda scheda, scrittura guasta, annullamenti, piazzale. Invarianti verificati dopo ogni passo. */
export async function operativo68(s) {
  const r = rng(s * 31337), err = [], core = memCore(), a = await scheda(core), N = 25, C = { passi: 0, rifiuti: 0, guasti: 0, doppi: 0 }, ids = [], esatto = {}; a.S.trips.push(...Array.from({ length: N }, (_, i) => V(i + 1, { booking: 'BK' + i % 4 }))); await a.salva();
  for (let k = 0; k < 4; k++) { const d = { numero: 'BK' + k, compagnia: 'MSC', terminal: 'NA', validoFino: '2027-01-31', qta: 3 + Math.floor(r() * 4), cutoff: '2027-01-15T12:00', fonte: 'Conferma manuale' }; ids[k] = chiaveBk(d); esatto[ids[k]] = d.qta; await a.bk('salva', ids[k], d); }
  const b = await scheda(core), stato = async () => { const z = await scheda(core), viste = new Set(); for (const x of z.B()) { const c = contatori(x, z.S); if (c.residui < 0 || c.riservati + c.ritirati + c.riutilizzi > esatto[x.id]) err.push(`operativo ${s}: unità oltre le autorizzate`); } for (const t of z.S.trips) if (t.container && !t.mag64) { if (viste.has(t.container)) err.push(`operativo ${s}: container doppio`); viste.add(t.container); } for (const c of z.list()) if (statoPronto(c, z.S).ok && !z.S.trips.some(t => t.container === c.numero && t.esec !== 'completato')) err.push(`operativo ${s}: pronto senza viaggio`); return z; };
  for (let i = 0; i < 40; i++) {
    const w = r() < 0.5 ? a : b, n = 1 + Math.floor(r() * N), id = ids[(n - 1) % 4], numero = num(s % 500 * 10 + Math.floor(r() * 30)), op = r(), fa = x => (op < 0.45 ? x.bk('ritiro', id, { uid: 'u' + n, numero }) : op < 0.6 ? x.bk('riserva', id, { uid: 'u' + n }) : op < 0.7 ? x.bk('annullaRitiro', id, { uid: 'u' + n, conferma: true }) : op < 0.8 ? x.bk('deposito', id, { uid: 'u' + n }) : op < 0.9 ? x.op('ingresso', w.t(n)?.container || numero, { flusso: 'export' }) : x.op('pronto', w.t(n)?.container || numero, { conferma: true })), u = w.amb.ses.unita; C.passi++;
    if (r() < 0.12) { C.guasti++; w.amb.ses.unita = async ({ prima }) => { prima()(); throw new Error('rete o disco'); }; await w.amb.ses.aggiorna(); await w.mem.sync(); const p = JSON.stringify([w.S.trips, w.B(), w.list()]); await fa(w).catch(() => {}); if (JSON.stringify([w.S.trips, w.B(), w.list()]) !== p) err.push(`operativo ${s}: scrittura parziale dopo il guasto`); w.amb.ses.unita = u; }
    const ris = await Promise.allSettled(r() < 0.3 ? [fa(a), fa(b)] : [fa(w)]); if (ris.length === 2) C.doppi++; for (const x of ris) if (x.status === 'rejected') { if (!x.reason.mag && !x.reason.conflitto && !x.reason.conferma) err.push(`operativo ${s}: ${x.reason.stack}`); C.rifiuti++; } if (i % 5 === 4) await stato();
  }
  const z = await stato(); return { err, op: { s, ...C, ritirati: z.S.trips.filter(t => t.container).length, piazzale: z.list().filter(c => categoria(c, z.S) !== 'usciti').length } };
}
/** 365 giorni SINTETICI in una memoria a perdere: traffico per fascia e direzione, poi misura su osservazioni mai viste e piani eseguiti con i tempi veri. */
export async function apprendimento68(seme, casi = 5) {
  const r = rng(seme * 7177), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), sc = scenario52(seme), mem = await new Memory(memStore()).load(), L = sc.env.locations.map(l => l.id), verso = {}, vero = (a, b, at) => { const h = ((at % 1440) + 1440) % 1440 / 60, v = verso[a + b] ??= 0.95 + r() * 0.2; return sc.env.tt[a][b] * v * (h >= 7 && h < 10 ? 1.35 : h >= 16 && h < 19 ? 1.25 : 1); }, d0 = Math.floor(Date.parse('2026-01-11') / 864e5), coppie = Array.from({ length: 60 }, () => { const a = L[Math.floor(r() * L.length)]; let b = a; while (b === a) b = L[Math.floor(r() * L.length)]; return [a, b]; });
  const oss = giorno => { const [a, b] = coppie[Math.floor(r() * coppie.length)], at = (d0 + giorno) * 1440 + 360 + Math.floor(r() * 780), m = at % 1440, eff = vero(a, b, at) * Math.exp(g() * 0.08) * (r() < 0.01 ? 6 : 1); return { a, b, at, previsti: sc.env.tt[a][b], effettivi: Math.max(1, Math.round(eff)), data: new Date((d0 + giorno) * 864e5).toISOString().slice(0, 10), ora: String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') }; };
  const visti = Array.from({ length: 365 * 12 }, (_, i) => oss(Math.floor(i / 12))); mem.obs = visti.map(({ at, ...o }, i) => ({ tipo: 'percorrenza', id: 'SIM' + i, ts: at * 6e4, origine: 'reale', ...o })); mem._c = null;
  const H = { v66: mem.etaHook(0.8), v68: mem.etaCtx(0.8), v68p90: mem.etaCtx(0.9, { prudente: true }) }, prove = Array.from({ length: 3000 }, () => oss(364)).filter(o => o.effettivi < o.previsti * 3), Q = {}; for (const [k, h] of Object.entries(H)) { const v = prove.map(o => [h(o.a, o.b, o.previsti, { at: o.at }), o.effettivi]); Q[k] = { copertura: v.filter(([p, e]) => e <= p).length / v.length, errore: v.reduce((a, [p, e]) => a + Math.abs(p - e) / e, 0) / v.length }; }
  const cfg = applyCalibration({ ...DEFAULTS }), T = Object.fromEntries(['v66', 'v68'].map(k => [k, { assegnati: 0, inRitardo: 0, vuoto: 0 }])), veroEnv = e => makeEnv(e.locations, e.tt, { adj: Object.assign((a, b, v, w) => (w?.at == null ? v : Math.round(vero(a, b, w.at))), { ctx: true }), dwell: e.dwell });
  for (let i = 0; i < casi; i++) { const trips = sc.trips.filter(t => t.data === '2027-01-' + (11 + i)); for (const k of ['v66', 'v68']) { const e = makeEnv(sc.env.locations, sc.env.tt, { adj: H[k], dwell: sc.env.dwell }), p = planTrips(trips, sc.drivers, e, cfg), V = veroEnv(sc.env); T[k].assegnati += p.kpi.assigned; T[k].vuoto += p.kpi.emptyMin; for (const b of p.byDriver) if (b.trips.length) { const N = b.trips.map(t => normalizeTrip(trips.find(x => x.id === t.id))); let q = N; while (q.length) { const x = evaluate(b.driver, q, V, cfg); if (x.ok) break; T[k].inRitardo++; q = q.filter(t => t.id !== (x.tripId ?? q.at(-1).id)); } } } }
  return { seme, osservazioni: visti.length, quantili: Q, piani: T };
}
if (import.meta.url === 'file://' + process.argv[1]) {
  const [da, a, f] = [+process.argv[2] || 1, +process.argv[3] || 200, process.argv[4]], fail = [], righe = [], operativi = []; for (let s = da; s <= a; s++) { const x = scenario68(s), y = await operativo68(s); fail.push(...x.err, ...y.err); righe.push(x.row); operativi.push(y.op); }
  const apprendimento = []; for (let s = da; s <= a; s += 10) apprendimento.push(await apprendimento68(s));
  if (f) writeFileSync(f, JSON.stringify({ fail, righe, operativi, apprendimento })); console.log(`scenari ${da}-${a}: ${fail.length} errori`); if (fail.length) { console.error(fail.slice(0, 20).join('\n')); process.exit(1); }
}
