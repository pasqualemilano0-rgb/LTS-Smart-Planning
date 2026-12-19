/** Porto di riferimento e terminal associati. Nessun orario predefinito: dato assente = non disponibile. */
import { key } from './real.js';
export const REFERENCE_PORT = 'NA';
/** Terminal del Porto di Napoli noti. Gli orari (apertura/chiusura) si inseriscono per terminal da fonte consultata. */
export const NAPLES_TERMINALS = Object.freeze([{ id: 'T-CONATECO', nome: 'CONATECO' }, { id: 'T-TFG', nome: 'TFG' }]);
const TERM = ['terminal', 'terminal_esterno'];
/** Aggiunge (se mancano) CONATECO e TFG associati a NA. Non duplica né modifica strutture già presenti, anche se importate o manuali. */
export function seedPorts(locations) {
  const has = n => locations.find(l => TERM.includes(l.tipo) && key(l.nome) === key(n));
  for (const t of NAPLES_TERMINALS) {
    const e = has(t.nome);
    if (!e && !locations.some(l => l.id === t.id)) locations.push({ id: t.id, nome: t.nome, tipo: 'terminal', porto: REFERENCE_PORT, compagnie: [], fonte: 'configurazione' });
    else if (e && !e.porto) e.porto = REFERENCE_PORT;
  }
  return locations;
}
export const portsOf = locations => locations.filter(l => l.tipo === 'porto').sort((a, b) => (b.porto === REFERENCE_PORT) - (a.porto === REFERENCE_PORT) || a.nome.localeCompare(b.nome, 'it'));
/** Terminal associati al porto scelto (sul codice `porto`). */
export const terminalsOfPort = (locations, port) => locations.filter(l => TERM.includes(l.tipo) && l.porto === port);
/** Selettore di struttura nel viaggio: terminal del porto scelto (quelli senza porto restano visibili, segnalati, per non perdere strutture esistenti); il porto scelto; altri tipi invariati. */
export const portPredicate = port => l => (l.tipo === 'terminal' ? !l.porto || l.porto === port : l.tipo === 'porto' ? l.porto === port : true);
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
/** Apertura e chiusura del terminal nei giorni senza orario specifico: dal primo intervallo e dall'ultimo; null se non indicati. */
export function hoursOf(loc) {
  const iv = loc?.orari?.['*']; if (!iv?.length) return { apertura: null, chiusura: null };
  return { apertura: hm(iv[0][0]), chiusura: hm(iv.at(-1)[1]) };
}
const pm = s => { const m = /^(\d{2}):(\d{2})$/.exec(s ?? ''); return m && +m[1] <= 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
/** Imposta apertura e chiusura (campi separati). Entrambi vuoti = non disponibile. Un solo campo è un errore: nessun orario dedotto. */
export function setHours(loc, apertura, chiusura) {
  const a = String(apertura ?? '').trim(), c = String(chiusura ?? '').trim();
  if (!a && !c) return loc;
  if (!a || !c) throw new Error('Indica sia l’apertura sia la chiusura del terminal.');
  const x = pm(a), y = pm(c); if (x == null || y == null) throw new Error('Orario non valido: usa HH:MM.');
  if (y <= x) throw new Error('La chiusura deve essere successiva all’apertura.');
  loc.orari = { ...(loc.orari || {}), '*': [[x, y]] }; return loc;
}
