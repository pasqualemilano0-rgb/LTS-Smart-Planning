/** V6.8 BOOKING — registro univoco compagnia + terminal + numero (+ validità). Un viaggio appartiene a UN solo booking: si cambia soltanto con `sposta`. I contatori si DERIVANO da viaggi e ritiri registrati (mai sommati a mano): nessun doppio conteggio, nessun negativo. Vuoto autorizzato ≠ pieno accettato. */
import { attivi, nuovaObs, no, FONTI_ACC } from './magazzino64.mjs';
import { associateContainer } from './pending.js';
import { dirOf } from './flow.js';
import { tsOf } from './containers.js';

const nz = s => String(s ?? '').trim().toUpperCase().replace(/\s+/g, ' '), minDi = v => (v ? tsOf(String(v).slice(0, 10), String(v).slice(11, 16)) : null), locale = now => Math.floor(now / 6e4) - new Date(now).getTimezoneOffset();
export const chiaveBk = b => [nz(b.compagnia), b.terminal || '', nz(b.numero), b.validoFino || ''].join('|');
export const FONTI = FONTI_ACC;
/** Ultima revisione di ogni booking. */
export function registro(obs) { const m = new Map(); for (const o of obs) if (o.tipo === 'booking' && !o.annullata && !((m.get(o.cid)?.rev ?? 0) > (o.dati?.rev ?? 0))) m.set(o.cid, o.dati); return [...m.values()]; }
const porto = t => t.deposito68?.porto ?? t.riconsegna ?? '', vivi = S => [...S.trips, ...(S.sospesi ?? [])];
/** Booking del viaggio: quello riservato, altrimenti l'unico compatibile. Più di uno = ambiguo, nessuna scelta automatica. */
export function trovaBk(R, t) { if (t.bk68) return R.find(b => b.id === t.bk68) ?? null; if (!t.booking) return null; const L = R.filter(b => nz(b.numero) === nz(t.booking) && nz(b.compagnia) === nz(t.compagnia) && (!b.terminal || !porto(t) || b.terminal === porto(t))); return L.length === 1 ? L[0] : null; }
export function contatori(b, S) {
  const V = vivi(S), T = V.filter(t => t.bk68 === b.id), altrove = new Set(V.filter(t => t.bk68 && t.bk68 !== b.id).map(t => t.uid)), riuso = t => t.mag64?.tipo === 'riutilizzo', rit = new Set([...(b.ritiri ?? []).map(r => r.uid).filter(u => !altrove.has(u)), ...T.filter(t => !riuso(t) && (t.container || t.esec)).map(t => t.uid)]), ri = T.filter(riuso), cons = ri.filter(t => b.riusi?.[t.uid] === true).length;
  const riservati = T.filter(t => !riuso(t) && !rit.has(t.uid)).length, usati = riservati + rit.size + cons, q = Number.isInteger(b.qta) ? b.qta : null;
  return { autorizzati: q, riservati, ritirati: rit.size, riutilizzi: ri.length, riutilizziConsumati: cons, riutilizziDaConfermare: ri.filter(t => b.riusi?.[t.uid] == null).length, residui: q == null ? null : Math.max(0, q - usati), eccesso: q == null ? 0 : Math.max(0, usati - q), usati };
}
const impronta = t => [t.booking, t.compagnia, porto(t), t.container ?? ''].join('|');
const quando = v => v.slice(8, 10) + '/' + v.slice(5, 7) + ' ' + v.slice(11, 16);
/** Finestra di consegna in questo momento, dai dati correnti: apertura e cut-off al minuto, estremi compresi. */
export function finestra(f, now) {
  const a = minDi(f?.apertura), z = minDi(f?.cutoff), m = locale(now); if (z != null && m > z) return { stato: 'chiusa', testo: 'cut-off superato (' + quando(f.cutoff) + ')' };
  if (a != null && m < a) return { stato: 'non_aperta', testo: 'consegna dal ' + quando(f.apertura) }; return a == null && z == null ? { stato: 'non_nota', testo: 'finestra di consegna non nota' } : { stato: 'aperta', testo: 'finestra di consegna aperta' };
}
const fuori = f => f.stato === 'non_aperta' || f.stato === 'chiusa';
/** Due fatti distinti: conferma del carico (`stato`, solo con fonte) e finestra attuale (`finestra`). Al porto si va solo se `consegnabile`: confermato e non fuori finestra. */
export function pieno(t, b, nave, now) { const f = finestra({ apertura: b?.apertura || nave?.apertura, cutoff: b?.cutoff || nave?.cutoff }, now), c = conferma(t, f); return { ...c, finestra: f, consegnabile: c.stato === 'accettato' && !fuori(f) }; }
function conferma(t, f) {
  const a = t.acc68, v = why => ({ stato: 'da_verificare', testo: 'Da verificare', why });
  if (a && a.k !== impronta(t)) return v('booking, terminal o container cambiati dopo la conferma'); if (a && !FONTI.includes(a.fonte)) return v('fonte della conferma assente o non valida'); if (a?.stato === 'non_accettato') return { stato: 'non_accettato', testo: 'Non accettato', why: a.fonte, fonte: a.fonte, ts: a.ts };
  if (a?.stato === 'accettato') return { stato: 'accettato', testo: 'Accettato', why: a.fonte, fonte: a.fonte, ts: a.ts };
  return v(f.stato === 'chiusa' ? 'cut-off superato' : f.stato === 'aperta' ? 'nave aperta: il singolo pieno va confermato' : 'accettazione non confermata');
}
/** Export caricato: accettato e in finestra → porto o piazzale; altrimenti resta in attesa (al più al piazzale). */
export const instrada = (t, b, nave, now) => { const p = pieno(t, b, nave, now); return { pieno: p, scelte: p.consegnabile ? ['porto', 'piazzale'] : ['attesa', 'piazzale'] }; };
/** Completare un viaggio che consegna un pieno export al terminal: prima dell'apertura è impossibile; dopo il cut-off si registra solo una consegna già avvenuta in tempo. */
export function consegnaAlPorto(t, b, nave, now, inventario = null) {
  if (dirOf(t) !== 'export' || t.tipo === 'sgancio' || t.deposito68 || !t.riconsegna) return {}; const p = pieno(t, b, nave, now);
  if (p.stato === 'non_accettato') return { blocco: 'Pieno non accettato: registra l’accettazione o deposita al piazzale (Torre → Booking).' };
  if (p.finestra.stato === 'non_aperta') return { blocco: `Consegna fuori finestra: ${p.finestra.testo}. Resta in attesa o al piazzale.` };
  // Il Lavorato Porto eredita l'accettazione FISICA corrente dal ciclo del piazzale, non da una conferma del viaggio precedente.
  const portoMag = t.mag64?.tipo === 'porto', mag = inventario?.mag, acc = portoMag && inventario?.numero === t.container && mag?.ciclo === t.mag64.ciclo && (mag.booking ?? '') === (t.booking ?? '') && mag.acc?.stato === 'accettato' && FONTI.includes(mag.acc.fonte);
  if (portoMag ? !acc : (t.booking || t.bk68 || b) && p.stato !== 'accettato') return { blocco: 'Accettazione del pieno da verificare: registra una conferma con fonte prima di completare la consegna al porto.' };
  return p.finestra.stato === 'chiusa' ? { chiedi: `${p.finestra.testo[0].toUpperCase() + p.finestra.testo.slice(1)}. Il terminal ha ricevuto il pieno entro il cut-off?` } : {};
}

