import { evaluate, makeEnv, normalizeTrip, validateTrip, DEFAULTS } from '../engine.js';
import { rt, dw, waits } from './fx48.mjs';
/** Motore V3.6 reale: nessuna risposta simulata. */
export const mkTT = (pairs) => { const tt = {}; for (const [a, b, m] of pairs) { (tt[a] ||= {})[b] = m; (tt[b] ||= {})[a] = m; } return tt; };
export const engineCtx = (L, tt, cfg = {}) => { const env = makeEnv(L, tt), c = { ...DEFAULTS, ...cfg };
  return { env, cfg: c, evaluate: (d, seq) => evaluate(d, seq.map(normalizeTrip), env, c), validate: t => validateTrip(normalizeTrip(t), env).map(e => e[1]) }; };

export const cl = ['C1', 'C2', 'C3', 'C4'];
export const L0 = [{ id: 'T1', nome: 'Terminal SA', tipo: 'terminal', porto: 'SA' }, ...cl.map(i => ({ id: i, nome: 'Cl' + i, tipo: 'cliente' })), { id: 'BS', nome: 'Sede', tipo: 'deposito', porto: 'SA', baseOperativa: true, verificatoIl: '2027-01-01' }];
export const TT = mkTT([['T1', 'BS', 10], ['BS', 'C1', 20], ...cl.flatMap(c => [['T1', c, 20], ['BS', c, 20]]), ['C1', 'C2', 200], ['C3', 'C4', 200], ['C1', 'C3', 50], ['C2', 'C4', 50], ['C1', 'C4', 50], ['C2', 'C3', 50]]);
export const DRV = { id: 'X', nome: 'Xavier', base: 'BS', formati: ['40'], compagnie: [] };
export const BY = { MSCU1234565: { compagnia: 'MSC', formato: '40', condizioni: 'idoneo', streetTurn: { autorizzato: true, riferimento: 'R1' } }, MSCU7654321: { compagnia: 'MSC', formato: '40', condizioni: 'idoneo', streetTurn: { autorizzato: true, riferimento: 'R2' } } };
export const tr = (id, op, c, ora, o = {}) => ({ id, tipo: 'diretto', operazione: op, data: '2027-02-01', ora, ritiro: 'T1', destinazione: c, riconsegna: 'T1', compagnia: 'MSC', formato: '40', cliente: c, autista: 'X', ...(op === 'carico' ? { booking: 'BK' + id, accettazione: { cutoff: '2027-02-03T12:00' } } : { container: id === 'A' ? 'MSCU1234565' : 'MSCU7654321' }), ...o });
export const pair = (a, b, ca, cb, day, o1 = '06:00', o2 = '10:30') => [tr(a, 'scarico', ca, o1, { data: day }), tr(b, 'carico', cb, o2, { data: day, container: a === 'A' ? 'MSCU1234565' : 'MSCU7654321' })];
export const seed = async (m, pairs) => {
  await waits(m, 'T1');
  for (const [ca, cb] of pairs) { for (let i = 0; i < 3; i++) { await rt(m, ca, 'T1', 25, 'vuoto', 20); await rt(m, 'T1', cb, 25, 'vuoto', 20); await rt(m, ca, cb, 8, 'vuoto', 200); await rt(m, 'T1', ca, 30, 'pieno', 20); await rt(m, cb, 'T1', 30, 'pieno', 20); } await dw(m, ca, 'scarico'); await dw(m, cb, 'carico'); }
};
export const ctx = (o = {}, cfg = {}, L = L0) => { const E = engineCtx(L, TT, cfg); return { locations: L, byNum: BY, isOpen: () => ({ ok: true }), drivers: [DRV], evaluate: E.evaluate, validate: E.validate, cfg: E.cfg, ...o }; };

