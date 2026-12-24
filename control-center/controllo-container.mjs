/** Controllo UNICO dell'identità di un container tra Planning e Posizionamenti: lo usano registrazioni, moduli di Planning, coda delle eccezioni e foglio del piazzale. Regole pure, nessuna copia dei dati. */
import { validateIso6346 } from '../containers.js';

const ms = t => (t ? Date.parse(t) : 0);
/** Impegno nei posizionamenti (escluso il viaggio `tranne`), null se il container è libero. */
export function impegno(S, numero, tranne = null) {
  const c = Object.hasOwn(S.contenitori, numero) ? S.contenitori[numero] : null, v = S.viaggi.find(q => q.id !== tranne && q.stato !== 'annullato' && ((q.stato === 'pianificato' && q.portare === numero) || (['comunicato', 'da_verificare'].includes(q.aggancio?.stato) && q.aggancio.numero === numero) || (q.sgancio?.daVerificare && q.sgancio.numero === numero)));
  if (c?.pos.tipo === 'viaggio') return { id: c.pos.id, testo: 'in viaggio con il posizionamento ' + c.pos.id }; if (v) return { id: v.id, testo: 'impegnato nel posizionamento ' + v.id };
  return c?.pos.tipo === 'sede' ? { id: c.consegna, testo: 'presso un cliente, consegnato con ' + c.consegna } : null;
}
/** Impegno in Planning: viaggi non completati (anche sospesi) e permanenza al piazzale; null se Planning non lo conosce. */
export function impegnoPlanning(P, numero) {
  const viaggi = [...P.trips, ...(P.sospesi ?? [])].filter(t => t.container === numero && t.esec !== 'completato'), m = P.contenitori.find(c => c.numero === numero)?.mag, qui = !!m && ['scarico', 'vuoto', 'pieno'].includes(m.fase);
  return viaggi.length || m ? { viaggi: viaggi.map(t => t.id), uid: viaggi.map(t => t.uid ?? t.id), qui, dal: (qui ? m.ingresso : m?.uscita) ?? 0, scarico: qui && m.fase === 'scarico', pronto: qui && !!m.pronto } : null;
}
export const numeriIn = (...x) => [...new Set(x.filter(Boolean).map(n => validateIso6346(n)).filter(v => v.ok).map(v => v.numero))];
/** Il container è al piazzale secondo la registrazione PIÙ RECENTE delle due fonti. */
export function alPiazzale(c, pl) { const noto = pl && pl.qui !== undefined; if (!c) return !!pl && pl.qui !== false; if (noto && pl.dal > ms(c.pos.dal)) return pl.qui; return c.pos.tipo === 'piazzale'; }

// ——— Archivi di Planning noti al server: ogni dispositivo pubblica il proprio stato con la revisione; le decisioni usano solo questi, mai ciò che il client dichiara sul singolo container ———
const RISERVA = 12e4, no = (status, m) => { throw Object.assign(new Error(m), { status }); };
export const istantanea = P => { const N = new Set([...[...P.trips, ...(P.sospesi ?? [])].map(t => t.container), ...P.contenitori.map(c => c.numero)].filter(Boolean)); return { archivio: P.archivio, rev: P.revisione, letto: Date.now(), impegni: [...N].flatMap(numero => { const i = impegnoPlanning(P, numero); return i && (i.viaggi.length || i.qui) ? [{ numero, viaggi: i.viaggi, uid: i.uid, qui: i.qui, dal: i.dal }] : []; }) }; };
/** Pubblica lo stato di un archivio. `ok: false` = superato da una revisione più recente: chi lo invia non può assegnare né confermare. */
export function pubblica(S, p, ora) {
  if (!p || !/^[\w-]{8,64}$/.test(p.archivio ?? '') || !Number.isInteger(p.rev) || !Array.isArray(p.impegni) || p.impegni.length > 5000) return { S, ok: false };
  const testi = (L, n) => (Array.isArray(L) ? L : []).slice(0, 20).map(x => String(x).slice(0, n)), impegni = Object.fromEntries(p.impegni.filter(i => numeriIn(i?.numero)[0] === i?.numero).map(i => [i.numero, { viaggi: testi(i.viaggi, 40), uid: testi(i.uid, 80), qui: i.qui === true, dal: Number(i.dal) || 0 }]));
  const a = S.archivi[p.archivio], uguale = !!a && JSON.stringify(a.impegni) === JSON.stringify(impegni); if (a && (p.rev < a.rev || (p.rev === a.rev && !uguale && !(Number(p.letto) >= a.letto)))) return { S, ok: false };
  const riserve = Object.fromEntries(Object.entries(a?.riserve ?? {}).filter(([n, t]) => !impegni[n]?.viaggi.length && t + RISERVA > ora)); return { ok: true, S: { ...S, rev: S.rev + (uguale ? 0 : 1), archivi: { ...S.archivi, [p.archivio]: { rev: p.rev, letto: Number(p.letto) || 0, impegni, riserve } } } };
}
/** Ciò che il server sa del container da tutti gli archivi di Planning (escluso `tranne`), prenotazioni in corso comprese. */
export function daArchivi(S, numero, ora = 0, tranne = null) {
  const L = Object.entries(S.archivi ?? {}).filter(([k]) => k !== tranne).flatMap(([, a]) => [a.impegni[numero], a.riserve[numero] + RISERVA > ora && { viaggi: ['(in corso di assegnazione)'], uid: ['riserva'], qui: false, dal: 0 }]).filter(Boolean), q = L.filter(i => i.qui).sort((x, y) => y.dal - x.dal)[0];
  return L.length ? { viaggi: L.flatMap(i => i.viaggi), uid: L.flatMap(i => i.uid), qui: !!q, dal: q?.dal ?? 0 } : null;
}
/** Planning prenota i numeri PRIMA di assegnarli, nella stessa scrittura che li controlla: tra due richieste simultanee ne passa una. */
export function riserva(S, archivio, numeri, ora) {
  const N = numeriIn(...numeri); if (!N.length) no(400, 'Richiesta non valida.'); const a = S.archivi[archivio], riserve = { ...a.riserve };
  for (const n of N) { const i = impegno(S, n), c = S.contenitori[n], d = daArchivi(S, n, ora, archivio); if (i || c?.fermo) no(409, `${n} non assegnato: ${i ? i.testo : 'non disponibile, ' + c.fermo}.`); if (d?.viaggi.length) no(409, `${n} non assegnato: già in un altro archivio di Planning, viaggio ${d.viaggi[0]}.`); if (!a.impegni[n]?.viaggi.length) riserve[n] = ora; }
  return { ...S, rev: S.rev + 1, archivi: { ...S.archivi, [archivio]: { ...a, riserve } } };
}

