/** V7.0 — dalle previsioni alle decisioni: agganci per engine.js/optimizer.js esistenti e proposte motivate. Cambia solo tempi e margini, mai vincoli; propone, non applica. */
import { alternatives, normalizeTrip } from './engine.js';
import { runStrategies } from './optimizer.js';
import { fascia } from './memory.js';

/** Agganci dwell/adj/term. Con meno di 5 misure proprie la stima di gruppo può solo allungare il valore predefinito, mai accorciarlo. `adj` usa il contesto (4° argomento) quando il motore V6.8 lo fornisce. */
export function agganci(IA, { quando, q = 'p80', servizio = 60 } = {}) {
  if (!Number.isFinite(quando)) throw new Error('Giorno di pianificazione obbligatorio.');
  const usa = (p, base) => (p[q] == null ? null : p.fonte === 'osservazioni' ? p[q] : Math.max(base, p[q])), M = new Map(), memo = (k, f) => { if (!M.has(k)) M.set(k, f()); return M.get(k); }, blocco = t => Math.floor(t / 120) * 120 + 60;
  const dwell = t => { if (t.start == null) return null; const op = t.operazione || 'scarico', at = blocco(t.start); return memo('d' + t.destinazione + op + at, () => { const p = IA.prevedi('permanenza', { sede: t.destinazione, op }, at), v = usa(p, servizio); return v == null ? null : { min: Math.ceil(v), source: p.fonte === 'osservazioni' ? 'appreso' : 'gruppo', n: p.n, livello: p.livello, qualita: p.qualita, p80: p.p80, p90: p.p90 }; }); };
  const tratta = (a, b, v, at) => memo('a' + a + '>' + b + v + '@' + at, () => usa(IA.prevedi('percorrenza', { a, b, previsti: v }, at), v) ?? v), g0 = Math.floor(quando / 1440) * 1440;
  // Senza orario (motore attuale) vale la mediana delle fasce operative; con l'orario (V6.8) la fascia effettiva.
  const adj = (a, b, v, w) => (!(v > 0) ? v : w?.at != null ? tratta(a, b, v, blocco(w.at)) : [420, 780, 1020].map(m => tratta(a, b, v, blocco(g0 + m))).sort((x, y) => x - y)[1]); adj.ctx = true;
  const term = (id, time, base, dir) => { if (!dir) return null; const at = blocco(time); return memo('t' + id + dir + base + '@' + at, () => { const v = usa(IA.prevedi('terminale', { sede: id, op: dir }, at), base); return v == null ? null : Math.max(0, Math.ceil(v) - base); }); };
  return { dwell, adj, term };
}
/** Fasce più rapide della stessa sede e operazione, solo con almeno 5 misure per fascia e differenza utile. */
export function fasceMigliori(IA, sede, op, giorno, ora, { minimo = 15 } = {}) {
  const base = giorno * 1440, P = [420, 600, 840, 1020].map(m => ({ fascia: fascia(m), m, p: IA.prevedi('permanenza', { sede, op }, base + m) })), qui = P.find(x => x.fascia === fascia(ora)); if (!qui || qui.p.n < 5) return [];
  return P.filter((x, i) => x.fascia !== qui.fascia && P.findIndex(y => y.fascia === x.fascia) === i && /fascia/.test(x.p.livello) && x.p.livello.startsWith('sede') && qui.p.p80 - x.p.p80 >= minimo).map(x => ({ fascia: x.fascia, risparmioP80: Math.round(qui.p.p80 - x.p.p80), attesaP80: x.p.p80, misure: x.p.n, qualita: x.p.qualita })).sort((a, b) => b.risparmioP80 - a.risparmioP80);
}
/** Ultimo punto certo: ultimo evento operativo confermato, con ora. Non è la posizione attuale. */
export function ultimoPunto(eventi, autista, adesso) { const e = eventi.filter(x => x.autista === autista && x.confermato === true && x.luogo && Number.isFinite(x.at) && x.at <= adesso).sort((a, b) => b.at - a.at)[0]; return e ? { luogo: e.luogo, at: e.at, minutiFa: adesso - e.at, nota: 'ultimo evento confermato, non posizione attuale' } : null; }
/** Piano con tempi appresi accanto a quello attuale, e per ogni viaggio fino a tre alternative fattibili motivate. Nessun effetto su `trips`; le assegnazioni approvate restano bloccate. */
export function proponi(IA, { trips, drivers, env, cfg, ctx = {}, approvati = {}, quando, strategie, viaggi = [] }) {
  const E = { ...env, ...agganci(IA, { quando, servizio: cfg.serviceDiretto }) }, opt = { locks: approvati, ...(strategie ? { only: strategie } : {}) }, N = runStrategies(trips, drivers, E, cfg, ctx, opt), A = runStrategies(trips, drivers, env, cfg, ctx, opt), kpi = r => ({ strategia: r.best.id, ...r.best.m }), ids = t => t.merged ?? [t.id], chi = p => new Map(p.byDriver.flatMap(b => b.trips.flatMap(t => ids(t).map(i => [i, b]))));
  const di = chi(N.best.plan), nota = (t, d, extra) => { const n = normalizeTrip(t), w = E.dwell(n), r = t.tipo === 'diretto' && w ? IA.prevedi('permanenza', { sede: t.destinazione, op: t.operazione || 'scarico' }, n.start, { soglia: w.min }) : null; return { autista: d.id, compenso: n.valore, attesaPrevista: t.tipo === 'diretto' ? w?.min ?? cfg.serviceDiretto : cfg.serviceSgancio, fonte: t.tipo === 'diretto' ? w?.source ?? 'predefinito' : 'predefinito', misure: w?.n ?? 0, qualita: w?.qualita ?? 'insufficiente', rischioOltreStima: r?.rischio ?? null, ...extra }; };
  return { propostaSenzaEffetto: true, piano: N.best.plan, attuale: A.best.plan, confronto: { attuale: kpi(A), appreso: kpi(N) }, viaggi: viaggi.map(id => {
    const t = trips.find(x => x.id === id), b = di.get(id); if (!t) throw new Error('Viaggio inesistente: ' + id); const n = normalizeTrip(t), fisso = id in approvati;
    return { id, approvato: fisso, scelta: b ? nota(t, b.driver, { fine: b.ev.per.find(x => x.id === (b.trips.find(y => ids(y).includes(id)).id))?.end ?? null }) : null,
      alternative: b && !fisso ? alternatives(N.best.plan, id, E, 3).map(x => nota(t, drivers.find(d => d.id === x.driver), { vuotoAggiunto: x.vuoto, variazionePunteggio: +x.delta.toFixed(3) })) : [],
      fasce: t.tipo === 'diretto' && !fisso && n.start != null ? fasceMigliori(IA, t.destinazione, t.operazione || 'scarico', Math.floor(n.start / 1440), n.start % 1440) : [], nonAssegnato: b ? null : N.best.plan.unassigned.find(u => ids(u).includes(id))?.reason ?? 'non assegnato' };
  }) };
}
