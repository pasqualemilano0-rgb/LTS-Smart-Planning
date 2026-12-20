/** Orari operativi dei terminal da fonte strutturata (es. CONATECO). Nessun valore presunto: dato assente = non verificabile. */
import { parseIntervals } from './terminals.js';
import { key } from './real.js';
export const SOURCE_URL = 'https://www.conateco.it/news/orari-terminal/';
export const POLICY = Object.freeze({ minIntervalMs: 24 * 3600e3, backoffBaseMs: 15 * 60e3, backoffMaxMs: 24 * 3600e3, maxBytes: 512 * 1024, concurrency: 1 });
const DAYS = ['0', '1', '2', '3', '4', '5', '6', '*'];
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const mins = s => { const m = /^(\d{2}):(\d{2})$/.exec(s ?? ''); return m && +m[1] <= 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };

/** Documento atteso: { source:{url,acquiredAt}, terminals:[{name, hours:{'*'|'0'..'6':'HH:MM-HH:MM, …'}, closedOnHolidays?, lastEntry?, closures?:[{date,from?,to?,reason?}], extraordinary?:[{date,hours}]}] } */
export function validateTerminalHours(doc) {
  const errors = [], out = [];
  if (!doc || typeof doc !== 'object') return { ok: false, errors: ['Documento non valido.'], terminals: [] };
  if (!isDate(String(doc.source?.acquiredAt ?? '').slice(0, 10))) errors.push('Data di acquisizione mancante.');
  if (!String(doc.source?.url ?? '').startsWith('https://')) errors.push('Fonte mancante o non HTTPS.');
  for (const t of Array.isArray(doc.terminals) ? doc.terminals : []) {
    const name = String(t?.name ?? '').trim(); if (!name) { errors.push('Terminal senza nome.'); continue; }
    try {
      const orari = {};
      for (const [d, v] of Object.entries(t.hours ?? {})) { if (!DAYS.includes(d)) throw new Error('giorno non valido ' + d); orari[d] = parseIntervals(v); }
      if (!Object.keys(orari).length) throw new Error('nessun orario indicato');
      const chiusure = (t.closures ?? []).map(c => { if (!isDate(c.date)) throw new Error('data di chiusura non valida'); const da = c.from == null ? null : mins(c.from), a = c.to == null ? null : mins(c.to); if ((c.from != null && da == null) || (c.to != null && a == null)) throw new Error('orario di chiusura non valido'); return { data: c.date, da, a, motivo: String(c.reason ?? '') }; });
      const straordinarie = (t.extraordinary ?? []).map(x => { if (!isDate(x.date)) throw new Error('data straordinaria non valida'); return { data: x.date, intervalli: parseIntervals(x.hours) }; });
      const rec = { name, orari, chiusure, straordinarie };
      if (typeof t.closedOnHolidays === 'boolean') rec.chiusoFestivi = t.closedOnHolidays;
      if (t.lastEntry != null) { const li = mins(t.lastEntry); if (li == null) throw new Error('ultimo ingresso non valido'); rec.ultimoIngresso = { '*': li }; }
      out.push(rec);
    } catch (e) { errors.push(name + ': ' + e.message); }
  }
  if (!out.length && !errors.length) errors.push('Nessun terminal.');
  return { ok: !errors.length, errors, terminals: out };
}
/** Applica gli orari alle strutture con lo stesso nome. Orari inseriti a mano mai sovrascritti. */
export function applyTerminalHours(locations, doc, { overwriteManual = false } = {}) {
  const v = validateTerminalHours(doc), report = { applied: [], skippedManual: [], unmatched: [], errors: v.errors };
  if (!v.terminals.length || !isDate(String(doc.source?.acquiredAt).slice(0, 10))) return report;
  for (const t of v.terminals) {
    const l = locations.find(x => ['porto', 'terminal', 'terminal_esterno', 'deposito'].includes(x.tipo) && key(x.nome) === key(t.name));
    if (!l) { report.unmatched.push(t.name); continue; }
    if (l.orari && l.fonteOrari !== 'conateco' && !overwriteManual) { report.skippedManual.push(l.nome); continue; }
    const { name, ...h } = t; Object.assign(l, h, { fonteOrari: 'conateco', orariAcquisiti: String(doc.source.acquiredAt).slice(0, 10), fonteUrl: doc.source.url });
    report.applied.push(l.nome);
  }
  return report;
}
/** Limiti della fonte: una richiesta alla volta, almeno 24 h tra letture riuscite, backoff esponenziale su errore/429, mai prima di Retry-After. */
export function nextAllowedFetch({ lastOk = null, lastFailAt = 0, failures = 0, retryAfterUntil = 0 } = {}) {
  const back = failures ? Math.min(POLICY.backoffMaxMs, POLICY.backoffBaseMs * 2 ** (failures - 1)) : 0;
  return Math.max(lastOk == null ? 0 : lastOk + POLICY.minIntervalMs, failures ? lastFailAt + back : 0, retryAfterUntil);
}
export const canFetch = (state, now = Date.now()) => nextAllowedFetch(state) <= now;
/** Orari scaduti o assenti: avviso «non verificabile» (la fonte può cambiare senza preavviso). */
export const hoursStale = (loc, today, maxDays = 14) => !loc.orari || loc.fonteOrari !== 'conateco' || (Date.parse(today) - Date.parse(loc.orariAcquisiti)) / 864e5 > maxDays;
