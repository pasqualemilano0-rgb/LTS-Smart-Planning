/** V6.8 — ricalcolo mirato anti-imprevisti, margini prudenziali ed equità preventiva. Funzioni pure sopra il motore esistente (evaluate/planTrips): propongono, non applicano; ogni sequenza passa dai vincoli rigidi. */
import { evaluate, planTrips, normalizeTrip, compat, travel, validateTrip, dayToDate, dayIndex } from './engine.js';
import { applicaEvento, setStart } from './optimizer.js';
import { isOpen } from './terminals.js';
import { dirOf } from './flow.js';
import { tsOf } from './containers.js';
import { teste, nuovaObs, no } from './magazzino64.mjs';
import { registro, trovaBk } from './booking68.mjs';
import { economia, targets } from './assign53.mjs';

export const RITARDI = [15, 30, 60, 120];
export const TIPI_ALT = { sostituzione: 'Altro autista', sequenza: 'Stesso autista, nuovo orario', diretta: 'Consegna diretta', piazzale: 'Deposito al piazzale', rinvio: 'Rinvio' };
const by = (a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id)), r2 = x => Math.round(x * 100) / 100, minDi = v => (v ? tsOf(String(v).slice(0, 10), String(v).slice(11, 16)) : null);
const somma = (E, k) => Object.values(E).reduce((s, e) => s + e[k], 0), PEGGIO = ['nessuna', 'bassa', 'media', 'alta'];
/** Affidabilità della tratta: la peggiore fra dato di tabella e osservazioni; il valore inverso resta una stima. */
export function tratta(env, mem, a, b, when) {
  if (a === b) return { min: 0, fonte: 'stesso luogo', affidabilita: 'alta', n: 0 };
  const inv = env.tt[a]?.[b] == null, v = env.tt[a]?.[b] ?? env.tt[b]?.[a]; if (v == null) return null; const e = mem?.etaInfo?.(a, b, v, when) ?? { min: v, p50: v, p80: Math.round(v * 1.2), p90: Math.round(v * 1.4), n: 0, fonte: 'stima', affidabilita: 'nessuna' };
  return inv ? { ...e, fonte: e.fonte === 'osservazioni reali' ? e.fonte + ' su tabella inversa' : 'stima da valore inverso', affidabilita: e.affidabilita === 'nessuna' ? 'nessuna' : 'bassa' } : e;
}
const affid = (env, mem, ev) => PEGGIO[Math.min(3, ...ev.seg.filter(s => s.k.startsWith('guida') && s.a !== s.b).map(s => PEGGIO.indexOf(tratta(env, mem, s.a, s.b, { at: s.from, pv: s.pv })?.affidabilita ?? 'nessuna')))];
/** Arrivo alla struttura di riconsegna: è l'istante che il motore confronta con cut-off e chiusura (la fine comprende anche il servizio al varco). */
const arrivo = (ev, t, end) => (t.tipo === 'diretto' ? ev.seg.findLast(s => s.k === 'servizio' && s.trip === t.id && s.a === t.riconsegna)?.from : null) ?? end;
/** Primo minuto di chiusura dopo `m` nella stessa giornata (null = orari non disponibili). */
function chiude(l, m) { if (!l || isOpen(l, m).noData) return null; for (let x = m; x < m + 1440; x += 5) if (!isOpen(l, x).ok) { let y = x; while (y > m && !isOpen(l, y - 1).ok) y--; return y - 1; } return null; }
/** Margini per viaggio del piano: appuntamento, chiusura, cut-off; tenuta della sequenza con le percorrenze a P90 (`envP`). Nessuna misura = stima dichiarata. */
export function margini(plan, env, envP, cfg, mem) {
  const out = [];
  for (const b of plan.byDriver) {
    if (!b.trips.length) continue; const T = b.trips.map(t => (t.start == null ? normalizeTrip(t) : t)), pr = evaluate(b.driver, T, envP, cfg), aff = affid(env, mem, b.ev);
    b.ev.per.forEach((p, i) => { const t = T[i], fineP = pr.ok ? pr.per[i].end : null, g = arrivo(b.ev, t, p.end), dest = t.tipo === 'diretto' ? t.riconsegna : t.destinazione, ch = chiude(env.loc[dest], g), z = t.acc?.z ?? null;
      const mm = { appuntamento: t.start + cfg.tolerance - p.arr, chiusura: ch == null ? null : ch - g, cutoff: z == null ? null : z - g }, noti = Object.values(mm).filter(x => x != null), min = Math.min(...noti);
      out.push({ id: t.id, driver: b.driver.id, inizio: p.begin, fine: p.end, finePrudente: fineP, ...mm, cutoffPrudente: z == null || fineP == null ? null : z - arrivo(pr, t, fineP), minimo: min, tieneP90: pr.ok, motivoP90: pr.ok ? null : pr.reason, affidabilita: aff, livello: min < 0 ? 'bad' : !pr.ok || min < cfg.riskSlack ? 'warn' : 'ok' }); });
  }
  return out.sort((a, b) => ({ bad: 0, warn: 1, ok: 2 }[a.livello] - { bad: 0, warn: 1, ok: 2 }[b.livello]) || a.minimo - b.minimo);
}
/** Attesa dal cliente: misurata (≥3 permanenze reali) oppure ipotesi dichiarata, mai una media inventata. */
export function attesaCliente(mem, t) { const s = mem?.dwellEstimate?.(normalizeTrip(t)); return s?.n >= 3 ? { misurata: true, min: s.min, mediana: s.mediana, p90: s.p90, n: s.n } : { misurata: false, n: 0 }; }

