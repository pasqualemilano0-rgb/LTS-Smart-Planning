import { dirOf, faseOf, findCombos, reuseEval, KINDS } from './flow.js';
import { isOpen } from './terminals.js';
const STRUCT = ['porto', 'terminal', 'terminal_esterno', 'deposito'];
const has = v => (Array.isArray(v) ? v.length > 0 : v != null && String(v).trim() !== '' && !(typeof v === 'object' && !Object.keys(v).length));
/** Stato di ogni informazione di una struttura: confermato (dichiarato), stimato (solo da osservazioni reali), mancante. Nessun dato presunto. */
export function facilityInfo(l, learned = {}) {
  const c = k => (has(l[k]) ? 'confermato' : 'mancante');
  return {
    compagnie: c('compagnie'), formati: c('formati'), operazioni: c('operazioni'), orari: c('orari'),
    restrizioni: has(l.restrizioni) || l.senzaRestrizioni ? 'confermato' : 'mancante',
    tempi: has(l.ingresso) || has(l.uscita) ? 'confermato' : learned[l.id] ? 'stimato' : 'mancante',
  };
}
export const INDISPENSABILI = ['compagnie', 'formati', 'operazioni', 'orari', 'restrizioni'];
/** Strutture usate dai viaggi con informazioni indispensabili mancanti → blocco dell'approvazione operativa. */
export function facilityGaps(trips, locations, learned = {}) {
  const L = Object.fromEntries(locations.map(l => [l.id, l])), used = new Set(trips.filter(t => t.esec !== 'completato').flatMap(t => [t.ritiro, t.riconsegna].filter(Boolean))), out = [];
  for (const id of used) { const l = L[id]; if (!l || !STRUCT.includes(l.tipo)) continue; const f = facilityInfo(l, learned), m = INDISPENSABILI.filter(k => f[k] === 'mancante'); if (m.length) out.push({ id, nome: l.nome, tipo: KINDS[l.tipo], mancanti: m }); }
  return out;
}
/** Lacune per viaggio: disponibilità container, booking/accettazione, riconsegna vuoto. */
export function tripGaps(trips, { byNum = {}, navi = {}, locations = [] } = {}) {
  const L = Object.fromEntries(locations.map(l => [l.id, l])), out = [];
  for (const t of trips) {
    if (t.esec === 'completato') continue; const d = dirOf(t), c = byNum[t.container], g = m => out.push({ id: t.id, motivo: m });
    if (d === 'export' && !t.recupero) { if (!t.booking) g('EXPORT senza booking'); else if (!(navi[t.booking]?.cutoff || t.accettazione?.cutoff)) g('booking senza accettazione e cut-off confermati'); }
    if (d === 'import' && !t.recupero) { if (!c) g('IMPORT senza container collegato: disponibilità non verificata'); else if (!c.dispConfermata) g('disponibilità del container non confermata'); }
    if (d === 'import' && faseOf(t) !== 'sgancio' && t.riconsegna && L[t.riconsegna] && L[t.riconsegna].tipo !== 'cliente') { const dep = c && (c.depositiAutorizzati?.length ? c.depositiAutorizzati : c.riconsegnaA ? [c.riconsegnaA] : null), l = L[t.riconsegna]; if (!dep && !(l.compagnie || []).some(x => String(x).toUpperCase() === String(t.compagnia || '').toUpperCase())) g('riconsegna vuoto: deposito non verificato come autorizzato per la compagnia'); }
  }
  return out;
}
const mins = t => Date.parse(t.data + 'T' + (t.ora || '00:00') + ':00Z') / 60000;
/** Ricerca automatica delle combinazioni con fattibilità (disponibilità, accettazione, orari struttura, compagnia) e punteggio (km a vuoto evitati, equità). */
export function rankCombos(trips, { travel = () => null, portOf = () => null, byNum = {}, navi = {}, loc = {}, carrierAllows, earned = {}, max = 80 } = {}) {
  const T = Object.fromEntries(trips.map(t => [t.id, t])), res = [];
  for (const c of findCombos(trips, { portOf, byNum, carrierAllows, max: 4000 })) {
    const a = T[c.a], b = T[c.b], why = [];
    if (a.compagnia && b.compagnia && a.compagnia.toUpperCase() !== b.compagnia.toUpperCase() && c.riuso) why.push('compagnie diverse');
    const ca = byNum[a.container], cb = byNum[b.container];
    for (const [t, k] of [[b, cb], [a, ca]]) if (k && !k.dispConfermata && !['pronto', 'disponibile_ritiro'].includes(k.stato)) why.push('container ' + t.id + ' non confermato');
    if (b.operazione === 'carico' && b.booking && !(navi[b.booking]?.cutoff || b.accettazione?.cutoff)) why.push('accettazione ' + b.id + ' non confermata');
    const st = loc[b.ritiro]; if (st?.orari && isOpen(st, mins(b)).ok === false) why.push(st.nome + ' chiuso all’orario del secondo viaggio');
    const back = a.riconsegna ? travel(a.destinazione, a.riconsegna) : null, saved = c.riuso?.ok ? (back ?? 0) + (travel(b.ritiro, b.destinazione) ?? 0) - (travel(a.destinazione, b.destinazione) ?? 0) : 0;
    const poor = Math.min(earned[a.id] ?? 0, earned[b.id] ?? 0);
    res.push({ ...c, fattibile: !why.length, motivi: why, kmVuotoEvitatiMin: Math.max(0, Math.round(saved)), punteggio: (why.length ? -100 : 0) + Math.max(0, saved) + (c.tags.includes('Sgancio + aggancio') ? 15 : 0) + (c.tags.includes('Concatenabile (meno km a vuoto)') ? 10 : 0) + (c.tags.includes('Napoli ↔ Salerno') ? 5 : 0) - poor / 100 });
  }
  return res.sort((x, y) => y.punteggio - x.punteggio).slice(0, max);
}
