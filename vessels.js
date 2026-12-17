const norm = s => String(s ?? '').normalize('NFC').toLocaleUpperCase('it-IT').replace(/[^A-Z0-9]+/g, ' ').trim();
export const isoOf = s => { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(s ?? '').trim()); return m ? m[1] + 'T' + m[2] : null; };
const ts = i => (i ? Math.floor(Date.parse(i + ':00Z') / 60000) : null);
export const STALE_H = 12;
/** Candidati nave per compagnia (e terminal facoltativo) dalle righe Porti LTS (sola lettura). Mai un'associazione automatica sul numero di booking: le righe non contengono il booking. */
export function candidates(righe, { compagnia, terminal = '' }, now, fetchedAt = null) {
  const key = norm(compagnia), out = [];
  for (const [term, rows] of Object.entries(righe || {})) {
    if (terminal && term !== terminal) continue;
    for (const r of rows) { if (!r.nave || !key || !(norm(r.compagnia).includes(key) || key.includes(norm(r.compagnia)) && norm(r.compagnia))) continue;
      const a = isoOf(r.apertura), z = isoOf(r.chiusura), stale = fetchedAt != null && now - fetchedAt > STALE_H * 60;
      out.push({ nave: r.nave, compagnia: r.compagnia, terminal: term, apertura: a, cutoff: z, deposito: r.deposito || '', aggiornato: fetchedAt, stato: stale ? 'non aggiornato' : a || z ? 'dati disponibili' : 'non disponibile', chiusa: z != null && ts(z) < now, aperta: a != null && ts(a) <= now && (z == null || ts(z) >= now) });
    }
  }
  return out.sort((x, y) => (x.cutoff || 'Z').localeCompare(y.cutoff || 'Z'));
}
/** Collegamento booking-nave: confermato solo dalla scelta dell'amministratore; "stimato" se unico candidato non scelto. */
export function link(booking, cands, chosen = null) {
  if (chosen) return { booking, ...chosen, stato: 'confermato' };
  if (cands.length === 1) return { booking, ...cands[0], stato: 'stimato', nota: 'unico candidato per compagnia: da confermare' };
  return { booking, stato: cands.length ? 'ambiguo' : 'non disponibile', candidati: cands.length };
}
export const windowOfLink = l => (l && (l.stato === 'confermato' || l.stato === 'stimato') && (l.apertura || l.cutoff) ? { apertura: l.apertura || undefined, cutoff: l.cutoff || undefined } : null);
/** Variazioni tra due letture della stessa nave (cut-off/apertura/terminal). */
export function changes(prev, next) { const c = []; if (!prev || !next) return c; for (const k of ['apertura', 'cutoff', 'terminal']) if ((prev[k] || null) !== (next[k] || null)) c.push({ campo: k, da: prev[k] || null, a: next[k] || null }); return c; }
/** Rischio mancata partenza: cut-off superato/imminente e viaggio non assegnato o a fine oltre il cut-off. */
export function departureRisk(win, now, plannedArrival = null) {
  const z = win?.cutoff ? ts(win.cutoff) : null; if (z == null) return { level: 'ignoto', why: 'cut-off non disponibile' };
  if (plannedArrival != null && plannedArrival > z) return { level: 'bad', why: 'consegna pianificata oltre il cut-off' };
  if (now > z) return { level: 'bad', why: 'cut-off già scaduto' };
  if (plannedArrival == null) return { level: z - now < 720 ? 'bad' : z - now < 2880 ? 'warn' : 'ok', why: 'viaggio non assegnato, cut-off tra ' + Math.round((z - now) / 60) + ' h' };
  return { level: z - plannedArrival < 120 ? 'warn' : 'ok', why: 'margine sul cut-off ' + Math.round((z - plannedArrival) / 60 * 10) / 10 + ' h' };
}
