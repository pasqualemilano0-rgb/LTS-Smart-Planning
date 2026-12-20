/** Apprendimento: rimozione delle osservazioni legate ai viaggi direttamente dall'archivio AGGIORNATO (transazione atomica), senza dipendere dal catalogo locale della scheda, e potatura delle osservazioni orfane (viaggi cancellati o annullati). */
import { annulla, RUOLI } from './apprendimento53.mjs';
import { dimenticaAgg } from './aggancio53.mjs';
import { dimenticaCombo } from './multiday53.mjs';
const senza = (e, ids) => (e.es?.some(x => ids.includes(x.id)) ? { ...e, es: e.es.filter(x => !ids.includes(x.id)) } : e);
/** Per ogni categoria di apprendimento (flag del profilo) come togliere dal catalogo le osservazioni dei viaggi indicati. */
export const FORME = { cmp: (e, ids) => ids.reduce((n, id) => RUOLI.reduce((m, o) => annulla(m, id + ':' + o), n), e), cmb: dimenticaCombo, agg: dimenticaAgg, prd: senza };
/** Funzione pura: dato l'elenco di osservazioni, aggiunge una nuova versione di ogni catalogo di apprendimento da cui vanno tolte le osservazioni dei viaggi `ids`. */
export function dimenticaInObs(obs, ids, now = Date.now()) {
  if (!ids.length) return obs;
  const teste = new Map(); for (const o of obs) if (o.tipo === 'profilo' && !o.annullata && o.dati && o.did != null) teste.set(o.did, o);
  const out = [...obs]; let seq = obs.reduce((m, o) => Math.max(m, parseInt(String(o.id).slice(1), 10) || 0), 0);
  for (const [did, o] of teste) { const f = Object.keys(FORME).find(k => o.dati[k] === true); if (!f || o.dati.eliminato) continue; const n = FORME[f](o.dati, ids); if (n !== o.dati) out.push({ id: 'M' + ++seq + '-' + Math.random().toString(36).slice(2, 7), tipo: 'profilo', origine: o.origine, did, dati: n, ts: now }); }
  return out;
}
export const dimenticaAtomico = (MEM, ids) => (ids.length ? MEM.trasforma(obs => dimenticaInObs(obs, ids, MEM.now())) : Promise.resolve());
/** Chiavi con cui un viaggio compare nelle osservazioni: l'uid immutabile (nuove osservazioni) e la numerazione (osservazioni precedenti). */
export const chiaviViaggio = t => [t.uid, t.id].filter(Boolean);
/** Viaggi per cui le osservazioni devono NON esistere: cancellati (lapide per uid o per numerazione, senza un viaggio vivo con quella chiave) oppure annullati esplicitamente (marcatore `undone53`, non più completati). */
export function orfani(S) {
  const tutti = [...S.trips, ...(S.sospesi ?? [])], vive = new Set(tutti.flatMap(chiaviViaggio)), ids = new Set();
  for (const k of Object.keys(S.tomb ?? {})) { const m = /^(u|i):(.+)$/.exec(k); if (m && !vive.has(m[2])) ids.add(m[2]); }
  for (const t of S.trips) if (t.esec !== 'completato' && t.undone53) chiaviViaggio(t).forEach(i => ids.add(i));
  return [...ids];
}
export const potaOrfane = (MEM, S) => dimenticaAtomico(MEM, orfani(S));
