import { shiftDate } from './trips.js';
const pad = n => String(n).padStart(2, '0');
/** Sposta data/ora di un viaggio di `delta` minuti (anche oltre la mezzanotte). */
export function shiftTime(data, ora, delta) {
  const [h, m] = ora.split(':').map(Number), tot = h * 60 + m + delta, d = Math.floor(tot / 1440), r = ((tot % 1440) + 1440) % 1440;
  return { data: d ? shiftDate(data, d) : data, ora: pad(Math.floor(r / 60)) + ':' + pad(r % 60) };
}
/** Pixel trascinati → minuti, arrotondati a `step`. */
export const snapMin = (dx, pxPerMin, step = 30) => Math.round(dx / pxPerMin / step) * step;
/** Finestra oraria (minuti assoluti) che contiene tutti gli intervalli del giorno, arrotondata all'ora, minimo 8 ore. */
export function dayWindow(items, dayStart) {
  const hit = items.filter(i => i.to > dayStart && i.from < dayStart + 1440);
  if (!hit.length) return { a: dayStart + 360, z: dayStart + 1080 };
  let a = Math.floor((Math.max(Math.min(...hit.map(i => i.from)), dayStart) - 30) / 60) * 60, z = Math.ceil((Math.min(Math.max(...hit.map(i => i.to)), dayStart + 1440) + 30) / 60) * 60;
  a = Math.max(a, dayStart); z = Math.min(z, dayStart + 1440);
  if (z - a < 480) { const e = Math.ceil((480 - (z - a)) / 2 / 60) * 60; a = Math.max(dayStart, a - e); z = Math.min(dayStart + 1440, a + 480 > z ? a + 480 : z); }
  return { a, z };
}
/** Valori proposti per un cliente: confermati se provengono dall'anagrafica LTS (stabilimento), suggeriti se dall'ultimo viaggio. */
export function prefill(trips, locations, cliente, nz, operazione) {
  const n = nz(cliente || ''); if (!n) return { values: {}, prov: {} };
  const last = [...trips].reverse().find(t => nz(t.cliente) === n && (!operazione || t.operazione === operazione)), site = locations.find(l => l.cliente && nz(l.cliente) === n), values = {}, prov = {};
  if (last) for (const k of ['compagnia', 'formato', 'tipo', 'ora', 'ritiro', 'destinazione', 'riconsegna']) if (last[k] != null && last[k] !== '') { values[k] = last[k]; prov[k] = 'suggerito'; }
  if (site) { values.destinazione = site.id; prov.destinazione = 'confermato'; }
  return { values, prov, da: last ? last.id : null };
}
/** Accettazioni con cut-off entro `ore` ore (non ancora scaduto). */
export function urgentAcceptances(navi, now, tsOf, ore = 24) {
  return navi.filter(n => { const z = n.cutoff ? tsOf(n.cutoff.slice(0, 10), n.cutoff.slice(11, 16)) : null; return z != null && z >= now && (z - now) / 60 < ore; });
}
/** Autisti disponibili nel giorno (non indisponibili). */
export const driversFree = (drivers, data) => drivers.filter(d => !(d.indisponibile || []).includes(data));
/** Archivio: viaggi completati raggruppati per data, con totali. */
export function archiveGroups(trips, q = '') {
  const s = q.trim().toLowerCase(), L = trips.filter(t => t.esec === 'completato' && (!s || [t.id, t.cliente, t.compagnia, t.booking, t.container].filter(Boolean).join(' ').toLowerCase().includes(s))).sort((a, b) => (b.data + b.ora).localeCompare(a.data + a.ora)), m = new Map();
  for (const t of L) { const g = m.get(t.data) || { data: t.data, trips: [], tot: 0 }; g.trips.push(t); g.tot += +t.valore || 0; m.set(t.data, g); }
  return [...m.values()];
}
/** Compenso del giorno: valore dei viaggi + navetta riconosciuta dal motore (una sola per giorno, mai doppia). */
export function dayEarn(per, valueOf, navs, day, navettaValue) {
  return per.reduce((q, y) => q + (+valueOf(y.id) || 0), 0) + ((navs || []).some(n => n.credited && n.day === day) ? +navettaValue || 0 : 0);
}
