/** V6.8 BOOKING — registro univoco compagnia + terminal + numero (+ validità). I contatori si DERIVANO da viaggi e ritiri registrati (mai sommati a mano): nessun doppio conteggio, nessun negativo. Vuoto autorizzato ≠ pieno accettato. */
import { attivi, nuovaObs, no } from './magazzino64.mjs';
import { associateContainer } from './pending.js';
import { dirOf } from './flow.js';
import { tsOf } from './containers.js';

const nz = s => String(s ?? '').trim().toUpperCase().replace(/\s+/g, ' '), minDi = v => (v ? tsOf(String(v).slice(0, 10), String(v).slice(11, 16)) : null), locale = now => Math.floor(now / 6e4) - new Date(now).getTimezoneOffset();
export const chiaveBk = b => [nz(b.compagnia), b.terminal || '', nz(b.numero), b.validoFino || ''].join('|');
export const FONTI = ['Conferma manuale', 'Porti LTS', 'Comunicazione della compagnia', 'Comunicazione del terminal'];
/** Ultima revisione di ogni booking. */
export function registro(obs) { const m = new Map(); for (const o of obs) if (o.tipo === 'booking' && !o.annullata && !((m.get(o.cid)?.rev ?? 0) > (o.dati?.rev ?? 0))) m.set(o.cid, o.dati); return [...m.values()]; }
const porto = t => t.deposito68?.porto ?? t.riconsegna ?? '', vivi = S => [...S.trips, ...(S.sospesi ?? [])];
/** Booking del viaggio: quello riservato, altrimenti l'unico compatibile. Più di uno = ambiguo, nessuna scelta automatica. */
export function trovaBk(R, t) { if (t.bk68) return R.find(b => b.id === t.bk68) ?? null; if (!t.booking) return null; const L = R.filter(b => nz(b.numero) === nz(t.booking) && nz(b.compagnia) === nz(t.compagnia) && (!b.terminal || !porto(t) || b.terminal === porto(t))); return L.length === 1 ? L[0] : null; }
export function contatori(b, S) {
  const T = vivi(S).filter(t => t.bk68 === b.id), riuso = t => t.mag64?.tipo === 'riutilizzo', rit = new Set([...(b.ritiri ?? []).map(r => r.uid), ...T.filter(t => !riuso(t) && (t.container || t.esec)).map(t => t.uid)]), ri = T.filter(riuso), cons = ri.filter(t => b.riusi?.[t.uid] === true).length;
  const riservati = T.filter(t => !riuso(t) && !rit.has(t.uid)).length, usati = riservati + rit.size + cons, q = Number.isInteger(b.qta) ? b.qta : null;
  return { autorizzati: q, riservati, ritirati: rit.size, riutilizzi: ri.length, riutilizziConsumati: cons, riutilizziDaConfermare: ri.filter(t => b.riusi?.[t.uid] == null).length, residui: q == null ? null : Math.max(0, q - usati), eccesso: q == null ? 0 : Math.max(0, usati - q), usati };
}
const impronta = t => [t.booking, t.compagnia, porto(t), t.container ?? ''].join('|');
/** Accettazione del singolo pieno: solo da conferma con fonte. Nave aperta o booking valido non bastano. */
export function pieno(t, b, nave, now) {
  const a = t.acc68, z = minDi(b?.cutoff || nave?.cutoff), ap = minDi(b?.apertura || nave?.apertura), m = locale(now), v = why => ({ stato: 'da_verificare', testo: 'Da verificare', why });
  if (a && a.k !== impronta(t)) return v('booking, terminal o container cambiati dopo la conferma'); if (a?.stato === 'non_accettato') return { stato: 'non_accettato', testo: 'Non accettato', why: a.fonte, fonte: a.fonte, ts: a.ts };
  if (z != null && m > z) return v('cut-off superato'); if (a?.stato === 'accettato') return { stato: 'accettato', testo: 'Accettato', why: a.fonte, fonte: a.fonte, ts: a.ts };
  return v(ap != null && ap <= m ? 'nave aperta: il singolo pieno va confermato' : 'accettazione non confermata');
}
/** Export caricato: accettato → porto o piazzale; altrimenti resta in attesa (al più al piazzale). */
export const instrada = (t, b, nave, now) => { const p = pieno(t, b, nave, now); return { pieno: p, scelte: p.stato === 'accettato' ? ['porto', 'piazzale'] : ['attesa', 'piazzale'] }; };

