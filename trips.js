import { validateIso6346 } from './containers.js';
export const STATES = [
  { k: 'da_ritirare', t: 'Da ritirare', i: '📥', c: 'info', d: 'Scarico: container da ritirare al porto o terminal' },
  { k: 'pronto', t: 'Pronto', i: '✅', c: 'ok', d: 'Dati completi, in attesa di programmazione' },
  { k: 'attesa_disp', t: 'In attesa di disponibilità', i: '⏳', c: 'warn', d: 'Container collegato con disponibilità non confermata' },
  { k: 'da_verificare', t: 'Da verificare', i: '⚠️', c: 'bad', d: 'Dati incompleti o non verificabili' },
  { k: 'programmato', t: 'Programmato', i: '📅', c: 'prog', d: 'Assegnato a un autista nella programmazione' },
  { k: 'in_viaggio', t: 'In viaggio', i: '🚚', c: 'run', d: 'Viaggio avviato' },
  { k: 'sganciato', t: 'Sganciato', i: '🔗', c: 'run', d: 'Semirimorchio sganciato presso il cliente' },
  { k: 'pronto_agganciare', t: 'Pronto da agganciare', i: '🪝', c: 'run', d: 'Container pronto per l’aggancio' },
  { k: 'da_riconsegnare', t: 'Da riconsegnare', i: '↩️', c: 'run', d: 'Container agganciato, da riconsegnare' },
  { k: 'completato', t: 'Completato', i: '🏁', c: 'done', d: 'Viaggio concluso' }
];
export const stateOf = k => STATES.find(s => s.k === k) || STATES[1];
const EXEC = new Set(['in_viaggio', 'sganciato', 'pronto_agganciare', 'da_riconsegnare', 'completato']);
export const isDhTrip = t => t.tipo === 'sgancio' || !!t.dh;
export const execSeq = t => (isDhTrip(t) ? ['in_viaggio', 'sganciato', 'pronto_agganciare', 'da_riconsegnare', 'completato'] : ['in_viaggio', 'completato']);
export const nextExec = t => { const q = execSeq(t), i = t.esec ? q.indexOf(t.esec) : -1; return i + 1 < q.length ? q[i + 1] : null; };
/** Stato operativo derivato. ctx: { issues:[], cont, contWaiting, assigned } */
export function tripState(t, ctx = {}) {
  if (t.esec && EXEC.has(t.esec)) return t.esec;
  if (ctx.issues?.length) return 'da_verificare';
  if (ctx.cont && ctx.contWaiting) return 'attesa_disp';
  if (ctx.assigned) return 'programmato';
  if (ctx.pending) return 'da_ritirare';
  return t.operazione === 'scarico' ? 'da_ritirare' : 'pronto';
}
export const pad = n => String(n).padStart(2, '0');
export const shiftDate = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const weekRange = d => { const w = (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7, a = shiftDate(d, -w); return [a, shiftDate(a, 6)]; };
export const inRange = (d, a, z) => d >= a && d <= z;
/** Suggerimenti di combinazione: solo evidenziazioni, il motore decide l'abbinamento. */
export function hints(t, all, { portOf = () => null, cont, nave, now = Date.now(), atRisk = false, dayOf } = {}) {
  const H = [], same = all.filter(o => o.id !== t.id && o.data === t.data && o.esec !== 'completato');
  if (isDhTrip(t)) { const o = same.find(x => x.cliente === t.cliente && isDhTrip(x)); if (o) H.push({ k: 'dh', lv: 'ok', txt: 'Sgancio e aggancio presso lo stesso cliente con ' + o.id }); }
  const chain = same.find(x => t.riconsegna && x.ritiro === t.riconsegna && x.id !== t.id);
  if (chain) H.push({ k: 'catena', lv: 'ok', txt: chain.id + ' parte da dove termina questo viaggio: possibile concatenamento, meno km a vuoto' });
  const p1 = portOf(t.ritiro), p2 = portOf(t.riconsegna);
  if (p1 && p2 && p1 !== p2) H.push({ k: 'na_sa', lv: 'info', txt: 'Combinazione Napoli ↔ Salerno (' + p1 + ' → ' + p2 + ')' });
  if (cont?.dispPrevista && cont.dispPrevista.slice(0, 10) > t.data) H.push({ k: 'disp', lv: 'warn', txt: 'Container disponibile dal ' + cont.dispPrevista.slice(0, 10).split('-').reverse().join('/') + ' (giorni successivi)' });
  if (nave?.cutoff) { const z = Date.parse(nave.cutoff.length === 16 ? nave.cutoff + ':00Z' : nave.cutoff); if (z - now < 24 * 3600e3 && z - now > -24 * 3600e3) H.push({ k: 'urg', lv: z < now ? 'bad' : 'warn', txt: z < now ? 'Cut-off accettazione scaduto' : 'Accettazione urgente: cut-off entro 24 ore' }); }
  if (atRisk) H.push({ k: 'rischio', lv: 'bad', txt: 'Rischio di ritardo nella programmazione corrente' });
  return H;
}
export function filterTrips(list, { q = '', from = null, to = null, state = null, stateFn, qf = null, hintFn, drvFn }) {
  const n = String(q).trim().toLowerCase();
  return list.filter(t => (from == null || inRange(t.data, from, to)) && (!state || stateFn(t) === state)
    && (!n || [t.id, t.cliente, t.compagnia, t.booking, t.container, t.data, t.ora, t.note].filter(Boolean).join(' ').toLowerCase().includes(n))
    && (!qf || (qf === 'senza_autista' ? !drvFn(t) : qf === 'combinazioni' ? hintFn(t).some(h => ['dh', 'catena', 'na_sa'].includes(h.k)) : qf === 'urgenti' ? hintFn(t).some(h => h.k === 'urg' || h.k === 'rischio') : qf === 'dh' ? isDhTrip(t) : qf === 'export' ? t.operazione === 'carico' : qf === 'import' ? t.operazione !== 'carico' : true)));
}

/** Container senza numero reale: viaggio programmabile, stato automatico DA RITIRARE. Mai un numero inventato. */
export const pendingContainer = t => !t.container && !t.recupero;
/** Fase del container: DA RITIRARE (senza numero) → PROGRAMMATO → RITIRATO → RICONSEGNATO. */
export function containerPhase(t) {
  if (t.esec === 'completato') return { k: 'riconsegnato', t: 'Riconsegnato' };
  if (t.esec) return { k: 'ritirato', t: 'Ritirato' };
  if (pendingContainer(t)) return { k: 'da_ritirare', t: 'DA RITIRARE' };
  return { k: 'programmato', t: 'Programmato' };
}
/** Controllo operativo: il numero reale è obbligatorio prima delle fasi che lo richiedono. IMPORT: dal ritiro del pieno; EXPORT: dopo il ritiro del vuoto (carico, consegna al terminal). */
export function numberGate(t, next) {
  if (!pendingContainer(t) || !next) return null;
  const imp = t.operazione !== 'carico';
  if (imp || next !== 'in_viaggio') return 'Numero container obbligatorio prima di «' + stateOf(next).t + '»: associalo al viaggio.';
  return null;
}
/** Associazione successiva del numero reale allo stesso viaggio (nessun duplicato). Restituisce { error } oppure { numero }. */
export function associateContainer(trips, id, raw, { byNum = {} } = {}) {
  const t = trips.find(x => x.id === id); if (!t) return { error: 'Viaggio non trovato.' };
  const v = validateIso6346(raw); if (!v.ok) return { error: 'Container ' + v.numero + ': ' + v.motivo + '.' };
  const dup = trips.find(x => x.id !== id && x.container === v.numero && x.esec !== 'completato' && !x.recupero);
  if (dup) return { error: 'Il container ' + v.numero + ' è già nel viaggio ' + dup.id + '.' };
  const k = byNum[v.numero]; if (k && t.formato && k.formato !== t.formato) return { error: 'Il container ' + v.numero + ' è di formato ' + k.formato + ', non ' + t.formato + '.' };
  t.container = v.numero; if (k?.compagnia && !t.compagnia) t.compagnia = k.compagnia;
  return { numero: v.numero };
}