/** RICALCOLO MIRATO. `accettato(t)`: { accettazione } se il pieno al piazzale è confermato, così la consegna diretta rispetta la finestra all'arrivo. Tocca solo i viaggi che l'evento rende ineseguibili; iniziati mai spostati; confermati solo con autorizzazione. Per ogni viaggio colpito elenca le alternative valide e compone la proposta. */
export function ricalcolaMirato({ trips, drivers, env, cfg, assign = {}, confermati = {}, evento, byNum = {}, magazzino = '', accettato = () => null, scelte = {}, mem = null, envPrudente = null, eco = [], fermo = () => false, ammesso = () => true }) {
  const att = trips.filter(t => assign[t.id] && t.esec !== 'completato'), A = applicaEvento({ trips: att, drivers, env, byNum }, evento), E = A.env, EP = envPrudente ? { ...envPrudente, locations: E.locations, loc: E.loc } : null, D = Object.fromEntries(A.drivers.map(d => [d.id, d]));
  const N = Object.fromEntries(A.trips.map(t => [t.id, normalizeTrip(t)])), G = Object.fromEntries(A.trips.map(t => [t.id, t])), iniz = new Set(att.filter(t => t.esec).map(t => t.id)), proj = Object.fromEntries(eco.map(e => [e.id, e.proiezione]));
  const seq = {}, ev = {}, prima = {}, colpiti = new Map(), inCorso = [], O = Object.fromEntries(att.map(t => [t.id, normalizeTrip(t)]));
  for (const d of A.drivers) {
    const d0 = drivers.find(x => x.id === d.id); let L = att.filter(t => assign[t.id] === d.id).map(t => N[t.id]).sort(by); const e0 = evaluate(d0, L.map(t => O[t.id]).sort(by), env, cfg); prima[d.id] = e0.ok ? e0 : evaluate(d0, [], env, cfg);
    for (const t of [...L]) { const c = byNum[t.container] && A.byNum[t.container], da = evento.tipo === 'container_non_disponibile' && t.container === evento.numero ? minDi(c?.dispPrevista ?? evento.fino) : null; if (da != null && t.start < da && !iniz.has(t.id)) { colpiti.set(t.id, 'container non pronto'); t.prontoDa = da; L = L.filter(x => x !== t); } }
    for (;;) { const e = evaluate(d, L, E, cfg); if (e.ok) { seq[d.id] = L; ev[d.id] = e; break; } const v = L.find(t => t.id === e.tripId) ?? L.at(-1); if (iniz.has(v.id)) inCorso.push({ id: v.id, motivo: e.reason }); else colpiti.set(v.id, e.reason); L = L.filter(t => t !== v); }
  }
  const sicuro = (d, L) => (EP ? evaluate(d, L, EP, cfg).ok : null), orari = t => ['data', 'ora'].reduce((o, k) => ({ ...o, [k]: t[k] }), {});
  const prova = (tipo, t, dId, patch, avvisi = []) => {
    const n = normalizeTrip({ ...G[t.id], ...patch, ...(patch.deposito68 ? { accettazione: undefined } : {}) }), d = D[dId]; if (!d || !compat(d, n) || !ammesso(d, n) || n.start == null || (n.prontoDa ?? t.prontoDa ?? -Infinity) > n.start || validateTrip(n, E).length) return null; const L = [...seq[dId], n].sort(by), e = evaluate(d, L, E, cfg); if (!e.ok) return null;
    const p = e.per.find(x => x.id === t.id), z = n.acc?.z ?? null, ok90 = sicuro(d, L);
    return { tipo, driver: dId, nome: d.nome, patch, L, e, avvisi, margine: n.start + cfg.tolerance - p.arr, cutoff: z == null ? null : z - arrivo(e, n, p.end), vuoto: e.empty - ev[dId].empty, attesa: e.wait - ev[dId].wait, compenso: e.earn - ev[dId].earn, valoreNoto: n.valore != null, tieneP90: ok90, affidabilita: affid(E, mem, e), rischio: ok90 === false ? 'alto' : ok90 ? 'basso' : 'da verificare' };
  };
  const primoOk = (tipo, t, L, patch, av) => { let b = null; for (const id of L) { const o = prova(tipo, t, id, patch, av); if (!o) continue; const s = [o.rischio === 'alto' ? 1 : 0, Math.round((o.vuoto + o.attesa * 0.3) / 15), (proj[id] ?? prima[id].earn) + ev[id].earn - prima[id].earn]; if (!b || s[0] < b.s[0] || (s[0] === b.s[0] && (s[1] < b.s[1] || (s[1] === b.s[1] && s[2] < b.s[2])))) b = { ...o, s }; } return b; };
  const opzioni = t => {
    const out = [], io = assign[t.id], tutti = Object.keys(D), q = G[t.id], add = o => o && out.push(o), f = q.finestra && [minDi(q.finestra.da), minDi(q.finestra.a)];
    add(primoOk('sostituzione', t, tutti.filter(i => i !== io), {}));
    for (let k = 15; k <= 240; k += 15) { const s = t.start + k, o = Math.floor(s / 1440) === Math.floor(t.start / 1440) && prova('sequenza', t, io, orari(setStart(q, s)), f && s >= f[0] && s <= f[1] ? [] : ['orario +' + k + ' min da concordare con il cliente']); if (o) { add(o); break; } }
    const ac = q.deposito68?.porto && accettato(q); if (ac) add(primoOk('diretta', t, tutti, { riconsegna: q.deposito68.porto, deposito68: undefined, ...(ac.accettazione ? { accettazione: { ...ac.accettazione, ...q.accettazione } } : {}) }));
    if (magazzino && dirOf(q) === 'export' && q.tipo === 'diretto' && !q.recupero && !q.deposito68 && q.riconsegna !== magazzino) add(primoOk('piazzale', t, tutti, { riconsegna: magazzino, deposito68: { porto: q.riconsegna } }, ['consegna al porto da programmare come viaggio distinto']));
    for (let g = 1; g <= 4; g++) { const s = t.start + g * 1440; if (new Date(Math.floor(s / 1440) * 864e5).getUTCDay() === 0) continue; const o = primoOk('rinvio', t, tutti, orari(setStart(q, s)), ['nuova data da concordare: ' + (colpiti.get(t.id) || 'evento')]); if (o) { add(o); break; } }
    return out;
  };
  const pr = { alta: 0, normale: 1, bassa: 2 }, righe = [], nuovo = Object.fromEntries(Object.entries(assign).filter(([id]) => !colpiti.has(id))), patch = {};
  for (const t of [...colpiti.keys()].map(id => N[id]).sort((a, b) => (pr[a.priorita] ?? 1) - (pr[b.priorita] ?? 1) || by(a, b))) {
    const op = fermo(t) ? [] : opzioni(t), s = scelte[t.id] === 'nessuna' ? null : op.find(o => o.tipo === scelte[t.id]) ?? [...op].sort((a, b) => (a.rischio === 'alto') - (b.rischio === 'alto'))[0] ?? null;
    if (s) { seq[s.driver] = s.L; ev[s.driver] = s.e; nuovo[t.id] = s.driver; patch[t.id] = s.patch; }
    righe.push({ id: t.id, da: assign[t.id], motivo: colpiti.get(t.id), confermato: !!confermati[t.id], scelta: s?.tipo ?? null, opzioni: op.map(({ L, e, s: _, ...o }) => o) });
  }
  const T2 = A.trips.map(t => { const p = { ...t, ...patch[t.id] }; if (p.deposito68) delete p.accettazione; for (const k of Object.keys(p)) if (p[k] === undefined) delete p[k]; return p; }), fuori = T2.filter(t => !nuovo[t.id]), plan = planTrips(T2.filter(t => nuovo[t.id]), A.drivers, E, cfg, { locks: nuovo, sequenza: true }), P0 = Object.values(prima), P1 = plan.byDriver.map(b => b.ev), dev = L => { const v = L.map(e => e.earn), m = v.reduce((a, b) => a + b, 0) / (v.length || 1); return r2(Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length || 1))); };
  plan.unassigned.push(...fuori.map(t => ({ id: t.id, code: 'RICALCOLO', reason: colpiti.get(t.id) || 'da riassegnare' }))); plan.kpi.unassigned += fuori.length; plan.kpi.trips += fuori.length;
  const m = L => ({ assegnati: somma(L, 'n'), vuoto: somma(L, 'empty'), attesa: somma(L, 'wait'), compensi: r2(somma(L, 'earn')), dispersione: dev(L) }), cambi = righe.filter(r => r.scelta && (nuovo[r.id] !== r.da || Object.keys(patch[r.id]).length));
  return { evento, trips: T2, plan, assign: Object.fromEntries(plan.byDriver.flatMap(b => b.trips.map(t => [t.id, b.driver.id]))), patch, colpiti: righe, inCorso, cambi: cambi.length, invariati: att.length - colpiti.size, richiedeAutorizzazione: righe.some(r => r.confermato), nonAssegnati: plan.unassigned, prima: { ...m(P0) }, dopo: { ...m(P1) } };
}
/** Simulazioni +15/+30/+60/+120: stessi dati, nessuna scrittura né apprendimento. */
export const simulaRitardi = (arg, tripIds, tipo = 'attesa_cliente', minuti = RITARDI) => minuti.map(x => { const r = ricalcolaMirato({ ...arg, scelte: {}, evento: { tipo, tripIds, minuti: x } }); return { minuti: x, simulazione: true, colpiti: r.colpiti, cambi: r.cambi, senzaSoluzione: r.colpiti.filter(c => !c.scelta).length, inCorso: r.inCorso, prima: r.prima, dopo: r.dopo }; });

