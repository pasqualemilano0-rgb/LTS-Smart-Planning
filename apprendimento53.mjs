/** V5.3 — Memoria logistica per compagnia e statistiche robuste. Solo dati confermati; mediane, percentili, margini d'errore. Nessun dato riservato, nessuna API esterna. */
export const RUOLI = ['ritiro_vuoto', 'riconsegna_vuoto', 'ritiro_pieno', 'consegna_pieno'];
export const RUOLO_LAB = { ritiro_vuoto: 'Ritiro vuoto (terminal)', riconsegna_vuoto: 'Riconsegna vuoto (terminal)', ritiro_pieno: 'Ritiro pieno (porto)', consegna_pieno: 'Consegna pieno (porto)' };
const MAXID = 120, DAY = 864e5, nz = s => String(s ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
const MIN_N = 3;
export const key = (azienda, ruolo, struttura) => `CMP:${nz(azienda)}|${ruolo}|${struttura}`;
export const peso = (data, now, emivita = 60) => { const g = Math.max(0, (now - new Date(data).getTime()) / DAY); return Math.pow(0.5, g / emivita); };
export const affidabilita = n => n >= 8 ? 'alta' : n >= 4 ? 'media' : n >= MIN_N ? 'bassa' : 'insufficiente';

/** Registra un'operazione CONFERMATA. Idempotente per opId; i suggerimenti del sistema non vanno mai passati qui. */
export function registra(e, { azienda, ruolo, struttura, data, opId }) {
  if (!azienda || !RUOLI.includes(ruolo) || !struttura || !opId || !data || Number.isNaN(new Date(data).getTime())) return null;
  const cur = e && !e.eliminato ? e : { k: key(azienda, ruolo, struttura), azienda: nz(azienda), ruolo, struttura, ops: [] };
  if (cur.ops.some(o => o.id === opId)) return cur;
  return { ...cur, ops: [...cur.ops, { id: opId, d: new Date(data).toISOString() }].sort((a, b) => a.d.localeCompare(b.d)).slice(-MAXID) };
}
/** Correzione o annullamento di un'operazione già registrata. */
export const annulla = (e, opId) => e && e.ops.some(o => o.id === opId) ? { ...e, ops: e.ops.filter(o => o.id !== opId) } : e;

/** Strutture più probabili per azienda e ruolo, con peso temporale. È una probabilità statistica, non disponibilità reale. */
export const EMIVITA = 21;
export function classifica(entries, azienda, ruolo, now = Date.now(), emivita = EMIVITA) {
  const rows = entries.filter(e => e.azienda === nz(azienda) && e.ruolo === ruolo && e.ops?.length).map(e => {
    const ps = e.ops.map(o => peso(o.d, now, emivita)), w = ps.reduce((a, b) => a + b, 0);
    return { struttura: e.struttura, n: e.ops.length, confermati: e.ops.length, ultima: e.ops[e.ops.length - 1].d, pesato: w, affidabilita: affidabilita(e.ops.length) };
  });
  const tot = rows.reduce((a, r) => a + r.pesato, 0) || 1;
  return rows.map(r => ({ ...r, quota: +(r.pesato / tot).toFixed(3), frequenza: +(r.n / (rows.reduce((a, x) => a + x.n, 0) || 1)).toFixed(3) })).sort((a, b) => b.quota - a.quota || b.n - a.n);
}
export const suggerimenti = (entries, azienda, now) => Object.fromEntries(RUOLI.map(r => [r, classifica(entries, azienda, r, now).filter(x => x.affidabilita !== 'insufficiente').slice(0, 3)]));

/* ——— statistiche robuste ——— */
const q = (s, p) => { if (!s.length) return null; const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
/** Mediana, percentili, margine d'errore; esclude i valori anomali (> 3 MAD scalati) senza cancellarli. */
export function stat(valori) {
  const v = valori.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return { n: 0, stato: 'mancante' };
  const med = q(v, .5), mad = q(v.map(x => Math.abs(x - med)).sort((a, b) => a - b), .5) * 1.4826;
  const ok = mad > 0 ? v.filter(x => Math.abs(x - med) <= 3 * mad) : v, m2 = q(ok, .5);
  return { n: ok.length, scartati: v.length - ok.length, mediana: m2, p25: q(ok, .25), p75: q(ok, .75), p90: q(ok, .9), margine: +(((q(ok, .9) - q(ok, .1)) / 2) || 0).toFixed(2), affidabilita: affidabilita(ok.length), stato: ok.length >= MIN_N ? 'confermato' : 'stimato' };
}
/** Misure con id: duplicati ignorati, correzioni sostituiscono, annullate escluse. L'attesa non è mai riposo. */
export const GRANDEZZE = ['viaggio_min', 'carico_min', 'scarico_min', 'attesa_min', 'compenso_scost'];
export function misura(e, grandezza, chiave, { id, v, d }) {
  if (!GRANDEZZE.includes(grandezza) || !id || !Number.isFinite(v)) return null;
  const cur = e && !e.eliminato ? e : { k: `APP:${grandezza}|${chiave}`, grandezza, chiave, riposo: false, vals: [] };
  const vals = cur.vals.filter(x => x.id !== id).concat({ id, v, d: new Date(d ?? 0).toISOString() }).sort((a, b) => a.d.localeCompare(b.d)).slice(-200);
  return { ...cur, riposo: false, vals };
}
export const annullaMisura = (e, id) => e ? { ...e, vals: e.vals.filter(x => x.id !== id) } : e;
export const stima = e => e ? { ...stat(e.vals.map(x => x.v)), riposo: false } : { n: 0, stato: 'mancante' };
export const eRiposo = () => false;
/** Errore tra previsto e reale di un piano precedente: solo da viaggi confermati. */
export const errorePiano = (previsto, reale) => Number.isFinite(previsto) && Number.isFinite(reale) ? { assoluto: +(reale - previsto).toFixed(2), relativo: previsto ? +((reale - previsto) / previsto).toFixed(3) : null } : null;

/* ——— Predisposizione per l'apprendimento permanente lato server (V5.1): NON attiva, nessuna chiamata di rete, nessun Cron. ——— */
export const SERVER_ATTIVO = false;
export const SCHEMA_SYNC = 'lts-sp-apprendimento-1';
/** Payload aggregato e minimale (solo identificativi, conteggi e date): niente nomi di persone, nessuna credenziale. */
export const esporta = entries => ({ schema: SCHEMA_SYNC, righe: entries.filter(e => e.ops?.length).map(e => ({ k: e.k, azienda: e.azienda, ruolo: e.ruolo, struttura: e.struttura, ops: e.ops.map(o => ({ id: o.id, d: o.d })) })) });
/** Unione idempotente per id operazione: importare due volte lo stesso payload non cambia nulla; l'ordine non conta. */
export function importa(entries, payload) {
  if (payload?.schema !== SCHEMA_SYNC || !Array.isArray(payload.righe)) throw new Error('Payload di apprendimento non valido.');
  const m = new Map(entries.map(e => [e.k, e]));
  for (const r of payload.righe) {
    if (!r?.k || !RUOLI.includes(r.ruolo) || !Array.isArray(r.ops)) continue;
    let cur = m.get(r.k);
    for (const o of r.ops) cur = registra(cur, { azienda: r.azienda, ruolo: r.ruolo, struttura: r.struttura, data: o.d, opId: o.id }) ?? cur;
    if (cur) m.set(r.k, cur);
  }
  return [...m.values()];
}
