/** V7.2 Fase 1: proposta offline, senza modifica del piano o dei compensi. */
import { normalizeTrip, validateTrip, evaluate, compat, dayToDate } from './engine.js';
import { alla, haSemirimorchio, sganciaAggancia } from './autisti.js';
import { controllaSequenza72, storicoDaViaggi72 } from './disponibilita72.mjs';

const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const ordine = (a, b) => a.start - b.start || cmp(a.id, b.id);
const norm = s => String(s ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toUpperCase();
const escluso = t => t.esec === 'annullato' || t.annullato === true || t.eliminato === true;
const eseguito = t => Boolean(t.esec && !['da_ritirare', 'pronto', 'attesa_disp', 'da_verificare', 'programmato'].includes(t.esec));
const combinato = t => !!t.dh || !!t.merged;
const sgancio = t => !escluso(t) && !combinato(t) && t.tipo === 'sgancio' && !t.recupero;
const aggancio = t => !escluso(t) && !combinato(t) && !!t.recupero && t.tipo === 'diretto';
const lookup = (m, id) => m instanceof Map ? m.get(id) : Object.hasOwn(m ?? {}, id) ? m[id] : undefined;
const idsUnici = (list, nome) => {
  const m = new Map();
  for (const x of list) {
    if (typeof x.id !== 'string' || !x.id.trim() || m.has(x.id)) throw new Error(nome + ': ID mancante o duplicato');
    m.set(x.id, x);
  }
  return m;
};
const valido = (t, env) => t.start != null && dayToDate(Math.floor(t.start / 1440)) === t.data && !validateTrip(t, env).length;
const ammesso = (d, t, sost) => {
  const eff = alla(d, t.data, sost);
  return (!sganciaAggancia(t) || !haSemirimorchio(eff)) && Array.isArray(eff.formati) && compat(eff, t) && !eff.indisponibile?.includes(t.data);
};
function valuta(d, ts, opts) {
  const { env, cfg, sost } = opts;
  if (!ts.every(t => !escluso(t) && valido(t, env) && ammesso(d, t, sost))) return null;
  const ev = evaluate(d, [...ts].sort(ordine), env, cfg);
  if (!ev.ok) return null;
  const pregresso = storicoDaViaggi72(d, opts.viaggiEseguiti ?? [], opts);
  const controllo = controllaSequenza72(d, ev, { ...opts, storico: [...(opts.storico ?? []), ...pregresso.intervalli] });
  return controllo.fattibile ? ev : null;
}
export function attesaRotazione72(ev, a, b) {
  const i = ev.per.findIndex(p => p.id === a.id), s = ev.per[i], h = ev.per[i + 1];
  // evaluate ammette una tolleranza: qui il secondo appuntamento non può
  // precedere la fine del primo, né slittare per creare una rotazione fittizia.
  return i >= 0 && h?.id === b.id && s.end <= b.start && h.begin >= s.end && h.begin <= b.start &&
    Math.floor(s.end / 1440) === Math.floor(b.start / 1440) && Math.floor(h.end / 1440) === Math.floor(b.start / 1440) ? Math.ceil(h.begin - s.end) : null;
}

/** Condizioni strutturali comuni alla ricerca e alla rilevazione di coppie già presenti. */
const struttura = (a,b) => sgancio(a) && aggancio(b) && !eseguito(a) && !eseguito(b) && norm(a.cliente) && norm(a.cliente) === norm(b.cliente) && a.data === b.data && a.destinazione === b.ritiro && (!a.via.length || a.via.at(-1).sito === a.destinazione) && a.start < b.start;
export function riconosciRotazioni72(piano, opts = {}) {
  const out=[], usati=new Set(opts.escludiRotazioni??[]);
  for(const g of [...piano.byDriver].sort((a,b)=>cmp(a.driver.id,b.driver.id))){
    const ts=g.trips.map(normalizeTrip).sort(ordine);
    for(let i=1;i<ts.length;i++){
      opts.checkTempo?.(); const a=ts[i-1],b=ts[i],numero=lookup(opts.statoNumero,b.id);
      if(usati.has(a.id)||usati.has(b.id)||!struttura(a,b)||(numero!=null&&!['comunicato','da_comunicare'].includes(numero))||!g.ev?.ok)continue;
      if(!ammesso(g.driver,a,opts.sost)||!ammesso(g.driver,b,opts.sost))continue;
      const attesa=attesaRotazione72(g.ev,a,b);if(attesa==null)continue;
      usati.add(a.id);usati.add(b.id);out.push({sgancio:a.id,aggancio:b.id,autista:g.driver.id,stato:numero==='comunicato'?'da_programmare':'in_attesa_cliente',attesa});
    }
  }return out;
}

/** Le informazioni sui numeri provengono dal chiamante: comunicato / da_comunicare / bloccato.
 * Nessun accesso al pool container. Una rotazione è sempre una proposta (mai un'esecuzione).
 * Le righe iniziate/concluse richiedono dati effettivi storici (Fase 2), non la sola stima. */
export function candidatiRotazioni(trips, drivers, opts) {
  const { env, sost, confermati = {}, statoNumero = {} } = opts;
  idsUnici(trips, 'viaggi'); idsUnici(drivers, 'autisti');
  const esclusi=new Set(opts.escludiRotazioni??[]);
  const T = trips.filter(t => !esclusi.has(t.id) && !escluso(t) && !eseguito(t)).map(normalizeTrip).filter(t => valido(t, env)).sort(ordine);
  const D = [...drivers].sort((a, b) => cmp(a.id, b.id));
  const candidati = [];
  for (const a of T.filter(sgancio)) for (const b of T.filter(aggancio)) {
    opts.checkTempo?.(); if (!struttura(a,b)) continue;
    const numero = lookup(statoNumero, b.id);
    if (numero != null && !['comunicato', 'da_comunicare'].includes(numero)) continue;
    const A = lookup(confermati, a.id) ?? (a.approvato === true ? a.autista : undefined), B = lookup(confermati, b.id) ?? (b.approvato === true ? b.autista : undefined);
    if ((a.approvato === true && !A) || (b.approvato === true && !B) || (A && B && A !== B)) continue;
    const ammessi = [];
    for (const d of D) {
      opts.checkTempo?.();
      if ((A && A !== d.id) || (B && B !== d.id)) continue;
      const ev = valuta(d, [a, b], opts), attesa = ev ? attesaRotazione72(ev, a, b) : null;
      if (attesa != null) ammessi.push({ id: d.id, attesa });
    }
    if (ammessi.length) candidati.push({ sgancio: a.id, aggancio: b.id, stato: numero === 'comunicato' ? 'da_programmare' : 'in_attesa_cliente', ammessi, attesa: Math.min(...ammessi.map(d => d.attesa)) });
  }
  return candidati;
}

/** Matching bipartito esatto: cardinalità massima, poi minimo totale di attesa.
 * Cammini aumentanti a costo minimo con archi residui: una scelta locale non
 * può impedire il ripensamento di un abbinamento già inserito. */
export function abbinaRotazioni(candidati, {checkTempo} = {}) {
  const C = [...candidati].sort((a, b) => cmp(a.sgancio, b.sgancio) || cmp(a.aggancio, b.aggancio));
  const S = [...new Set(C.map(c => c.sgancio))], H = [...new Set(C.map(c => c.aggancio))].sort(cmp);
  if (S.some(id => H.includes(id))) throw new Error('Un viaggio non può essere sia sgancio sia aggancio');
  const n = S.length + H.length + 2, z = n - 1, g = Array.from({ length: n }, () => []);
  const add = (u, v, cost, dato = null) => {
    const e = { v, cost, cap: 1, rev: g[v].length, dato };
    g[u].push(e); g[v].push({ v: u, cost: -cost, cap: 0, rev: g[u].length - 1 });
  };
  const si = new Map(S.map((id, i) => [id, i + 1])), hi = new Map(H.map((id, i) => [id, i + S.length + 1]));
  for (const i of si.values()) add(0, i, 0);
  for (const i of hi.values()) add(i, z, 0);
  const seen = new Map();
  for (const c of C) {
    if (!Number.isSafeInteger(c.attesa) || c.attesa < 0 || !c.ammessi?.length) throw new Error('Candidato non valido');
    const used = seen.get(c.sgancio) ?? new Set();
    if (used.has(c.aggancio)) throw new Error('Coppia duplicata');
    used.add(c.aggancio); seen.set(c.sgancio, used);
    add(si.get(c.sgancio), hi.get(c.aggancio), c.attesa, c);
  }
  for (;;) {
    checkTempo?.();
    const dist = Array(n).fill(Infinity), pred = Array(n).fill(null); dist[0] = 0;
    for (let k = 1; k < n; k++) {
      checkTempo?.();
      let changed = false;
      for (let u = 0; u < n; u++) if (Number.isFinite(dist[u])) for (const e of g[u]) {
        if (e.cap && dist[u] + e.cost < dist[e.v]) { dist[e.v] = dist[u] + e.cost; pred[e.v] = [u, e]; changed = true; }
      }
      if (!changed) break;
    }
    if (!pred[z]) break;
    for (let v = z; v !== 0;) { const [u, e] = pred[v]; e.cap = 0; g[v][e.rev].cap = 1; v = u; }
  }
  return [...si.values()].flatMap(i => g[i].filter(e => e.dato && !e.cap).map(e => e.dato));
}

/** Applica solo spostamenti di coppie già assegnate, con convalida dell'intera
 * sequenza degli autisti interessati. Conserva tutte le richieste, non scrive
 * assegnazioni, orari, stato, container o tariffe nel piano originale.
 * `confermati`: blocchi reali, NON i preblocchi tecnici di vincoliSemirimorchio. */
export function proponiRotazioni(piano, opts) {
  const { confermati = {} } = opts;
  const groups = piano.byDriver, drivers = groups.map(b => b.driver), T = groups.flatMap(b => b.trips).map(normalizeTrip);
  const byId = idsUnici(T, 'viaggi assegnati'); idsUnici(drivers, 'autisti');
  const unassigned = piano.unassigned ?? []; idsUnici(unassigned, 'viaggi non assegnati');
  if (unassigned.some(u => byId.has(u.id))) throw new Error('Viaggio assegnato e non assegnato');
  const nonAssegnati = unassigned.map(t => t.id).sort(cmp), giaCombinati = T.filter(t => t.dh && !escluso(t)).map(t => t.id).sort(cmp);
  let owner = new Map(groups.flatMap(b => b.trips.map(t => [t.id, b.driver.id])));
  const frozen = new Set(T.filter(t => eseguito(t) || t.approvato === true || lookup(confermati, t.id) != null).map(t => t.id));
  const lists = m => drivers.map(d => ({ driver: d, trips: T.filter(t => m.get(t.id) === d.id).sort(ordine) }));
  const baseline = new Map();
  // Il piano storico/in corso non va risimulato su una stima dell'attività già svolta.
  const storici = new Set(T.filter(eseguito).map(t => owner.get(t.id)));
  const fallimento = motivo => ({ ok: false, motivo, assegnazioni: Object.fromEntries(owner), rotazioni: [], nonAssegnati, giaCombinati, massimoAbbinabile: 0, daVerificare: true });
  for (const b of lists(owner)) {
    if (storici.has(b.driver.id)) continue;
    const ev = valuta(b.driver, b.trips, opts);
    if (!ev || b.trips.some(t => { const lock = lookup(confermati, t.id) ?? (t.approvato === true ? t.autista : undefined); return (lock != null && lock !== b.driver.id) || (t.approvato === true && !lock); })) return fallimento('Piano base non convalidabile');
    const original = groups.find(g => g.driver.id === b.driver.id)?.ev;
    if (b.trips.some(t => frozen.has(t.id) && ['begin', 'end'].some(k => ev.per.find(p => p.id === t.id)?.[k] !== original?.per?.find(p => p.id === t.id)?.[k]))) return fallimento('Orario del blocco non verificabile');
    baseline.set(b.driver.id, ev);
  }
  const blocchi = new Map(T.filter(t => frozen.has(t.id)).map(t => [t.id, owner.get(t.id)]));
  const C = candidatiRotazioni(T.filter(t => !storici.has(owner.get(t.id))), drivers.filter(d => !storici.has(d.id)), { ...opts, confermati: blocchi });
  const matching = abbinaRotazioni(C), rotazioni = [], usati = new Set();
  function prova(c) {
    if (usati.has(c.sgancio) || usati.has(c.aggancio)) return false;
    const a = byId.get(c.sgancio), b = byId.get(c.aggancio), from = [owner.get(a.id), owner.get(b.id)];
    let best = null;
    for (const { id } of c.ammessi) {
      if ((frozen.has(a.id) && from[0] !== id) || (frozen.has(b.id) && from[1] !== id)) continue;
      const next = new Map(owner); next.set(a.id, id); next.set(b.id, id);
      const affected = new Set([...from, id]), res = new Map();
      let valid = true;
      for (const g of lists(next).filter(g => affected.has(g.driver.id))) {
        const ev = valuta(g.driver, g.trips, opts); if (!ev || storici.has(g.driver.id)) { valid = false; break; }
        // Proteggi anche gli orari (non solo gli autisti) di tutti i blocchi.
        if (g.trips.some(t => frozen.has(t.id) && ['begin', 'end'].some(k => ev.per.find(p => p.id === t.id)?.[k] !== baseline.get(g.driver.id)?.per.find(p => p.id === t.id)?.[k]))) { valid = false; break; }
        res.set(g.driver.id, ev);
      }
      if (!valid) continue;
      const wait = attesaRotazione72(res.get(id), a, b); if (wait == null) continue;
      // Una nuova mossa non può rendere non consecutiva una coppia già accettata.
      if (rotazioni.some(r => affected.has(r.autista) && attesaRotazione72(res.get(r.autista), byId.get(r.sgancio), byId.get(r.aggancio)) == null)) continue;
      const empty = [...affected].reduce((v, d) => v + res.get(d).empty - baseline.get(d).empty, 0);
      if (!best || empty < best.empty || (empty === best.empty && (wait < best.wait || (wait === best.wait && cmp(id, best.id) < 0)))) best = { next, res, empty, wait, id };
    }
    if (!best) return false;
    owner = best.next; for (const [d, ev] of best.res) baseline.set(d, ev);
    usati.add(a.id); usati.add(b.id); rotazioni.push({ sgancio: a.id, aggancio: b.id, autista: best.id, stato: c.stato, attesa: best.wait }); return true;
  }
  const falliti = new Set();
  for (const c of matching) if (!prova(c)) falliti.add(c);
  // Un secondo passaggio sui soli estremi non usati: alternativa limitata,
  // non è una promessa di ottimo globale sulle giornate intere.
  const residui = C.filter(c => !falliti.has(c) && !usati.has(c.sgancio) && !usati.has(c.aggancio));
  for (const c of abbinaRotazioni(residui)) prova(c);
  // Le attese possono cambiare dopo una mossa compatibile; restituisci il dato finale.
  for (const r of rotazioni) r.attesa = attesaRotazione72(baseline.get(r.autista), byId.get(r.sgancio), byId.get(r.aggancio));
  return { ok: true, assegnazioni: Object.fromEntries(owner), rotazioni, nonAssegnati, giaCombinati, massimoAbbinabile: matching.length, daVerificare: true };
}
