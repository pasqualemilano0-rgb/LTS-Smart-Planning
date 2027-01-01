/** V5.3 — Predictive Overnight & Multi-Day Optimization. Orizzonte mobile ≥ 7 giorni per autista: enumera tutte le sequenze rientro/pernotto fattibili e propone; nulla è applicato senza conferma. Costi e velocità = parametri modificabili (ipotesi), compenso pernotto solo da LTS. */
import { travel, evaluate, normalizeTrip, dayIndex, parseTime } from './engine.js';
import { COSTI, costoPercorso, pernottoEuro } from './multiday53.mjs';
import { verificaRientro } from './ritorno53.mjs';
import { sganciaAggancia, haSemirimorchio } from './autisti.js';

export const PARAM = { giorniMin: 7, giorniMax: 11, sogliaPernottoMin: 90, costoOraImproduttiva: 10 };
const r2 = x => +x.toFixed(2), startOf = t => { const d = dayIndex(t.data), h = parseTime(t.ora); return d == null || h == null ? null : d * 1440 + h; };
const DAYN = d => new Date(d * 864e5).toISOString().slice(0, 10), wk = d => Math.floor((d + 3) / 7); // settimana lun-dom (1970-01-01 = giovedì)
const envF = (env, f) => f === 1 ? env : { ...env, adj: (a, b, v) => (env.adj ? env.adj(a, b, v) : v) * f };
/** Idoneità del luogo di riposo: loc.riposo === true idoneo, false no, assente = da verificare (non si presume). */
export const luogoRiposo = (env, id) => { const l = env.locations?.find(x => x.id === id); return !l ? 'da-verificare' : l.riposo === true ? 'idoneo' : l.riposo === false ? 'non-idoneo' : 'da-verificare'; };

function simula(vec, G, ctx) {
  const { driver, env, cfg, c, pern, fattore } = ctx, base = driver.base, rest = cfg.dailyRest ?? 660, restRid = cfg.dailyRestReduced ?? 540, maxExt = cfg.maxDriveExt ?? 600, maxD = cfg.maxDrive ?? 540;
  const T = (a, b) => travel(envF(env, fattore), a, b), n = G.length; let start = base, ridotti = 0, extW = {}, redW = {}, notti = 0, drive = 0, wait = 0, empty = 0, pausa = 0, ext = 0, run = 1; const why = [], sched = [], luoghi = [], settimane = {}, prevDay = [];
  for (let i = 0; i < n; i++) {
    const day = G[i], ev = ctx.ev(i, start); if (!ev.ok) return { fattibile: false, motivi: [`giorno ${DAYN(day.d)}: ${ev.reason ?? 'non eseguibile'}`] };
    const end = ev.seg.at(-1).to, loc = ev.endLoc, last = i === n - 1, ret = T(loc, base); if (ret == null) return { fattibile: false, motivi: ['percorrenza verso la base non definita'] };
    const act = last ? 'R' : vec[i], rv = verificaRientro(ev, act === 'R' ? ret : 0, cfg), guidaGiorno = ev.drive + (act === 'R' ? ret : 0), w = wk(day.d);
    if (!rv.ok) return { fattibile: false, motivi: [`giorno ${DAYN(day.d)}: ${rv.motivi[0]}`] };
    if (rv.esteso || ev.duties?.some(d => d.ext)) { ext++; extW[w] = (extW[w] ?? 0) + 1; if (extW[w] > (cfg.extPerWeek ?? 2)) return { fattibile: false, motivi: [`settimana del ${DAYN(day.d)}: guida estesa oltre ${cfg.extPerWeek ?? 2} volte`] }; }
    if (rv.ridotto || ev.duties?.some(d => d.red)) { redW[w] = (redW[w] ?? 0) + 1; if (redW[w] > (cfg.reducedPerWeek ?? 3)) return { fattibile: false, motivi: [`settimana del ${DAYN(day.d)}: impegno/riposo ridotto oltre ${cfg.reducedPerWeek ?? 3} volte`] }; }
    drive += guidaGiorno; wait += ev.wait; empty += ev.empty; pausa += ev.seg.filter(s => s.k === 'pausa').length + rv.pause;
    settimane[w] = (settimane[w] ?? 0) + guidaGiorno;
    if (!last) {
      const nx = G[i + 1], first = nx.trips[0], sNext = startOf(first), arrive = rv.fine, from = act === 'R' ? base : loc, dh = T(from, first.ritiro ?? first.destinazione) ?? 0, avail = sNext - dh - arrive;
      if (act === 'P') { const luogo = luogoRiposo(env, loc); if (luogo === 'non-idoneo') return { fattibile: false, motivi: [`luogo di riposo non idoneo (${loc})`] }; luoghi.push({ giorno: DAYN(day.d), luogo: loc, idoneita: luogo }); notti++; }
      if (avail < rest) { if (avail >= restRid && (redW[w] ?? 0) < (cfg.reducedPerWeek ?? 3)) { ridotti++; redW[w] = (redW[w] ?? 0) + 1; } else return { fattibile: false, motivi: [`riposo giornaliero insufficiente dopo il ${DAYN(day.d)} (${Math.max(0, Math.round(avail))} min su ${rest})`], riposoMancante: true }; }
      run = nx.d - day.d >= 2 ? 1 : run + 1; if (run >= 7) return { fattibile: false, motivi: ['riposo settimanale non garantito: 7 giorni consecutivi'] };
      start = act === 'R' ? base : loc; sched.push({ giorno: DAYN(day.d), azione: act === 'R' ? 'rientro' : 'pernotto', fineTurno: Math.round(end), da: loc });
    }
  }
  const prior = ctx.driver.ore ?? {}, ws = Object.keys(settimane).map(Number).sort((a, b) => a - b);
  for (const [k, w] of ws.entries()) { const tot = settimane[w] + (k === 0 ? prior.guidaSettimana ?? 0 : 0), bi = tot + (k > 0 ? settimane[ws[k - 1]] : prior.guidaSettimanaPrec ?? 0); if (tot > 3360) why.push('guida settimanale oltre 56 h'); if (bi > 5400) why.push('guida bisettimanale oltre 90 h'); }
  if (why.length) return { fattibile: false, motivi: why };
  const cp = costoPercorso(drive, c), idleMin = wait + empty, compenso = pern == null ? null : notti * pern, costo = cp.carburante + cp.pedaggi + (compenso ?? 0) + notti * (c.alloggio ?? 0) + idleMin / 60 * PARAM.costoOraImproduttiva;
  return { fattibile: true, motivi: [], notti, km: cp.km, guidaMin: Math.round(drive), attesaMin: Math.round(wait), vuotoMin: Math.round(empty), improduttivoMin: Math.round(idleMin), carburante: cp.carburante, pedaggi: cp.pedaggi, compensoPernotto: compenso, costo: r2(costo), ridotti, pauseDaAttesa: pausa, luoghi, sequenza: sched, compensoNonDisponibile: notti > 0 && pern == null };
}

