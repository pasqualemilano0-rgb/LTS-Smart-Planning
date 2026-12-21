/** V5.3 — sostituzioni temporanee di mezzo/semirimorchio, protezione dei riferimenti storici, compensi maturati/programmati/stimati. */
export const TIPI = ['mezzo', 'semirimorchio'];
const iso = s => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !Number.isNaN(Date.parse(s));
export const attiva = (s, data) => s.dal <= data && data <= s.al;
export function valida(input, drivers, esistenti = [], { editId = null } = {}) {
  const s = { id: editId ?? 'S' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), autista: input.autista, tipo: input.tipo, dal: input.dal, al: input.al, valore: input.tipo === 'mezzo' ? String(input.valore ?? '').trim().toUpperCase().replace(/\s+/g, '') : input.valore === 'si' || input.valore === true ? 'si' : 'no' };
  if (!drivers.some(d => d.id === s.autista)) return { error: 'Autista non valido.' };
  if (!TIPI.includes(s.tipo)) return { error: 'Tipo non valido.' };
  if (!iso(s.dal) || !iso(s.al)) return { error: 'Indica data di inizio e di fine (sostituzione temporanea).' };
  if (s.al < s.dal) return { error: 'La fine precede l’inizio.' };
  if (s.tipo === 'mezzo' && !/^[A-Z0-9]{5,10}$/.test(s.valore)) return { error: 'Targa non valida.' };
  if (existentiSovr(esistenti.filter(x => x.id !== editId), s)) return { error: 'Esiste già una sostituzione dello stesso tipo nello stesso periodo.' };
  if (s.tipo === 'mezzo') { const altro = drivers.find(d => d.id !== s.autista && String(d.targa ?? '').toUpperCase().replace(/\s+/g, '') === s.valore); if (altro) return { error: 'Targa già assegnata a ' + altro.nome + '.' }; const o = esistenti.find(x => x.id !== editId && x.tipo === 'mezzo' && x.valore === s.valore && x.autista !== s.autista && x.dal <= s.al && s.dal <= x.al); if (o) return { error: 'Targa già usata da un’altra sostituzione nello stesso periodo.' }; }
  return { ok: s };
}
const existentiSovr = (lista, s) => lista.some(x => x.autista === s.autista && x.tipo === s.tipo && x.dal <= s.al && s.dal <= x.al);
/** Autisti con mezzo/semirimorchio effettivi alla data; l'anagrafica non viene modificata. */
export const effettivi = (drivers, sost = [], data) => drivers.map(d => { const o = { ...d }; for (const s of sost) if (s.autista === d.id && attiva(s, data)) { if (s.tipo === 'mezzo') { o.targa = s.valore; o.targaSostituita = true; } else { o.semirimorchio = s.valore === 'si'; o.semirimorchioSostituito = true; } } return o; });
/** Sostituzioni che iniziano o finiscono dentro la finestra di pianificazione: la regola vale per la data di riferimento. */
export const parziali = (sost = [], da, a) => sost.filter(s => s.dal <= a && da <= s.al && (s.dal > da || s.al < a));
export const riferimenti = (id, trips = [], assign = {}) => trips.filter(t => t.autista === id || (assign[t.id] === id && t.esec === 'completato')).length;
/** Se l'autista ha viaggi storici non si cancella l'identità: resta una traccia con il nome per i riferimenti. */
export const dismessi = cat => (cat ?? []).filter(e => e.eliminato && e.nome).map(e => ({ id: e.id, nome: e.nome }));
export const nomeAut = (id, drivers, cat) => drivers.find(d => d.id === id)?.nome ?? dismessi(cat).find(d => d.id === id)?.nome ?? id;

/** Compensi: maturato (viaggi completati), programmato (piano non confermato come eseguito), stimato (solo se esiste media reale e giornate residue). */
export function compensi(e, piano, giorniPianificati = 0) {
  const programmato = piano ?? 0, base = e.maturato + programmato, residue = Math.max(0, (e.giornateDisponibili ?? 0) - giorniPianificati);
  const stimato = e.mediaGiornaliera != null && e.giornateLavorate >= 3 ? +(base + residue * e.mediaGiornaliera).toFixed(2) : null;
  return { id: e.id, nome: e.nome, maturato: e.maturato, programmato: +programmato.toFixed(2), stimato, stimaStato: stimato == null ? 'non stimabile (dati insufficienti)' : 'stima da media reale', senzaTariffa: e.senzaTariffa ?? 0 };
}
