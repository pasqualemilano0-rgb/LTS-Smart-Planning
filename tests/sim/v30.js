import { rng, normalizeTrip, travel } from '../../engine.js';
import { scenarioV24 } from './v24.js';

/** Scenario V3.0: V2.4 + booking/accettazioni, Drop&Hook, semirimorchi, guasti, variazioni nave. Solo test. */
export function scenarioV30(s) {
  const sc = scenarioV24(s), r = rng(s * 31337 + 5), trips = sc.trips;
  for (const t of trips) {
    if (t.id.startsWith('X') || t.id.startsWith('S')) continue;
    if (/^Cliente demo (1|2)$/.test(t.cliente) && t.tipo === 'diretto') t.dh = true;
    if (t.container && sc.byNum[t.container] && r() < 0.4 && sc.env.loc[t.riconsegna]?.porto) {
      const st = Date.parse(t.data + 'T' + t.ora + ':00Z') / 60000, tt = (travel(sc.env, t.ritiro, t.destinazione) ?? 30) + (travel(sc.env, t.destinazione, t.riconsegna) ?? 30) + 90, k = r();
      const a = st + tt - 90 + Math.floor(r() * 300), z = a + (k < 0.15 ? 120 : 360 + Math.floor(r() * 1500));
      t.accettazione = { apertura: new Date(a * 60000).toISOString().slice(0, 16), cutoff: new Date(z * 60000).toISOString().slice(0, 16) }; t.booking = 'BK' + t.id;
    }
  }
  for (const t of trips) { const c = sc.byNum[t.container]; if (!c || t.id.startsWith('X') || r() > 0.2) continue; const st = Date.parse(t.data + 'T' + t.ora + ':00Z') / 60000, d = st + Math.floor((r() - 0.5) * 2880), iso = new Date(d * 60000).toISOString().slice(0, 16); c.stato = 'da_ritirare'; c.dispPrevista = iso; if (r() < 0.5) c.dispConfermata = iso; }
  const nTr = sc.type === 'sovrapposti' || s % 10 === 3 ? 14 : 25;
  const trailers = Array.from({ length: nTr }, (_, i) => ({ id: 'SR' + (i + 1), formati: i % 5 === 4 ? ['40', '40HC', '45'] : [], guasto: r() < 0.04 }));
  const drivers = sc.drivers.map((d, i) => (r() < 0.03 ? { ...d, indisponibile: ['2026-12-21'] } : d));
  return { ...sc, drivers, trailers, variazione: s % 5 === 1 };
}
export function shiftWindows(trips, minutes) { return trips.map(t => (t.accettazione ? { ...t, accettazione: { apertura: new Date(Date.parse(t.accettazione.apertura + ':00Z') + minutes * 60000).toISOString().slice(0, 16), cutoff: new Date(Date.parse(t.accettazione.cutoff + ':00Z') - 0 + minutes * 60000).toISOString().slice(0, 16) } } : t)); }
