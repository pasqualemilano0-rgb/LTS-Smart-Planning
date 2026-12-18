import { makeEnv, rng, DEFAULTS, normalizeTrip, validateTrip } from '../engine.js';
import { runStrategies } from '../optimizer.js';
import { roleProblems, findCombos } from '../flow.js';
import { verify3 } from './verify3.mjs';
const N = +process.argv[2] || 200, t0 = Date.now(), fails = [];
let trips = 0, assigned = 0, blocked = 0, combos = 0, badBlocked = 0;
for (let s = 1; s <= N; s++) {
  const r = rng(s), pick = a => a[Math.floor(r() * a.length)];
  const L = [{ id: 'NA', nome: 'NA', tipo: 'porto', porto: 'NA' }, { id: 'SA', nome: 'SA', tipo: 'porto', porto: 'SA' }, { id: 'TN', nome: 'TN', tipo: 'terminal', porto: 'NA' }, { id: 'TS', nome: 'TS', tipo: 'terminal', porto: 'SA' }, { id: 'TE', nome: 'TE', tipo: 'terminal_esterno', porto: 'NA' }, { id: 'DV', nome: 'DV', tipo: 'deposito', porto: 'NA' }, ...Array.from({ length: 6 }, (_, i) => ({ id: 'C' + i, nome: 'C' + i, tipo: 'cliente' }))];
  const ids = L.map(l => l.id), tt = {}; for (const a of ids) { tt[a] = {}; for (const b of ids) if (a !== b) tt[a][b] = 10 + Math.floor(r() * 60); }
  const env = makeEnv(L, tt), drivers = Array.from({ length: 6 }, (_, i) => ({ id: 'A' + i, nome: 'A' + i, base: 'DV', formati: ['20', '40', '40HC'], compagnie: [] }));
  const T = Array.from({ length: 14 }, (_, i) => { const imp = r() < 0.5, sg = r() < 0.25, bad = r() < 0.15; return { id: 'T' + i, cliente: 'C', compagnia: pick(['MSC', 'MAERSK']), formato: pick(['20', '40', '40HC']), data: pick(['2026-12-21', '2026-12-22', '2026-12-23']), ora: pick(['06:00', '08:30', '11:00', '14:00']), tipo: sg ? 'sgancio' : 'diretto', operazione: imp ? 'scarico' : 'carico', booking: imp ? undefined : 'B' + i, priorita: 'normale', ritiro: bad ? pick(L).id : imp ? pick(['TN', 'TS']) : pick(['DV', 'TE', 'TN']), destinazione: 'C' + Math.floor(r() * 6), riconsegna: sg ? '' : imp ? pick(['DV', 'TE', 'TN']) : pick(['TN', 'TS']), valore: 50 }; });
  const R = runStrategies(T, drivers, env, DEFAULTS, { now: 0, byNum: {} }), p = R.best.plan; trips += T.length; assigned += T.length - p.unassigned.length;
  const v = verify3(p, T, env, [], {}); if (v.length) fails.push('s' + s + ': ' + v[0]);
  for (const u of p.unassigned) blocked++;
  for (const t of T) { const e = roleProblems(env, normalizeTrip(t)); const un = p.unassigned.some(u => u.id === t.id); if (e.length && !un && !p.byDriver.every(b => !b.trips.some(x => x.id === t.id))) fails.push('s' + s + ': viaggio con ruolo non valido assegnato ' + t.id); }
  combos += findCombos(T, { portOf: id => L.find(l => l.id === id)?.porto || null }).length;
}
console.log(JSON.stringify({ scenari: N, viaggi: trips, assegnati: assigned, nonAssegnati: blocked, combinazioniIndividuate: combos, violazioni: fails.length, esempi: fails.slice(0, 3), durataSec: +((Date.now() - t0) / 1000).toFixed(1) }));
