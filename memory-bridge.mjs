/** Ponte tra la memoria cloud (conteggi aggregati) e il motore di apprendimento. Solo frequenze: nessun tempo viene dedotto dalle date dei viaggi. */
import { reliability, MIN_N } from './learn48.js';
const norm = v => String(v ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleUpperCase('it-IT');
const NV = 'non valutabile';
/** Per ogni località cloud: affidabilità della frequenza (soglia del motore) e permanenza reale misurata solo se ≥ MIN_N osservazioni locali. */
export function cloudCoverage(mem, cloudRows) {
  const dwell = (mem?.live?.('permanenza') ?? []).filter(o => o.origine === 'reale');
  return (cloudRows ?? []).filter(r => r && typeof r.city === 'string' && Number.isSafeInteger(r.trips) && Number.isSafeInteger(r.days)).map(r => {
    const city = norm(r.city), own = dwell.filter(o => norm(o.sito).includes(city) && city.length > 2), mins = own.map(o => o.min).sort((a, b) => a - b);
    return { city: r.city, trips: r.trips, days: r.days, frequenza: reliability(r.trips), misure: own.length, permanenzaMediana: own.length >= MIN_N ? mins[Math.floor((mins.length - 1) / 2)] : NV, daRaccogliere: own.length < MIN_N };
  }).sort((a, b) => b.trips - a.trips || a.city.localeCompare(b.city, 'it'));
}