/** EQUITÀ PREVENTIVA: maturato verificato, completato sul dispositivo, programmato e importi mancanti separati; fabbisogno residuo e viaggi utili. Dati incompleti = nessun giudizio. */
export function equitaPreventiva({ drivers, trips, assign = {}, cfg, oggi }) {
  const T = targets(cfg), mese = oggi.slice(0, 7), eco = economia({ drivers, trips, assign, cfg, oggi }), noto = trips.filter(t => t.valore != null && t.valore !== '' && Number.isFinite(+t.valore) && t.data?.slice(0, 7) === mese).map(t => +t.valore), medio = noto.length ? r2(noto.reduce((a, b) => a + b, 0) / noto.length) : null;
  const righe = eco.map((e, i) => {
    const d = drivers[i], own = trips.filter(t => (assign[t.id] ?? t.autista) === e.id && t.data?.slice(0, 7) === mese), fatti = own.filter(t => t.esec === 'completato'), senza = own.filter(t => t.valore == null || t.valore === '').length, verificato = d.mtd?.earned ?? null, doppio = verificato > 0 && !d.mtd?.al && fatti.length > 0;
    const incompleto = [verificato == null && 'maturato del Registro non disponibile', senza && senza + ' viaggi senza importo', doppio && 'maturato senza data: possibile sovrapposizione con i viaggi completati'].filter(Boolean);
    return { ...e, verificato, fonteMaturato: verificato == null ? null : d.mtd.fonte === 'lts' ? 'Registro Viaggi' : 'inserito a mano', completati: r2(e.maturato - (verificato ?? 0)), programmato: e.previsto, senzaImporto: senza, doppio, incompleto, viaggiUtili: e.gap > 0 && medio ? Math.ceil(e.gap / medio) : e.gap > 0 ? null : 0, sopraGiorno: e.fabbisognoGiorno > T.feriale };
  });
  const gap = r2(righe.reduce((s, r) => s + r.gap, 0)), liberi = trips.filter(t => t.esec !== 'completato' && !(assign[t.id] ?? t.autista) && t.data?.slice(0, 7) === mese), volume = r2(liberi.reduce((s, t) => s + (+t.valore || 0), 0));
  return { obiettivo: T, righe: righe.sort((a, b) => b.gap - a.gap), gap, volumeLibero: volume, fabbisogno: gap > volume ? { euro: r2(gap - volume), viaggi: medio ? Math.ceil((gap - volume) / medio) : null } : null, valoreMedio: medio };
}
/** `eco`: proiezioni che comprendono già il piano corrente (equitaPreventiva). Viaggi che avvicinano l'autista all'obiettivo: liberi o spostabili (mai iniziati/bloccati), solo se entrambe le sequenze restano valide e il vuoto totale non aumenta (i liberi possono aggiungerne). */
export function viaggiUtili(driverId, { plan, trips, env, cfg, bloccati = {}, eco = [] }) {
  const io = plan.byDriver.find(b => b.driver.id === driverId); if (!io) return []; const pj = Object.fromEntries(eco.map(e => [e.id, e.proiezione])), out = [], N = Object.fromEntries(trips.map(t => [t.id, t]));
  const cand = [...plan.unassigned.map(u => [N[u.id], null]), ...plan.byDriver.filter(b => b !== io).flatMap(b => b.trips.map(t => [N[t.id], b]))];
  for (const [t, da] of cand) {
    if (!t || t.esec || bloccati[t.id] || !(+t.valore > 0) || !compat(io.driver, t)) continue; const n = normalizeTrip(t); if (n.start == null || validateTrip(n, env).length) continue; const e = evaluate(io.driver, [...io.trips.map(normalizeTrip), n].sort(by), env, cfg); if (!e.ok) continue; const v1 = e.empty - io.ev.empty;
    if (da) { if ((pj[da.driver.id] ?? da.ev.earn) - +t.valore < (pj[driverId] ?? io.ev.earn)) continue; const r = evaluate(da.driver, da.trips.filter(x => x.id !== t.id).map(normalizeTrip), env, cfg); if (!r.ok || v1 + r.empty - da.ev.empty > 0) continue; out.push({ id: t.id, da: da.driver.id, valore: +t.valore, vuoto: v1 + r.empty - da.ev.empty }); } else out.push({ id: t.id, da: null, valore: +t.valore, vuoto: v1 });
  }
  return out.sort((a, b) => !!a.da - !!b.da || b.valore - a.valore || a.vuoto - b.vuoto);
}

