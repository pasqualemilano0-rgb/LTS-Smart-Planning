export const MIN_N = 3, MIN_FINE = 6, SHRINK_K = 8;
export const fasciaOf = m => (m < 360 ? 'notte' : m < 720 ? 'mattina' : m < 1080 ? 'pomeriggio' : 'sera');
export const dayType = dow => (dow === 0 ? 'festivo' : dow === 6 ? 'sabato' : 'feriale');
const hm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
export function wquantile(vals, w, q) {
  const p = vals.map((v, i) => [v, w[i]]).sort((a, b) => a[0] - b[0]), T = p.reduce((s, x) => s + x[1], 0); if (!p.length || !(T > 0)) return null;
  let c = 0; for (const [v, x] of p) { c += x; if (c >= q * T - 1e-12) return v; } return p[p.length - 1][0];
}
const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
/** Esclude anomalie (MAD) quando n ≥ 6. */
function clean(rs, ws) { if (rs.length < 6) return { rs, ws, anomalie: 0 }; const m = med(rs), mad = med(rs.map(x => Math.abs(x - m))) * 1.4826, lim = 4 * mad + 0.15, k = rs.map(x => Math.abs(x - m) <= lim); return { rs: rs.filter((_, i) => k[i]), ws: ws.filter((_, i) => k[i]), anomalie: k.filter(x => !x).length }; }
/** Modello: osservazioni {a,b,previsti,effettivi,ora?,data?,ts?} → rapporti effettivi/previsti per gruppo, ponderati sul recente. */
export function buildModel(obs, { now = Date.now(), halfLifeDays = 45, weighted = true } = {}) {
  const G = new Map(), add = (k, r, w) => { const g = G.get(k) || { r: [], w: [] }; g.r.push(r); g.w.push(w); G.set(k, g); };
  for (const o of obs) {
    if (!(o.previsti > 0) || !(o.effettivi > 0)) continue;
    const r = o.effettivi / o.previsti, age = o.ts ? Math.max(0, (now - o.ts) / 864e5) : 0, w = weighted ? Math.pow(0.5, age / halfLifeDays) : 1, k = o.a + '>' + o.b;
    add(k, r, w); const t = hm(o.ora), d = o.data ? new Date(o.data + 'T00:00:00Z').getUTCDay() : null;
    if (t != null) { const f = fasciaOf(t); add(k + '|' + f, r, w); if (d != null) add(k + '|' + f + '|' + dayType(d), r, w); }
  }
  const M = new Map(); for (const [k, g] of G) { const c = clean(g.r, g.w); M.set(k, { ...c, n: g.r.length }); }
  return M;
}
/** ETA: livelli tratta×fascia×giorno → tratta×fascia → tratta → inversa → stima iniziale (base della matrice con margine). */
export function estimate(M, a, b, base, when = {}, { margin = 0.2, budget = null } = {}) {
  if (base == null || !(base >= 0)) return null;
  if (base === 0) return { likely: 0, prudent: 0, p90: 0, lo: 0, hi: 0, n: 0, livello: 'nessuno', fonte: 'stima iniziale', pOnTime: null };
  const t = hm(when.ora), f = t != null ? fasciaOf(t) : null, d = when.dow != null ? dayType(when.dow) : null, k = a + '>' + b;
  const keys = [f && d && k + '|' + f + '|' + d, f && k + '|' + f, k].filter(Boolean), names = ['tratta×fascia×giorno', 'tratta×fascia', 'tratta'];
  const all = [...keys.map((x, i) => [x, names[names.length - keys.length + i]]), [b + '>' + a, 'direzione inversa']];
  for (const [key, nome] of all) {
    const g = M.get(key), fine = key.includes('|'); if (!g || g.rs.length < (fine ? MIN_FINE : MIN_N)) continue;
    const sw = g.ws.reduce((x, y) => x + y, 0), neff = sw * sw / g.ws.reduce((x, y) => x + y * y, 0), wt = neff / (neff + SHRINK_K), pri = { 0.1: 1, 0.5: 1, 0.8: 1 + margin, 0.9: 1 + 2 * margin };
    const q = x => Math.round(base * (wt * wquantile(g.rs, g.ws, x) + (1 - wt) * pri[x])), cdf = r => g.rs.reduce((s, v, i) => s + (v <= r ? g.ws[i] : 0), 0) / g.ws.reduce((s, x) => s + x, 0);
    return { likely: q(0.5), prudent: q(0.8), p90: q(0.9), lo: q(0.1), hi: q(0.9), n: g.rs.length, peso: +wt.toFixed(2), anomalie: g.anomalie, livello: nome, fonte: 'appreso', pOnTime: budget == null ? null : +cdf(budget / base).toFixed(3) };
  }
  return { likely: base, prudent: Math.round(base * (1 + margin)), p90: Math.round(base * (1 + 2 * margin)), lo: base, hi: Math.round(base * (1 + 2 * margin)), n: 0, livello: 'nessuno', fonte: 'stima iniziale', pOnTime: null };
}
/** Ultimo orario utile di partenza e margine rispetto al cut-off (minuti assoluti). */
export function cutoffPlan({ cutoff, etaPrudent, service = 0, departure = null }) {
  const last = cutoff - etaPrudent - service; return { ultimaPartenza: last, margine: departure == null ? null : last - departure, rischio: departure == null ? 'ignoto' : last - departure < 0 ? 'bad' : last - departure < 60 ? 'warn' : 'ok' };
}
/** Traffico storico appreso: mediana dei rapporti per fascia e tipo giorno (solo storico, mai live). */
export function trafficProfile(M) {
  const A = {}; for (const [k, g] of M) { const p = k.split('|'); if (p.length !== 3) continue; const key = p[1] + '|' + p[2]; (A[key] ||= { r: [], n: 0 }); A[key].r.push(...g.rs); A[key].n += g.rs.length; }
  return Object.entries(A).map(([k, v]) => { const [fascia, giorno] = k.split('|'), m = med(v.r); return { fascia, giorno, n: v.n, mediana: +m.toFixed(3), congestionata: v.n >= 5 && m > 1.2 }; }).sort((x, y) => y.mediana - x.mediana);
}
export const metrics = (pairs) => { const e = pairs.map(([p, y]) => p - y), n = e.length || 1; return { mae: e.reduce((s, x) => s + Math.abs(x), 0) / n, rmse: Math.sqrt(e.reduce((s, x) => s + x * x, 0) / n), n: e.length }; };
