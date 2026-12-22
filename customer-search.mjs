/** Ricerca clienti e sedi con tariffe ufficiali LTS (sola lettura). Nessuna tariffa presunta: assente = null. */
import { normKey, tripValue } from './lts-adapter.mjs';
import { sedeAttiva } from './clienti65.mjs';
const fold = s => normKey(s).normalize('NFD').replace(/\p{M}/gu, '');
/** Clienti con sedi e tariffa associata, ordinati per pertinenza (prefisso, poi parola, poi sottostringa). */
export function searchCustomers(locations, idx, query = '', limit = 20) {
  const q = fold(query), by = new Map();
  for (const l of locations) {
    if (l.tipo !== 'cliente' || !l.cliente || !sedeAttiva(l)) continue;
    const k = fold(l.cliente), c = by.get(k) ?? { cliente: l.cliente, sedi: [] };
    c.sedi.push({ id: l.id, nome: l.nome, citta: l.citta || '', tariffa: idx ? tripValue(idx, { client: l.cliente, city: l.citta }) : null });
    by.set(k, c);
  }
  const rank = c => { const k = fold(c.cliente); return !q ? 3 : k.startsWith(q) ? 0 : k.split(' ').some(w => w.startsWith(q)) ? 1 : k.includes(q) || c.sedi.some(s => fold(s.citta).includes(q)) ? 2 : null; };
  return [...by.values()].map(c => ({ ...c, r: rank(c) })).filter(c => c.r !== null).sort((a, b) => a.r - b.r || a.cliente.localeCompare(b.cliente, 'it')).slice(0, limit).map(({ r, ...c }) => c);
}
/** Tariffa di una sede scelta: associazione automatica, null se non presente in LTS. */
export const siteTariff = (loc, idx) => (loc?.cliente && idx ? tripValue(idx, { client: loc.cliente, city: loc.citta }) : null);
