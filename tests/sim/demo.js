import { rng, makeEnv, FORMATI } from '../../engine.js';

export const COMPAGNIE = ['Compagnia A', 'Compagnia B', 'Compagnia C', 'Compagnia D'];

export function demoEnv(seed = 1, scale = 1) {
  const r = rng(seed);
  const locations = [
    { id: 'NA', nome: 'Porto di Napoli', tipo: 'porto', porto: 'NA' },
    { id: 'SA', nome: 'Porto di Salerno', tipo: 'porto', porto: 'SA' },
    { id: 'DEP', nome: 'Deposito demo', tipo: 'deposito', porto: null },
  ];
  for (let i = 1; i <= 8; i++) locations.push({ id: 'C' + i, nome: 'Cliente demo ' + i, tipo: 'cliente', porto: null });
  const xy = Object.fromEntries(locations.map(l => [l.id, [r() * 100, r() * 100]]));
  const tt = {};
  for (const a of locations) { tt[a.id] = {}; for (const b of locations) if (a.id !== b.id) tt[a.id][b.id] = Math.max(5, Math.round((Math.hypot(xy[a.id][0] - xy[b.id][0], xy[a.id][1] - xy[b.id][1]) * 0.8 + 5) * scale)); }
  for (const a of locations) for (const b of locations) if (a.id < b.id) tt[b.id][a.id] = tt[a.id][b.id];
  return makeEnv(locations, tt);
}

export function demoDrivers(n = 25) {
  return Array.from({ length: n }, (_, i) => ({
    id: 'A' + String(i + 1).padStart(2, '0'), nome: 'Autista ' + String(i + 1).padStart(2, '0'), base: 'DEP',
    formati: i % 4 === 3 ? ['20', '40', '40HC', '45'] : ['20', '40', '40HC'],
    compagnie: i % 5 === 4 ? COMPAGNIE.slice(0, 2) : [],
  }));
}

export function demoTrips(env, seed, n, days = 1, startDate = '2026-12-21', o = {}) {
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)];
  const ports = ['NA', 'SA'], cli = env.locations.filter(l => l.tipo === 'cliente').map(l => l.id);
  const d0 = Date.parse(startDate + 'T00:00:00Z') / 86400000;
  return Array.from({ length: n }, (_, i) => {
    const imp = r() < 0.5, p = pick(ports), c = pick(cli), tipo = r() < (o.sgancio ?? 0.35) ? 'sgancio' : 'diretto';
    const h = o.peak ? 7 + Math.floor(r() * 3) : 6 + Math.floor(r() * 12);
    return {
      id: 'V' + String(i + 1).padStart(4, '0'), cliente: 'Cliente demo ' + (1 + Math.floor(r() * 12)), compagnia: pick(COMPAGNIE),
      formato: r() < 0.06 ? '45' : pick(['20', '40', '40', '40HC']),
      data: new Date((d0 + Math.floor(r() * days)) * 86400000).toISOString().slice(0, 10),
      ora: String(h).padStart(2, '0') + ':' + pick(['00', '15', '30', '45']),
      tipo, ritiro: imp ? p : c, destinazione: imp ? c : pick(ports), riconsegna: tipo === 'diretto' ? (imp ? pick(ports) : p) : '',
      valore: Math.round((15 + r() * 55) * 100) / 100,
    };
  });
}
export { FORMATI };
