/** Controllo UNICO dell'identità di un container tra Planning e Posizionamenti: lo usano registrazioni, moduli di Planning, coda delle eccezioni e foglio del piazzale. Regole pure, nessuna copia dei dati. */
import { validateIso6346 } from '../containers.js';

const ms = t => (t ? Date.parse(t) : 0);
/** Impegno nei posizionamenti (escluso il viaggio `tranne`), null se il container è libero. */
export function impegno(S, numero, tranne = null) {
  const c = Object.hasOwn(S.contenitori, numero) ? S.contenitori[numero] : null, v = S.viaggi.find(q => q.id !== tranne && q.stato !== 'annullato' && ((q.stato === 'pianificato' && q.portare === numero) || (['comunicato', 'da_verificare'].includes(q.aggancio?.stato) && q.aggancio.numero === numero)));
  if (c?.pos.tipo === 'viaggio') return { id: c.pos.id, testo: 'in viaggio con il posizionamento ' + c.pos.id }; if (v) return { id: v.id, testo: 'impegnato nel posizionamento ' + v.id };
  return c?.pos.tipo === 'sede' ? { id: c.consegna, testo: 'presso un cliente, consegnato con ' + c.consegna } : null;
}
/** Impegno in Planning: viaggi non completati (anche sospesi) e permanenza al piazzale; null se Planning non lo conosce. */
export function impegnoPlanning(P, numero) {
  const viaggi = [...P.trips, ...(P.sospesi ?? [])].filter(t => t.container === numero && t.esec !== 'completato').map(t => t.id), m = P.contenitori.find(c => c.numero === numero)?.mag, qui = !!m && ['scarico', 'vuoto', 'pieno'].includes(m.fase);
  return viaggi.length || m ? { viaggi, qui, dal: (qui ? m.ingresso : m?.uscita) ?? 0, scarico: qui && m.fase === 'scarico', pronto: qui && !!m.pronto } : null;
}
export const numeriIn = (...x) => [...new Set(x.filter(Boolean).map(n => validateIso6346(n)).filter(v => v.ok).map(v => v.numero))];
/** Il container è al piazzale secondo la registrazione PIÙ RECENTE delle due fonti. */
export function alPiazzale(c, pl) { const noto = pl && pl.qui !== undefined; if (!c) return !!pl && pl.qui !== false; if (noto && pl.dal > ms(c.pos.dal)) return pl.qui; return c.pos.tipo === 'piazzale'; }

/** Container impegnati da entrambe le parti, in qualunque giorno. */
export const doppi = (P, S) => [...new Set([...P.trips, ...(P.sospesi ?? [])].filter(t => t.container && t.esec !== 'completato').map(t => t.container))].flatMap(numero => { const i = impegno(S, numero); return i ? [{ numero, planning: impegnoPlanning(P, numero).viaggi, posizionamento: i.id }] : []; });
/** Ultimo passaggio prima della stampa: nessun container in conflitto resta CARICA o AGGANCIA, da nessuna delle due parti. */
export function controlla(P, S) {
  const D = S ? doppi(P, S) : [], partenze = new Map(); let usaS = D.length > 0; const segna = (n, id) => n && partenze.set(n, new Set(partenze.get(n)).add(id));
  for (const t of P.trips) if (t.data === P.domani && t.esec !== 'completato' && P.piazzale && t.ritiro === P.piazzale) segna(t.container, t.id);
  const verifica = (r, pos) => {
    if (r.azione === 'RIENTRO' || !r.numero) return null; const n = r.numero, c = S?.contenitori[n], pl = impegnoPlanning(P, n), i = S && impegno(S, n, pos ? r.id : null), altro = i?.id ?? (pos ? pl?.viaggi[0] : [...(partenze.get(n) ?? [])].find(id => !r.id.split('+').includes(id)));
    if (altro) { usaS ||= !!i; return 'anche in ' + altro; } if (c?.fermo) { usaS = true; return 'non disponibile'; } if (!pos && c && !alPiazzale(c, pl)) { usaS = true; return 'posizione cambiata'; } return null;
  };
  const autisti = P.autisti.map(a => ({ ...a, righe: a.righe.map(r => { const m = verifica(r, a.id.startsWith('pos:')); return m ? { ...r, azione: 'ATTENDI', nota: 'VERIFICA: ' + m } : r; }) })), R = autisti.flatMap(a => a.righe), n = k => R.filter(r => r.azione === k).length;
  return { ...P, revisione: usaS && !/-P/.test(P.revisione) ? P.revisione + '-P' + S.rev : P.revisione, autisti, doppi: D, totali: { ...P.totali, aggancia: n('AGGANCIA'), carica: n('CARICA'), attendi: n('ATTENDI') } };
}
