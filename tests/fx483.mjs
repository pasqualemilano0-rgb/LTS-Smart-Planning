import { evaluate, makeEnv, normalizeTrip, validateTrip, DEFAULTS } from '../engine.js';
/** Motore V3.6 reale: nessuna risposta simulata. */
export const mkTT = (pairs) => { const tt = {}; for (const [a, b, m] of pairs) { (tt[a] ||= {})[b] = m; (tt[b] ||= {})[a] = m; } return tt; };
export const engineCtx = (L, tt, cfg = {}) => { const env = makeEnv(L, tt), c = { ...DEFAULTS, ...cfg };
  return { env, cfg: c, evaluate: (d, seq) => evaluate(d, seq.map(normalizeTrip), env, c), validate: t => validateTrip(normalizeTrip(t), env).map(e => e[1]) }; };
