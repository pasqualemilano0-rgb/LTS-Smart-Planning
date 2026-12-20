/** Porto di riferimento e terminal associati. Nessun orario predefinito: dato assente = non disponibile. */
import { key } from './real.js';
export const REFERENCE_PORT = 'NA';
/** Terminal del Porto di Napoli noti. Gli orari (apertura/chiusura) si inseriscono per terminal da fonte consultata. */
export const NAPLES_TERMINALS = Object.freeze([{ id: 'T-CONATECO', nome: 'CONATECO' }, { id: 'T-TFG', nome: 'TFG' }]);
const TERM = ['terminal', 'terminal_esterno'];
/** Aggiunge (se mancano) CONATECO e TFG associati a NA. Non duplica né modifica strutture già presenti, anche se importate o manuali. */
export function seedPorts(locations, gone = new Set()) {
  const has = n => locations.find(l => TERM.includes(l.tipo) && key(l.nome) === key(n));
  for (const t of NAPLES_TERMINALS) {
    if (gone.has(key(t.nome))) continue;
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
  return { apertura: hm(iv[0][0]), chiusura: hmIn(iv.at(-1)[1]) };
}
/** Valore per <input type=time>: la chiusura a mezzanotte (24:00) si mostra come 00:00. */
const hmIn = m => hm(m % 1440);
const pm = s => { const m = /^(\d{2}):(\d{2})$/.exec(s ?? ''); return m && +m[1] <= 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
/** Imposta apertura e chiusura (campi separati). Entrambi vuoti = non disponibile. Un solo campo è un errore: nessun orario dedotto. */
export function setHours(loc, apertura, chiusura) {
  const a = String(apertura ?? '').trim(), c = String(chiusura ?? '').trim();
  if (!a && !c) return loc;
  if (!a || !c) throw new Error('Indica sia l’apertura sia la chiusura del terminal.');
  const x = pm(a); let y = pm(c); if (x == null || y == null) throw new Error('Orario non valido: usa HH:MM.');
  if (y === 0) y = 1440; /* chiusura a mezzanotte: il campo orario non esprime 24:00 */
  if (y <= x) throw new Error('La chiusura deve essere successiva all’apertura.');
  loc.orari = { ...(loc.orari || {}), '*': [[x, y]] }; return loc;
}
/** Lato vuoti del percorso (IMPORT riconsegna, EXPORT ritiro): solo i terminal vuoti salvati; finché non ne esiste nessuno, elenco invariato (nessuna perdita di funzioni). Il lato pieni resta invariato. */
export const sideKinds = (kinds, locations) => (kinds.includes('deposito') && locations.some(l => ['deposito', 'terminal_esterno'].includes(l.tipo)) ? ['deposito', 'terminal_esterno'] : kinds);
/** Il filtro per porto serve solo se i terminal appartengono ad almeno due porti. */
export const portFilterActive = locations => new Set(locations.filter(l => TERM.includes(l.tipo) && l.porto).map(l => l.porto)).size > 1;
/** Sezioni della schermata: PORTI = container pieni (terminal), TERMINAL = container vuoti (depositi). */
export const SECTIONS = Object.freeze({ pieni: { tipi: ['terminal'], nuovo: 'terminal' }, vuoti: { tipi: ['deposito', 'terminal_esterno'], nuovo: 'deposito' } });
export const sectionOf = (locations, kind) => locations.filter(l => SECTIONS[kind].tipi.includes(l.tipo)).sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
/** Identificativo mai già in uso (anche da strutture omonime di altra sezione): suffisso -2, -3… */
export function uniqueId(locations, base) { const used = new Set(locations.map(l => l.id)); let id = base, n = 2; while (used.has(id)) id = base + '-' + n++; return id; }
/** Dopo applyMemory (che unisce per nome): ripristina strutture omonime di sezioni diverse. Una voce di memoria con id assente si aggiunge; con id presente ma tipo diverso sostituisce la voce fusa. Le eliminate non tornano. */
export function restoreHomonyms(locations, catalog, before = []) {
  const ids = new Set((catalog ?? []).map(e => e?.id));
  for (const e of catalog ?? []) {
    if (!e?.id || e.eliminata || !['terminal', 'terminal_esterno', 'deposito', 'porto'].includes(e.tipo)) continue;
    const i = locations.findIndex(l => l.id === e.id);
    if (i < 0) locations.push(e); else if (locations[i].tipo !== e.tipo) locations[i] = e;
  }
  /* strutture note prima dell'unione (es. TFG di serie) sovrascritte da un'omonima di altra sezione */
  for (const b of before) { if (ids.has(b.id)) continue; const i = locations.findIndex(l => l.id === b.id); if (i >= 0 && locations[i].tipo !== b.tipo) locations[i] = b; }
  return locations;
}
/** Salva (nuova o modifica) una struttura con soli nome e orari. Orari vuoti = non disponibili. Un solo orario = errore. */
export function buildStructure(locations, kind, { id, nome, apertura, chiusura }) {
  const n = String(nome ?? '').trim(); if (!n) throw new Error('Nome obbligatorio.');
  const old = id ? locations.find(l => l.id === id) : null;
  if (locations.some(l => l !== old && SECTIONS[kind].tipi.includes(l.tipo) && key(l.nome) === key(n))) throw new Error('Struttura già presente.');
  const base = old ? { ...old, orari: old.orari ? { ...old.orari } : undefined } : { id: uniqueId(locations, NAPLES_TERMINALS.find(t => key(t.nome) === key(n))?.id || 'S-' + key(n).replace(/[^A-Z0-9]+/g, '-')), tipo: SECTIONS[kind].nuovo, porto: kind === 'pieni' ? REFERENCE_PORT : null, compagnie: [] };
  const l = { ...base, nome: n }; delete l.eliminata;
  const h0 = hoursOf(old), same = old?.orari?.['*'] && String(apertura ?? '').trim() === h0.apertura && String(chiusura ?? '').trim() === h0.chiusura;
  if (same) { /* orari invariati: pause e orari per giorno restano */ } else if (!String(apertura ?? '').trim() && !String(chiusura ?? '').trim()) { if (l.orari) { delete l.orari['*']; if (!Object.keys(l.orari).length) delete l.orari; } } else setHours(l, apertura, chiusura);
  if (!l.orari) delete l.orari; return l;
}
/** Una struttura usata in viaggi non si elimina: i dati restano. */
/** Testo orari per l'elenco: tutte le fasce del giorno predefinito; se solo orari per giorno, lo segnala; altrimenti non indicati. */
export function hoursText(loc) {
  const iv = loc?.orari?.['*']; if (iv?.length) return iv.map(([a, b]) => hm(a) + ' – ' + hm(b)).join(', ');
  return loc?.orari && Object.keys(loc.orari).length ? 'orari per giorno (avanzate)' : 'orari non indicati';
}
export const usageOf = (trips, id) => trips.filter(t => [t.ritiro, t.destinazione, t.riconsegna].includes(id)).length;
/** Rimuove dall'elenco le strutture eliminate (marcate `eliminata` nella memoria) e restituisce le chiavi da non rigenerare. */
export function purgeDeleted(locations) {
  const gone = new Set(); for (let i = locations.length - 1; i >= 0; i--) if (locations[i].eliminata) { gone.add(key(locations[i].nome)); locations.splice(i, 1); }
  return gone;
}