/** Analisi di un autista sull'orizzonte mobile. trips: viaggi assegnati all'autista (non completati). */
export function analizzaAutista({ driver, trips, env, cfg, extras, costi = {}, da, fattore = 1, conMiope = false, conSequenze = false }) {
  const c = { ...COSTI, ...costi }, d0 = dayIndex(da), pern = pernottoEuro(extras), T = trips.filter(t => t.data && t.ora && dayIndex(t.data) >= d0 && dayIndex(t.data) <= d0 + 14).map(normalizeTrip).sort((a, b) => a.start - b.start);
  if (!T.length) return { autista: driver.id, giorni: 0, vuoto: true };
  if (haSemirimorchio(driver) && T.some(sganciaAggancia)) return { autista: driver.id, nome: driver.nome, consiglio: 'nessuna-sequenza-fattibile', scelta: null, sequenzeValutate: 0, sequenzeFattibili: 0, daVerificare: ['autista con semirimorchio assegnato a sgancio/aggancio: vincolo violato'], stato: 'da-verificare', confermaAmministratore: true, confronto: {} };
  const byDay = new Map(); for (const t of T) { const d = dayIndex(t.data); (byDay.get(d) ?? byDay.set(d, []).get(d)).push(t); }
  const G = [...byDay.keys()].sort((a, b) => a - b).slice(0, PARAM.giorniMax).map(d => ({ d, trips: byDay.get(d) })), daVerificare = [];
  const memo = new Map(), ev = (i, start) => { const k = i + '|' + start; if (!memo.has(k)) memo.set(k, evaluate({ ...driver, base: start }, G[i].trips, envF(env, fattore), cfg)); return memo.get(k); };
  if (!driver.ore || driver.ore.guidaSettimana == null) daVerificare.push('ore di guida residue non disponibili: controlli settimanali calcolati dal solo orizzonte');
  if (pern == null) daVerificare.push('compenso pernotto non disponibile in LTS: pernotto non stimabile');
  const orizzonte = { da: DAYN(G[0].d), a: DAYN(G.at(-1).d), giorniCalendario: Math.max(PARAM.giorniMin, G.at(-1).d - G[0].d + 1), giorniLavoro: G.length };
  const ctx = { driver, env, cfg, c, pern, fattore, ev }, nB = G.length - 1, tutte = [];
  for (let m = 0; m < (1 << nB); m++) { const vec = Array.from({ length: nB }, (_, i) => (m >> i) & 1 ? 'P' : 'R'), r = simula(vec, G, ctx); tutte.push({ vec, ...r }); }
  // niente pernotti inutili per distanze ridotte: scartato se il rientro in quel punto sarebbe fattibile e la base dista ≤ soglia
  const ok = tutte.filter(s => s.fattibile).filter(s => { if (pern == null && s.notti) return false; return s.vec.every((a, i) => { if (a !== 'P') return true; const alt = [...s.vec]; alt[i] = 'R'; const st = [driver.base]; for (let j = 0; j < i; j++) st.push(s.vec[j] === 'R' ? driver.base : ev(j, st[j]).endLoc); const loc = ev(i, st[i]).endLoc, r = travel(envF(env, fattore), loc, driver.base); return !(r != null && r <= PARAM.sogliaPernottoMin && tutte.find(x => x.vec.join('') === alt.join(''))?.fattibile); }); });
  const key = s => [s.costo, s.notti, s.km, s.improduttivoMin], cmp = (a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
  const best = f => ok.filter(f).sort(cmp)[0] ?? null, tutteR = tutte.find(s => s.vec.every(a => a === 'R')), rientro = tutteR && ok.includes(tutteR) ? tutteR : (tutteR?.fattibile ? tutteR : null);
  const anticipato = nB ? best(s => s.vec[0] === 'P') : null, successivo = nB ? best(s => s.vec[0] === 'R' && s.vec.includes('P')) : null, scelta = ok.length ? [...ok].sort(cmp)[0] : null;
  const confronto = { rientro: rientro ?? { fattibile: false, motivi: tutteR?.motivi ?? ['non applicabile'], inevitabilePernotto: true }, pernottoAnticipato: anticipato ?? { fattibile: false, motivi: nB ? ['nessuna sequenza fattibile con pernotto oggi (o pernotto inutile)'] : ['un solo giorno'] }, pernottoSuccessivo: successivo ?? { fattibile: false, motivi: nB ? ['nessuna sequenza con rientro oggi e pernotto successivo'] : ['un solo giorno'] } };
  const etichetta = !scelta ? 'nessuna-sequenza-fattibile' : scelta.vec[0] === 'P' ? 'pernotto-anticipato' : scelta.vec.includes('P') ? 'pernotto-successivo' : 'rientro';
  const rif = rientro ?? best(s => s.vec[0] === 'R'), risparmio = scelta && rif ? r2(rif.costo - scelta.costo) : null;
  if (scelta?.pauseDaAttesa) daVerificare.push(`${scelta.pauseDaAttesa} pause dedotte da attese: le attese non sono considerate riposo, confermare`);
  if (scelta?.luoghi.some(l => l.idoneita === 'da-verificare')) daVerificare.push('idoneità del luogo di riposo da verificare');
  let miope = null;
  if (conMiope) { const v = []; for (let i = 0; i < nB; i++) v.push(simula([...v, 'R'], G.slice(0, i + 2), ctx).fattibile ? 'R' : 'P'); miope = { vec: v, ...simula(v, G, ctx) }; }
  return { ...(conSequenze ? { sequenze: tutte } : {}), miope, autista: driver.id, nome: driver.nome, orizzonte, sequenzeValutate: tutte.length, sequenzeFattibili: ok.length, consiglio: etichetta, scelta, confronto, inevitabilePernotto: !rientro, risparmio, daVerificare, stato: daVerificare.length ? 'da-verificare' : 'ok', confermaAmministratore: true, stime: 'km da minuti × velocità media mezzo pesante (parametro), costi con parametri modificabili' };
}

/** Piano → analisi per tutti gli autisti assegnati. */
export function analizzaPiano({ plan, drivers, env, cfg, extras, costi, da, fattore = 1 }) {
  const D = Object.fromEntries(drivers.map(d => [d.id, d]));
  return plan.byDriver.map(b => analizzaAutista({ driver: D[b.driver.id] ?? b.driver, trips: b.trips, env, cfg, extras, costi, da, fattore })).filter(x => !x.vuoto);
}

/* ——— storico descrittivo: intervalli del workflow, NON guida effettiva ——— */
const med = v => { const s = [...v].sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
export function registraEsito(e, { id, previsto, reale, autista = '*' }) {
  if (!id || !(previsto > 0) || !(reale > 0)) return null;
  const cur = e && !e.eliminato ? e : { k: 'PRD:tempi|' + autista, autista, es: [] };
  if (cur.es.some(x => x.id === id)) return cur;
  return { ...cur, es: [...cur.es, { id, q: +(reale / previsto).toFixed(4), fonte: 'stati_workflow', previstoMin: previsto, intervalloWorkflowMin: reale }].slice(-120) };
}
/** Le durate del workflow possono includere attese e pause, a differenza dei
 * segmenti previsti. Anche i rapporti legacy privi di fonte restano consultabili
 * ma non possono moltiplicare tutte le percorrenze. F13.5 conserva dati
 * omogenei separati e richiede revisione; nessuna promozione automatica. */
export function storicoWorkflow53(e) {
  const values = (e?.es ?? []).map(x => x.q).filter(x => Number.isFinite(x) && x > 0);
  return { n: values.length, rapportoMedianoDescrittivo: values.length ? +med(values).toFixed(3) : null, fonte: 'workflow_o_legacy_non_misurato', calibra: false };
}
export const fattoreAppreso = _e => 1;