/** Riserva e accettazione del pieno non cambiano il piano: escluse dall'impronta di approvazione. */
export const perPiano = T => T.map(t => { if (!t.bk68 && !t.acc68) return t; const { bk68, acc68, _h, mod, ...x } = t; return x; });
/** Il registro completa o precisa il catalogo navi quando il numero è univoco. */
export const naviConRegistro = (navi, R) => { const n = { ...navi }; for (const b of R) if ((b.apertura || b.cutoff) && R.filter(x => x.numero === b.numero).length === 1) n[b.numero] = { ...n[b.numero], booking: b.numero, apertura: b.apertura || n[b.numero]?.apertura, cutoff: b.cutoff || n[b.numero]?.cutoff }; return n; };
/** Finestra di accettazione vista dal motore: registro, poi catalogo navi. Il pieno depositato al piazzale non è vincolato dalla nave. */
export const conAccettazione = (t, b, n) => { if (t.deposito68) return t; const ap = !(t.mag64 && t.tipo === 'sgancio') && (b?.apertura || n?.apertura), cu = b?.cutoff || n?.cutoff; return ap || cu ? { ...t, accettazione: { ...(ap ? { apertura: ap } : {}), ...(cu ? { cutoff: cu } : {}) } } : t; };

const ev = (b, x, testo, patch = {}) => ({ ...b, ...patch, rev: (b.rev ?? 0) + 1, storico: [...(b.storico ?? []), { ts: x.now, ev: testo }].slice(-200) }), viaggio = (S, a) => S.trips.find(t => t.uid === a.uid) ?? no('Viaggio non trovato.'), mod = (t, patch, togli = []) => ({ modifica: [{ uid: t.uid, patch, togli }] });
const posto = (b, S, t) => { const c = contatori(b, S); if (c.residui != null && c.residui < 1) no(`Booking ${b.numero}: nessuna unità residua (${c.autorizzati} autorizzate). Aggiorna la quantità solo se la compagnia l’ha estesa.`); return c; };
const adatto = (b, t) => { if (dirOf(t) !== 'export') no('Il booking riguarda solo viaggi export.'); if (t.esec === 'completato') no('Viaggio già completato.'); if (nz(t.compagnia) !== nz(b.compagnia)) no('Compagnia del viaggio diversa dal booking.'); if (b.terminal && porto(t) && b.terminal !== porto(t)) no('Terminal del viaggio diverso dal booking.'); if (b.formato && t.formato !== b.formato) no('Formato del viaggio diverso dal booking.'); };
const passato = (b, x) => !!b.validoFino && locale(x.now) >= minDi(b.validoFino + 'T00:00') + 1440, scaduto = (b, a, x) => { if (passato(b, x) && !a.conferma) no(`Il booking ${b.numero} è scaduto il ${b.validoFino}.`, { conferma: true }); };
const nomeBk = (reg, id) => reg.find(y => y.id === id)?.numero ?? id, conRitiro = (reg, uid) => reg.filter(y => (y.ritiri ?? []).some(r => r.uid === uid)), CAMBIA = ' Per correggere usa «Cambia booking».';
/** Un viaggio si collega solo se non appartiene già a un altro booking. */
const slegato = (b, t, reg) => { const y = conRitiro(reg, t.uid).find(q => q.id !== b.id)?.id ?? (t.bk68 !== b.id ? t.bk68 : null); if (y) no(`Il viaggio ${t.id} è già collegato a un altro booking (${nomeBk(reg, y)}).` + CAMBIA); if (!t.bk68 && t.booking && nz(t.booking) !== nz(b.numero)) no(`Il viaggio ${t.id} riporta un altro booking (${t.booking}).` + CAMBIA); };
const suo = (b, t, reg) => { if (trovaBk(reg, t)?.id !== b.id) no(`Il viaggio ${t.id} non è collegato al booking ${b.numero}.`); };
export const OPS_BK = {
  salva(b, S, a, x) {
    const n = { numero: nz(a.numero), compagnia: String(a.compagnia ?? '').trim(), terminal: a.terminal || '', validoFino: a.validoFino || '' }; if (!n.numero || !n.compagnia || !n.terminal) no('Indica numero, compagnia e terminal del booking.');
    if (b && chiaveBk(n) !== b.id) no('Numero, compagnia, terminal e validità identificano il booking: registrane uno nuovo.');
    const q = a.qta === '' || a.qta == null ? null : +a.qta; if (q != null && !(Number.isInteger(q) && q >= 0 && q <= 9999)) no('Quantità autorizzata non valida: numero intero.'); for (const k of ['apertura', 'cutoff']) if (a[k] && minDi(a[k]) == null) no('Data non valida.'); if (a.apertura && a.cutoff && minDi(a.cutoff) < minDi(a.apertura)) no('Il cut-off precede l’apertura.');
    if (b && q != null && q < contatori(b, S).usati) no(`Già usate ${contatori(b, S).usati} unità: la quantità non può essere inferiore.`);
    const d = { qta: q, formato: a.formato || '', vettore: String(a.vettore ?? '').trim(), apertura: a.apertura || '', cutoff: a.cutoff || '', vuotoRif: String(a.vuotoRif ?? '').trim(), fonte: a.fonte || FONTI[0] }; if (b && Object.keys(d).every(k => (b[k] ?? '') === (d[k] ?? ''))) return null;
    return { b: ev({ ...(b ?? { ritiri: [], riusi: {} }), ...n, id: chiaveBk(n) }, x, b ? 'dati aggiornati' : 'booking registrato', { ...d, aggiornato: x.now }), msg: `Booking ${n.numero} salvato.` };
  },
  riserva(b, S, a, x) { const t = viaggio(S, a); if (t.bk68 === b.id) return null; slegato(b, t, x.reg); adatto(b, t); scaduto(b, a, x); posto(b, S, t); return { b: ev(b, x, 'riservata unità per ' + t.id), viaggi: mod(t, { bk68: b.id, booking: b.numero }), msg: `${t.id}: unità riservata sul booking ${b.numero}.` }; },
  libera(b, S, a, x) { const t = viaggio(S, a); if (t.bk68 !== b.id) return null; if (t.esec) no('Viaggio già iniziato: la riserva non si libera.'); if ((b.ritiri ?? []).some(r => r.uid === t.uid)) no('Container già ritirato: annulla prima il ritiro.'); return { b: ev(b, x, 'liberata unità di ' + t.id), viaggi: mod(t, {}, ['bk68', 'acc68']), msg: `${t.id}: riserva liberata.` }; },
  /** Numero comunicato dall'autista, inserito UNA volta: viaggio, prenotazione e contatori nella stessa transazione. */
  ritiro(b, S, a, x) {
    const t = viaggio(S, a), num = nz(a.numero).replace(/[\s-]/g, ''), gia = (b.ritiri ?? []).find(r => r.uid === t.uid); if (t.bk68 === b.id && t.container === num && gia?.numero === num) return null; slegato(b, t, x.reg); adatto(b, t); if (t.mag64) no('Il viaggio usa già un container del magazzino.'); if (t.container && t.container !== num) no(`Il viaggio ha già il container ${t.container}: annulla prima quel ritiro.`); if (gia && gia.numero !== num) no(`Ritiro già registrato con ${gia.numero}: annullalo prima di correggere.`);
    const alt = (b.ritiri ?? []).find(r => r.numero === num && r.uid !== t.uid); if (alt) no(`${num} è già stato ritirato con ${alt.id} su questo booking.`); const occ = attivi(S, num).find(y => y.uid !== t.uid); if (occ) no(`Il container ${num} è già nel viaggio ${occ.id}.`);
    const orf = x.reg.filter(y => y.id !== b.id).flatMap(y => (y.ritiri ?? []).filter(r => r.numero === num && !vivi(S).some(v => v.uid === r.uid)).map(r => `${y.numero}, ${r.id}`))[0]; if (orf && !a.conferma) no(`${num} risulta ritirato su un altro booking (${orf}) e quel viaggio non è più in elenco. È un nuovo ritiro?${passato(b, x) ? ` Inoltre il booking ${b.numero} è scaduto il ${b.validoFino}.` : ''}`, { conferma: true });
    const copia = S.trips.map(y => (y === t ? { ...y } : y)), r = associateContainer(copia, t.id, num, { byNum: x.byNum ?? {} }); if (r.error) no(r.error); scaduto(b, a, x); if (t.bk68 !== b.id) posto(b, S, t);
    return { b: ev(b, x, `ritirato ${num} con ${t.id}${orf ? ' (nuovo ritiro confermato; precedente su ' + orf + ')' : ''}`, { ritiri: [...(b.ritiri ?? []), { uid: t.uid, id: t.id, numero: num, ts: x.now }] }), viaggi: mod(t, { container: num, bk68: b.id, booking: b.numero }, ['acc68']), msg: `${t.id}: container ${num} associato, contatori del booking aggiornati.` };
  },
  annullaRitiro(b, S, a, x) {
    const r = (b.ritiri ?? []).find(y => y.uid === a.uid); if (!r) return null; const t = S.trips.find(y => y.uid === a.uid); if (!t && vivi(S).some(y => y.uid === a.uid)) no('Il viaggio contiene dati LTS sospesi: collega LTS prima.'); if (t?.esec) no('Viaggio già iniziato: correggi prima il suo stato.'); if (!a.conferma) no(`Annullare il ritiro di ${r.numero} (${r.id})?`, { conferma: true });
    return { b: ev(b, x, `ritiro di ${r.numero} annullato`, { ritiri: b.ritiri.filter(y => y !== r) }), viaggi: t && t.container === r.numero && (t.bk68 ?? b.id) === b.id ? mod(t, {}, ['container', 'acc68']) : undefined, msg: `Ritiro di ${r.numero} annullato: il viaggio torna DA RITIRARE.` };
  },
  /** Correzione esplicita: viaggio, ritiro e riutilizzo passano da un booking all'altro nella stessa transazione, con motivo nello storico di entrambi. La conferma del pieno decade. */
  sposta(b, S, a, x) {
    const t = viaggio(S, a), da = trovaBk(x.reg, t), altri = x.reg.filter(y => y.id !== b.id && (y.id === da?.id || y.riusi?.[t.uid] != null || (y.ritiri ?? []).some(r => r.uid === t.uid))), motivo = String(a.motivo ?? '').trim(); if (t.bk68 === b.id && !altri.length) return null; if (a.da !== undefined && a.da !== da?.id) no(conflitto); adatto(b, t); if (motivo.length < 3) no('Indica il motivo del cambio di booking.');
    const m = t.container && x.byNum?.[t.container]?.mag; if (m && m.da === t.id && m.fase !== 'uscito') no(`${t.container} è già registrato al piazzale con il booking ${m.booking ?? 'precedente'}: il cambio non è più possibile da qui.`);
    const r = (b.ritiri ?? []).find(y => y.uid === t.uid) ?? altri.flatMap(y => y.ritiri ?? []).find(y => y.uid === t.uid), alt = r && (b.ritiri ?? []).find(y => y.numero === r.numero && y.uid !== t.uid); if (alt) no(`${r.numero} è già stato ritirato con ${alt.id} su questo booking.`);
    const usa = altri.some(y => y.riusi?.[t.uid]) || b.riusi?.[t.uid]; if (t.bk68 !== b.id && (t.mag64?.tipo !== 'riutilizzo' || usa)) posto(b, S, t); const via = altri.map(y => y.numero).join(', ') || t.booking || 'nessuno', cosa = t.id + (t.container ? ` (${t.container})` : '');
    if (!a.conferma) no(`Spostare ${cosa} dal booking ${via} al booking ${b.numero}? I conteggi di entrambi cambiano e l’accettazione del pieno va riconfermata.${passato(b, x) ? ` Attenzione: ${b.numero} è scaduto il ${b.validoFino}.` : ''}`, { conferma: true });
    const togli = y => { const { [t.uid]: _, ...riusi } = y.riusi ?? {}; return ev(y, x, `${cosa} spostato al booking ${b.numero}: ${motivo}`, { ritiri: (y.ritiri ?? []).filter(q => q.uid !== t.uid), riusi }); };
    return { b: ev(b, x, `${cosa} arrivato dal booking ${via}: ${motivo}`, { ritiri: r ? [...(b.ritiri ?? []).filter(q => q.uid !== t.uid), r] : b.ritiri ?? [], riusi: usa ? { ...b.riusi, [t.uid]: true } : b.riusi ?? {} }), altri: altri.map(togli), viaggi: mod(t, { bk68: b.id, booking: b.numero }, ['acc68']), msg: `${t.id}: ora sul booking ${b.numero}. Riconferma l’accettazione del pieno.` };
  },
  riuso(b, S, a, x) { const t = viaggio(S, a); if (t.bk68 !== b.id || t.mag64?.tipo !== 'riutilizzo') no('Nessun riutilizzo collegato a questo booking.'); if (b.riusi?.[t.uid] === !!a.si) return null; if (a.si) posto(b, S, t); return { b: ev(b, x, `riutilizzo ${t.id}: ${a.si ? 'consuma' : 'non consuma'} il booking`, { riusi: { ...b.riusi, [t.uid]: !!a.si } }), msg: `${t.id}: riutilizzo ${a.si ? 'conteggiato' : 'non conteggiato'} sul booking.` }; },
  /** Scelta logistica: il pieno passa dal piazzale (trattore libero); la consegna al porto sarà un viaggio distinto. */
  deposito(b, S, a, x) { const t = viaggio(S, a); if (t.deposito68) return null; suo(b, t, x.reg); adatto(b, t); if (t.tipo !== 'diretto' || t.recupero) no('Solo un export diretto può essere depositato al piazzale.'); if (!x.magazzino || !x.env?.loc[x.magazzino]) no('Riferimento del magazzino non configurato.'); if (!t.riconsegna || t.riconsegna === x.magazzino) no('Terminal di consegna mancante.'); return { b: ev(b, x, t.id + ': deposito al piazzale'), viaggi: mod(t, { riconsegna: x.magazzino, deposito68: { porto: t.riconsegna } }), msg: `${t.id}: pieno al piazzale; la consegna al porto sarà un viaggio distinto.` }; },
  diretta(b, S, a, x) { const t = viaggio(S, a); if (!t.deposito68) return null; if (t.esec === 'completato') no('Viaggio già completato.'); suo(b, t, x.reg); const p = pieno(t, b, x.navi?.[t.booking], x.now); if (p.stato !== 'accettato') no('Pieno non accettato: resta in attesa o al piazzale (' + p.why + ').'); if (!p.consegnabile) no(`Consegna fuori finestra: ${p.finestra.testo}. Resta in attesa o al piazzale.`); return { b: ev(b, x, t.id + ': consegna diretta al porto'), viaggi: mod(t, { riconsegna: t.deposito68.porto }, ['deposito68']), msg: `${t.id}: consegna diretta al porto.` }; },
  accetta(b, S, a, x) { const t = viaggio(S, a); if (!['accettato', 'non_accettato', 'da_verificare'].includes(a.stato)) no('Stato di accettazione non valido.'); suo(b, t, x.reg); if (a.stato !== 'da_verificare' && !FONTI.includes(a.fonte)) no('Indica la fonte della conferma.'); if (a.stato === 'accettato' && !t.container) no('Prima associa il numero container: si accetta il singolo pieno.'); return { b: ev(b, x, `pieno ${t.id}: ${a.stato.replace('_', ' ')}`), viaggi: a.stato === 'da_verificare' ? mod(t, {}, ['acc68']) : mod(t, { acc68: { stato: a.stato, fonte: a.fonte, ts: x.now, k: impronta(t) } }), msg: `${t.id}: ${a.stato.replace('_', ' ')}.` }; }
};
const conflitto = 'Il booking è stato aggiornato nel frattempo: controlla e ripeti.';
export async function eseguiBk({ S, ses, mem, ctx, applica }, op, id, args = {}) {
  await ses.aggiorna(); await mem.sync(); const x = ctx(), trova = obs => registro(obs).find(b => b.id === id) ?? null, foto = (obs, e) => JSON.stringify([e.b, ...(e.altri ?? [])].map(y => registro(obs).find(q => q.id === y.id) ?? null)); let es = null, base = null;
  const calcola = () => { const b = trova(mem.obs); if (!b && op !== 'salva') no('Booking non registrato.'); if (args.rev !== undefined && args.rev !== (b?.rev ?? 0)) no(conflitto); x.reg = registro(mem.obs); return OPS_BK[op](b, S, args, x); };
  if (!calcola()) return { invariato: true };
  try { await ses.unita({ prima: () => { es = calcola(); if (!es) no(conflitto); base = foto(mem.obs, es); return applica(S, es.viaggi); }, f: o => { const obs = o ?? [], out = [...obs]; if (foto(obs, es) !== base) no(conflitto); for (const y of [es.b, ...(es.altri ?? [])]) out.push(nuovaObs(out, y, x.now, 'booking', y.id)); if (op !== 'annullaRitiro' && args.uid && conRitiro(registro(out), args.uid).length > 1) no(conflitto); return out; } }); } finally { await mem.sync(); }
  return es;
}
