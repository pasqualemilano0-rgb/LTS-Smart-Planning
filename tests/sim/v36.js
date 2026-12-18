import { rng } from '../../engine.js';
import { scenarioV30 } from './v30.js';
/** Scenario V3.6: V3.0 arricchito con clienti nominati (De Matteis, Prior, ACTION, Mondo Convenienza), idoneità container, congestione terminal e verità di campo per IMPORT/EXPORT. Solo test. */
export function scenarioV36(s) {
  const sc = scenarioV30(s), r = rng(s * 2654435761 % 2147483647 + 11), names = { 'Cliente demo 1': 'De Matteis', 'Cliente demo 2': 'Prior', 'Cliente demo 3': 'ACTION', 'Cliente demo 4': 'Mondo Convenienza' };
  const trips = sc.trips.map(t => ({ ...t, cliente: names[t.cliente] || t.cliente }));
  for (const c of Object.values(sc.byNum)) if (r() < 0.75) c.condizioni = 'idoneo';
  const cfg = sc.cfg;
  const truth = { dwell: { ACTION: 150 + Math.floor(r() * 90), 'Mondo Convenienza': 140 + Math.floor(r() * 100) }, imp: 1.15 + r() * 0.25, exp: 0.9 + r() * 0.1, term: 20 + Math.floor(r() * 60) };
  return { ...sc, trips, cfg, truth };
}
