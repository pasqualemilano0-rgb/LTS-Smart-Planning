/** Ponte tra la memoria cloud (conteggi aggregati) e il motore di apprendimento. Solo frequenze: nessun tempo viene dedotto dalle date dei viaggi. */
import { reliability, MIN_N } from './learn48.js';
const norm = v => String(v ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleUpperCase('it-IT');
const NV = 'non valutabile';
/** Comune di una sede: dall'anagrafica (id sede → comune); se la sede è citata per nome ("Cliente — Comune") solo il suffisso esatto, mai una sottostringa. */
const cityOf = (sito, byId) => { const id = String(sito ?? ''); if (byId.has(id)) return byId.get(id); const i = id.lastIndexOf(' — '); return i >= 0 ? norm(id.slice(i + 3)) : null; };
/** Per ogni comune cloud: affidabilità della frequenza e permanenza reale, misurata solo da osservazioni locali reali valide della stessa sede (id → comune) con almeno MIN_N misure. */
export function cloudCoverage(mem, cloudRows, locations = []) {
  const byId = new Map((locations ?? []).filter(l => l?.id && l.citta).map(l => [String(l.id), norm(l.citta)]));
  const dwell = (mem?.live?.('permanenza') ?? []).filter(o => o.origine === 'reale' && Number.isFinite(o.min) && o.min > 0).map(o => ({ city: cityOf(o.sito, byId), min: o.min }));
  return (cloudRows ?? []).filter(r => r && typeof r.city === 'string' && Number.isSafeInteger(r.trips) && Number.isSafeInteger(r.days)).map(r => {
    const city = norm(r.city), mins = dwell.filter(o => o.city === city).map(o => o.min).sort((a, b) => a - b);
    return { city: r.city, trips: r.trips, days: r.days, frequenza: reliability(r.trips), misure: mins.length, permanenzaMediana: mins.length >= MIN_N ? mins[Math.floor((mins.length - 1) / 2)] : NV, daRaccogliere: mins.length < MIN_N };
  }).sort((a, b) => b.trips - a.trips || a.city.localeCompare(b.city, 'it'));
}
