import { validateIso6346, inMagazzino } from './containers.js';
import { stateOf, tripState } from './trips.js';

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
  const k = byNum[v.numero]; if (inMagazzino(k) && t.operazione === 'carico') return { error: 'Il container ' + v.numero + ' è in magazzino: riservalo da Inventario → Magazzino (serve l’autorizzazione della compagnia).' }; if (k?.formato && t.formato && k.formato !== t.formato) return { error: 'Il container ' + v.numero + ' è di formato ' + k.formato + ', non ' + t.formato + '.' };
  t.container = v.numero; if (k?.compagnia && !t.compagnia) t.compagnia = k.compagnia;
  return { numero: v.numero };
}

/** Stato operativo con container in attesa: EXPORT senza numero e senza autista = DA RITIRARE (IMPORT già lo è). */
export const tripStateP = (t, ctx = {}) => { const s = tripState(t, ctx); return ctx.pending && s === 'pronto' ? 'da_ritirare' : s; };
/** Lacune: l'assenza del numero non è una lacuna bloccante (container in attesa). */
export const withoutPendingGaps = gaps => gaps.filter(g => !/senza container collegato/.test(g.motivo));