/** Riserva e accettazione del pieno non cambiano il piano: escluse dall'impronta di approvazione. */
export const perPiano = T => T.map(t => { if (!t.bk68 && !t.acc68) return t; const { bk68, acc68, _h, mod, ...x } = t; return x; });
/** Il registro completa o precisa il catalogo navi quando il numero è univoco. */
export const naviConRegistro = (navi, R) => { const n = { ...navi }; for (const b of R) if ((b.apertura || b.cutoff) && R.filter(x => x.numero === b.numero).length === 1) n[b.numero] = { ...n[b.numero], booking: b.numero, apertura: b.apertura || n[b.numero]?.apertura, cutoff: b.cutoff || n[b.numero]?.cutoff }; return n; };
/** Finestra di accettazione vista dal motore: registro, poi catalogo navi. Il pieno depositato al piazzale non è vincolato dalla nave. */
export const conAccettazione = (t, b, n) => { if (t.deposito68) return t; const ap = !(t.mag64 && t.tipo === 'sgancio') && (b?.apertura || n?.apertura), cu = b?.cutoff || n?.cutoff; return ap || cu ? { ...t, accettazione: { ...(ap ? { apertura: ap } : {}), ...(cu ? { cutoff: cu } : {}) } } : t; };

const ev = (b, x, testo, patch = {}) => ({ ...b, ...patch, rev: (b.rev ?? 0) + 1, storico: [...(b.storico ?? []), { ts: x.now, ev: testo }].slice(-200) }), viaggio = (S, a) => S.trips.find(t => t.uid === a.uid) ?? no('Viaggio non trovato.'), mod = (t, patch, togli = []) => ({ modifica: [{ uid: t.uid, patch, togli }] });
const posto = (b, S, t) => { const c = contatori(b, S); if (c.residui != null && c.residui < 1) no(`Booking ${b.numero}: nessuna unità residua (${c.autorizzati} autorizzate). Aggiorna la quantità solo se la compagnia l’ha estesa.`); return c; };
const adatto = (b, t) => { if (dirOf(t) !== 'export') no('Il booking riguarda solo viaggi export.'); if (t.esec === 'completato') no('Viaggio già completato.'); if (nz(t.compagnia) !== nz(b.compagnia)) no('Compagnia del viaggio diversa dal booking.'); if (b.terminal && porto(t) && b.terminal !== porto(t)) no('Terminal del viaggio diverso dal booking.'); if (b.formato && t.formato !== b.formato) no('Formato del viaggio diverso dal booking.'); };
const scaduto = (b, a, x) => { if (b.validoFino && locale(x.now) >= minDi(b.validoFino + 'T00:00') + 1440 && !a.conferma) no(`Il booking ${b.numero} è scaduto il ${b.validoFino}.`, { conferma: true }); };
export const OPS_BK = {
  salva(b, S, a, x) {
    const n = { numero: nz(a.numero), compagnia: String(a.compagnia ?? '').trim(), terminal: a.terminal || '', validoFino: a.validoFino || '' }; if (!n.numero || !n.compagnia || !n.terminal) no('Indica numero, compagnia e terminal del booking.');
    if (b && chiaveBk(n) !== b.id) no('Numero, compagnia, terminal e validità identificano il booking: registrane uno nuovo.');
    const q = a.qta === '' || a.qta == null ? null : +a.qta; if (q != null && !(Number.isInteger(q) && q >= 0 && q <= 9999)) no('Quantità autorizzata non valida: numero intero.'); for (const k of ['apertura', 'cutoff']) if (a[k] && minDi(a[k]) == null) no('Data non valida.'); if (a.apertura && a.cutoff && minDi(a.cutoff) < minDi(a.apertura)) no('Il cut-off precede l’apertura.');
    if (b && q != null && q < contatori(b, S).usati) no(`Già usate ${contatori(b, S).usati} unità: la quantità non può essere inferiore.`);
    const d = { qta: q, formato: a.formato || '', vettore: String(a.vettore ?? '').trim(), apertura: a.apertura || '', cutoff: a.cutoff || '', vuotoRif: String(a.vuotoRif ?? '').trim(), fonte: a.fonte || FONTI[0] }; if (b && Object.keys(d).every(k => (b[k] ?? '') === (d[k] ?? ''))) return null;
    return { b: ev({ ...(b ?? { ritiri: [], riusi: {} }), ...n, id: chiaveBk(n) }, x, b ? 'dati aggiornati' : 'booking registrato', { ...d, aggiornato: x.now }), msg: `Booking ${n.numero} salvato.` };
  },
  riserva(b, S, a, x) { const t = viaggio(S, a); if (t.bk68 === b.id) return null; adatto(b, t); if (t.bk68) no('Il viaggio è già riservato su un altro booking.'); scaduto(b, a, x); posto(b, S, t); return { b: ev(b, x, 'riservata unità per ' + t.id), viaggi: mod(t, { bk68: b.id, booking: b.numero }), msg: `${t.id}: unità riservata sul booking ${b.numero}.` }; },
  libera(b, S, a, x) { const t = viaggio(S, a); if (t.bk68 !== b.id) return null; if (t.esec) no('Viaggio già iniziato: la riserva non si libera.'); if ((b.ritiri ?? []).some(r => r.uid === t.uid)) no('Container già ritirato: annulla prima il ritiro.'); return { b: ev(b, x, 'liberata unità di ' + t.id), viaggi: mod(t, {}, ['bk68', 'acc68']), msg: `${t.id}: riserva liberata.` }; },
  /** Numero comunicato dall'autista, inserito UNA volta: viaggio, prenotazione e contatori nella stessa transazione. */
  ritiro(b, S, a, x) {
    const t = viaggio(S, a), num = nz(a.numero).replace(/[\s-]/g, ''), gia = (b.ritiri ?? []).find(r => r.uid === t.uid); if (t.container === num && gia?.numero === num) return null; adatto(b, t); if (t.mag64) no('Il viaggio usa già un container del magazzino.'); if (t.container && t.container !== num) no(`Il viaggio ha già il container ${t.container}: annulla prima quel ritiro.`); if (gia && gia.numero !== num) no(`Ritiro già registrato con ${gia.numero}: annullalo prima di correggere.`);
    const alt = (b.ritiri ?? []).find(r => r.numero === num && r.uid !== t.uid); if (alt) no(`${num} è già stato ritirato con ${alt.id} su questo booking.`); const occ = attivi(S, num).find(y => y.uid !== t.uid); if (occ) no(`Il container ${num} è già nel viaggio ${occ.id}.`);
    const copia = S.trips.map(y => (y === t ? { ...y } : y)), r = associateContainer(copia, t.id, num, { byNum: x.byNum ?? {} }); if (r.error) no(r.error); scaduto(b, a, x); if (t.bk68 !== b.id) posto(b, S, t);
    return { b: ev(b, x, `ritirato ${num} con ${t.id}`, { ritiri: [...(b.ritiri ?? []), { uid: t.uid, id: t.id, numero: num, ts: x.now }] }), viaggi: mod(t, { container: num, bk68: b.id, booking: b.numero }, ['acc68']), msg: `${t.id}: container ${num} associato, contatori del booking aggiornati.` };
  },
  annullaRitiro(b, S, a, x) {
    const r = (b.ritiri ?? []).find(y => y.uid === a.uid); if (!r) return null; const t = S.trips.find(y => y.uid === a.uid); if (!t && vivi(S).some(y => y.uid === a.uid)) no('Il viaggio contiene dati LTS sospesi: collega LTS prima.'); if (t?.esec) no('Viaggio già iniziato: correggi prima il suo stato.'); if (!a.conferma) no(`Annullare il ritiro di ${r.numero} (${r.id})?`, { conferma: true });
    return { b: ev(b, x, `ritiro di ${r.numero} annullato`, { ritiri: b.ritiri.filter(y => y !== r) }), viaggi: t && t.container === r.numero ? mod(t, {}, ['container', 'acc68']) : undefined, msg: `Ritiro di ${r.numero} annullato: il viaggio torna DA RITIRARE.` };
  },
  riuso(b, S, a, x) { const t = viaggio(S, a); if (t.bk68 !== b.id || t.mag64?.tipo !== 'riutilizzo') no('Nessun riutilizzo collegato a questo booking.'); if (b.riusi?.[t.uid] === !!a.si) return null; if (a.si) posto(b, S, t); return { b: ev(b, x, `riutilizzo ${t.id}: ${a.si ? 'consuma' : 'non consuma'} il booking`, { riusi: { ...b.riusi, [t.uid]: !!a.si } }), msg: `${t.id}: riutilizzo ${a.si ? 'conteggiato' : 'non conteggiato'} sul booking.` }; },
  /** Scelta logistica: il pieno passa dal piazzale (trattore libero); la consegna al porto sarà un viaggio distinto. */
  deposito(b, S, a, x) { const t = viaggio(S, a); if (t.deposito68) return null; adatto(b, t); if (t.tipo !== 'diretto' || t.recupero) no('Solo un export diretto può essere depositato al piazzale.'); if (!x.magazzino || !x.env?.loc[x.magazzino]) no('Riferimento del magazzino non configurato.'); if (!t.riconsegna || t.riconsegna === x.magazzino) no('Terminal di consegna mancante.'); return { b: ev(b, x, t.id + ': deposito al piazzale'), viaggi: mod(t, { riconsegna: x.magazzino, deposito68: { porto: t.riconsegna } }), msg: `${t.id}: pieno al piazzale; la consegna al porto sarà un viaggio distinto.` }; },
  diretta(b, S, a, x) { const t = viaggio(S, a); if (!t.deposito68) return null; if (t.esec === 'completato') no('Viaggio già completato.'); const p = pieno(t, b, x.navi?.[t.booking], x.now); if (p.stato !== 'accettato') no('Pieno non accettato: resta in attesa o al piazzale (' + p.why + ').'); return { b: ev(b, x, t.id + ': consegna diretta al porto'), viaggi: mod(t, { riconsegna: t.deposito68.porto }, ['deposito68']), msg: `${t.id}: consegna diretta al porto.` }; },
  accetta(b, S, a, x) { const t = viaggio(S, a); if (!['accettato', 'non_accettato', 'da_verificare'].includes(a.stato)) no('Stato di accettazione non valido.'); if (a.stato !== 'da_verificare' && !FONTI.includes(a.fonte)) no('Indica la fonte della conferma.'); if (a.stato === 'accettato' && !t.container) no('Prima associa il numero container: si accetta il singolo pieno.'); return { b: ev(b, x, `pieno ${t.id}: ${a.stato.replace('_', ' ')}`), viaggi: a.stato === 'da_verificare' ? mod(t, {}, ['acc68']) : mod(t, { acc68: { stato: a.stato, fonte: a.fonte, ts: x.now, k: impronta(t) } }), msg: `${t.id}: ${a.stato.replace('_', ' ')}.` }; }
};
const conflitto = 'Il booking è stato aggiornato nel frattempo: controlla e ripeti.';
export async function eseguiBk({ S, ses, mem, ctx, applica }, op, id, args = {}) {
  await ses.aggiorna(); await mem.sync(); const x = ctx(), trova = obs => registro(obs).find(b => b.id === id) ?? null, base = JSON.stringify(trova(mem.obs)); let es = null;
  const calcola = () => { const b = trova(mem.obs); if (!b && op !== 'salva') no('Booking non registrato.'); if (args.rev !== undefined && args.rev !== (b?.rev ?? 0)) no(conflitto); return OPS_BK[op](b, S, args, x); };
  if (!calcola()) return { invariato: true };
  try { await ses.unita({ prima: () => { es = calcola(); if (!es) no(conflitto); return applica(S, es.viaggi); }, f: o => { const obs = o ?? []; if (JSON.stringify(trova(obs)) !== base) no(conflitto); return [...obs, nuovaObs(obs, es.b, x.now, 'booking', es.b.id)]; } }); } finally { await mem.sync(); }
  return es;
}
