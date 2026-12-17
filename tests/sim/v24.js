import { rng, normalizeTrip } from '../../engine.js';
import { scenario } from './simulation.js';
import { iso6346Check } from '../../containers.js';

const mkNum = (i, s) => { const b = 'CSQU' + String(100000 + ((i * 7919 + s * 104729) % 899999)); return b + iso6346Check(b); };
export const NOW0 = Date.parse('2026-12-21T00:00:00Z') / 60000;
/** Scenario V2.1 arricchito: container, finestre, coppie Street Turn (autorizzate solo in parte), scadenze. */
export function scenarioV24(s) {
  const sc = scenario(s), r = rng(s * 7727 + 3), byNum = {}, carrAuth = {};
  const trips = sc.trips.map(t => ({ ...t })), chains = trips.filter(t => t.tipo === 'diretto' && sc.env.loc[t.ritiro]?.porto && sc.env.loc[t.destinazione]?.tipo === 'cliente' && !t.id.startsWith('X') && !t.id.startsWith('S'));
  for (let i = 0; i < chains.length; i++) { const t = chains[i]; if (r() < 0.55) {
    const n = mkNum(i, s), imp = r() < 0.6, auth = r() < 0.5, dl = NOW0 + (r() < 0.3 ? Math.floor(r() * 2880) : 2880 + Math.floor(r() * 14400));
    const dt = new Date(dl * 60000).toISOString().slice(0, 16);
    t.container = n; byNum[n] = { numero: n, compagnia: t.compagnia, formato: t.formato, direzione: imp ? 'import' : 'export', pienoVuoto: imp ? 'pieno' : 'vuoto', stato: 'in_terminal', posizione: t.ritiro, scadenzaRiconsegna: dt, penaleGiornaliera: r() < 0.7 ? 40 + Math.floor(r() * 80) : null, streetTurn: imp && auth ? { autorizzato: true, riferimento: 'RIF-' + n } : undefined };
  } }
  // coppie street turn costruite: stessa compagnia/formato tra un import autorizzato e un export vuoto, orari compatibili
  const imps = trips.filter(t => byNum[t.container]?.direzione === 'import'), exps = trips.filter(t => byNum[t.container]?.direzione === 'export');
  for (let i = 0; i < Math.min(imps.length, exps.length) && i < 6; i++) { const a = imps[i], b = exps[i]; b.compagnia = a.compagnia; b.formato = a.formato; byNum[b.container].compagnia = a.compagnia; byNum[b.container].formato = a.formato; b.data = a.data; b.ora = a.ora; }
  for (const t of trips) if (!t.container || t.id.startsWith('X')) continue; else if (r() < 0.35) { const a = Date.parse(t.data + 'T' + t.ora + ':00Z') / 60000; t.finestra = { da: new Date((a - 120) * 60000).toISOString().slice(0, 16), a: new Date((a + (r() < 0.5 ? 480 : 1560)) * 60000).toISOString().slice(0, 16) }; }
  return { ...sc, trips, byNum, now: NOW0 };
}
export { normalizeTrip };