/** Container impegnati da entrambe le parti, in qualunque giorno. */
/** Viaggio diverso con lo stesso container in un altro archivio di Planning (lo stesso viaggio copiato su due dispositivi non è un doppione). */
const altrove = (P, S, numero, p) => { const d = daArchivi(S, numero, 0, P.archivio), k = d?.uid.findIndex(u => u !== 'riserva' && !p?.uid.includes(u)) ?? -1; return k < 0 ? null : d.viaggi[k]; };
export const doppi = (P, S) => [...new Set([...P.trips, ...(P.sospesi ?? [])].filter(t => t.container && t.esec !== 'completato').map(t => t.container))].flatMap(numero => { const i = impegno(S, numero), p = impegnoPlanning(P, numero), d = altrove(P, S, numero, p); return i || d ? [{ numero, planning: p.viaggi, posizionamento: i?.id ?? null, altro: d }] : []; });
/** Ultimo passaggio prima della stampa: nessun container in conflitto resta CARICA o AGGANCIA, da nessuna delle due parti. */
export function controlla(P, S) {
  const D = S ? doppi(P, S) : [], partenze = new Map(); let usaS = D.length > 0; const segna = (n, id) => n && partenze.set(n, new Set(partenze.get(n)).add(id));
  for (const t of P.trips) if (t.data === P.domani && t.esec !== 'completato' && P.piazzale && t.ritiro === P.piazzale) segna(t.container, t.id);
  const verifica = (r, pos) => {
    if (r.azione === 'RIENTRO' || !r.numero) return null; const n = r.numero, c = S?.contenitori[n], pl = impegnoPlanning(P, n), i = S && impegno(S, n, pos ? r.id : null), altro = i?.id ?? (pos ? pl?.viaggi[0] : [...(partenze.get(n) ?? [])].find(id => !r.id.split('+').includes(id)));
    const lontano = S && altrove(P, S, n, pl); if (!altro && lontano) { usaS = true; return 'in altro Planning'; } if (altro) { usaS ||= !!i; return 'anche in ' + altro; } if (c?.fermo) { usaS = true; return 'non disponibile'; } if (!pos && c && !alPiazzale(c, pl)) { usaS = true; return 'posizione cambiata'; } return null;
  };
  const autisti = P.autisti.map(a => ({ ...a, righe: a.righe.map(r => { const m = verifica(r, a.id.startsWith('pos:')); return m ? { ...r, azione: 'ATTENDI', nota: 'VERIFICA: ' + m } : r; }) })), R = autisti.flatMap(a => a.righe), n = k => R.filter(r => r.azione === k).length;
  return { ...P, revisione: usaS && !/-P/.test(P.revisione) ? P.revisione + '-P' + S.rev : P.revisione, autisti, doppi: D, totali: { ...P.totali, aggancia: n('AGGANCIA'), carica: n('CARICA'), attendi: n('ATTENDI') } };
}