const uguali = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null), DERIVATI = ['accettazione', 'spostatoDa', '_h', 'mod'];
const ultimo = (obs, tipo, id) => (tipo === 'container' ? teste(obs).find(c => c.numero === id) : tipo === 'booking' ? registro(obs).find(b => b.id === id) : obs.filter(o => o.tipo === tipo && !o.annullata && (o.cid ?? o.lid) === id).at(-1)?.dati) ?? null;
/** Revisioni registrate (la più recente per prima). */
export const revisioni = obs => { const m = new Map(); for (const o of obs) if (o.tipo === 'config' && !o.annullata && o.dati?.p68) m.set(o.cid, o.dati); return [...m.values()].sort((a, b) => b.n - a.n); };
/** Differenze esatte introdotte da una proposta accettata: fatti confermati, viaggi, autisti. Servono all'annullamento completo. */
export function creaRevisione({ S, obs, viste, ris, assignPrima, byNum = {}, now }) {
  const e = ris.evento, V = Object.fromEntries(viste.map(t => [t.id, t])), n = (revisioni(obs)[0]?.n ?? 0) + 1, trips = [], cat = [], locks = {};
  for (const t of ris.trips) { const v = V[t.id], s = S.trips.find(x => x.id === t.id); if (!v || !s) continue; const k = [...new Set([...Object.keys(v), ...Object.keys(t)])].filter(q => !DERIVATI.includes(q) && !uguali(v[q], t[q])); if (k.length) trips.push({ uid: s.uid, id: s.id, esec: s.esec ?? null, prima: Object.fromEntries(k.map(q => [q, s[q] ?? null])), dopo: Object.fromEntries(k.map(q => [q, t[q] ?? null])) }); }
  const add = (tipo, id, dopo) => { const c = ultimo(obs, tipo, id) ?? (tipo === 'anagrafica' ? S.locations.find(l => l.id === id) : null); cat.push({ tipo, id, prima: Object.fromEntries(Object.keys(dopo).map(k => [k, c?.[k] ?? null])), dopo }); };
  if (e.tipo === 'container_non_disponibile' && byNum[e.numero]) add('container', e.numero, { dispPrevista: e.fino, dispConfermata: null });
  if (e.tipo === 'terminal_chiuso') { const l = S.locations.find(x => x.id === e.sito); cat.push({ tipo: 'anagrafica', id: e.sito, prima: { chiusure: l?.chiusure ?? null }, dopo: { chiusure: [...(l?.chiusure ?? []), { data: e.data, da: e.da ?? null, a: e.a ?? null, motivo: e.motivo || 'chiusura comunicata' }] } }); }
  if (['cutoff', 'accettazione'].includes(e.tipo)) { const d = Object.fromEntries(['apertura', 'cutoff'].filter(k => e[k]).map(k => [k, e[k]])), R = registro(obs); add('nave', e.booking, d); for (const id of new Set(ris.trips.filter(t => t.booking === e.booking).map(t => trovaBk(R, t)?.id).filter(Boolean))) add('booking', id, d); }
  for (const c of ris.colpiti) if (S.locks?.[c.id] && ris.assign[c.id] !== S.locks[c.id]) locks[c.id] = [S.locks[c.id], ris.assign[c.id] ?? null];
  return { id: 'P68:' + n, p68: true, n, ts: now, stato: 'accettata', evento: e, trips, cat, locks, driver: e.tipo === 'autista_indisponibile' ? { id: e.driverId, data: e.data } : null, assignPrima, assignDopo: ris.assign };
}
/** Applica (`dopo`) o annulla (`prima`) una revisione sullo stato; restituisce l'annullamento per la transazione. Rifiuta se i dati sono cambiati nel frattempo. */
export function applicaRevisione(S, rv, verso) {
  const altro = verso === 'dopo' ? 'prima' : 'dopo', set = (o, p) => { for (const [k, v] of Object.entries(p)) if (v == null) delete o[k]; else o[k] = structuredClone(v); }, u = [];
  for (const m of rv.trips) { const t = S.trips.find(x => x.uid === m.uid); if (!t) no(`Il viaggio ${m.id} non esiste più.`); if (t.esec === 'completato' || (verso === 'prima' && (t.esec ?? null) !== m.esec)) no(`Il viaggio ${m.id} è già iniziato o completato: nessuna modifica automatica.`); if (Object.entries(m[altro]).some(([k, v]) => !uguali(t[k], v))) no(`Il viaggio ${m.id} è stato modificato dopo il calcolo: ricalcola.`); }
  const LOC = rv.cat.filter(c => c.tipo === 'anagrafica').map(c => [c, S.locations.find(l => l.id === c.id)]); for (const [c, l] of LOC) if (!l || Object.entries(c[altro]).some(([k, v]) => !uguali(l[k], v))) no('Orari del terminal modificati nel frattempo: ricalcola.');
  const d = rv.driver && S.drivers.find(x => x.id === rv.driver.id); if (rv.driver && !d) no('Autista non più in anagrafica.');
  for (const m of rv.trips) { const t = S.trips.find(x => x.uid === m.uid), p = Object.fromEntries(Object.keys(m[verso]).map(k => [k, t[k]])); set(t, m[verso]); u.push(() => { const y = S.trips.find(x => x.uid === m.uid); if (y) set(y, p); }); }
  for (const [c, l] of LOC) { const p = l.chiusure, q = S.priv?.loc?.[l.id]; set(l, c[verso]); if (l.fonte === 'lts') { const { nome, cliente, citta, ...rest } = l; (S.priv ||= { loc: {}, tt: {}, prof: {} }).loc[l.id] = rest; } u.push(() => { set(l, { chiusure: p }); if (l.fonte === 'lts') { if (q) S.priv.loc[l.id] = q; else delete S.priv.loc[l.id]; } }); }
  if (d) { const p = d.indisponibile, s = new Set(p ?? []); if (verso === 'dopo') { rv.driver.gia = s.has(rv.driver.data); s.add(rv.driver.data); } else if (!rv.driver.gia) s.delete(rv.driver.data); set(d, { indisponibile: s.size ? [...s] : null }); u.push(() => set(d, { indisponibile: p })); }
  const L = { ...S.locks }; S.locks ||= {}; for (const [id, [a, b]] of Object.entries(rv.locks)) { const v = verso === 'dopo' ? b : a; if (v) S.locks[id] = v; else delete S.locks[id]; } u.push(() => { for (const k of Object.keys(S.locks)) delete S.locks[k]; Object.assign(S.locks, L); });
  return () => u.reverse().forEach(f => f());
}
/** Osservazioni da scrivere con la revisione, nella stessa transazione dello stato. */
export function osservazioniRevisione(obs, rv, verso, now, S) {
  const out = [...obs]; for (const c of rv.cat) { const l = c.tipo === 'anagrafica' && S.locations.find(x => x.id === c.id); if (l?.fonte === 'lts') continue; const cur = ultimo(out, c.tipo, c.id) ?? l ?? { id: c.id, ...(c.tipo === 'nave' ? { booking: c.id } : {}) }; if (verso === 'prima' && Object.entries(c.dopo).some(([k, v]) => !uguali(cur[k], v))) no(`Dati di ${c.id} modificati dopo l’accettazione: annullamento non automatico.`); const d = { ...cur, ...Object.fromEntries(Object.entries(c[verso]).map(([k, v]) => [k, v ?? undefined])), ...(c.tipo === 'booking' ? { rev: (cur.rev ?? 0) + 1 } : {}) }, { cid, ...o } = nuovaObs(out, d, now, c.tipo, c.id); out.push(c.tipo === 'anagrafica' ? { ...o, lid: cid } : { ...o, cid }); }
  const f = { ...rv, stato: verso === 'dopo' ? 'accettata' : 'annullata', ...(verso === 'dopo' ? {} : { annullata: now }) }; out.push(nuovaObs(out, f, now, 'config', rv.id)); return out;
}
