import { writeFileSync } from 'node:fs';
import { rng } from '../engine.js';
import { demoEnv } from './sim/demo.js';
import { buildModel, estimate, fasciaOf, dayType } from '../eta.js';
/** 10.000 scenari di previsione ETA: addestramento e validazione con campioni indipendenti. Solo test. */
const N = +process.argv[2] || 10000, OUT = process.argv[3], from = +process.argv[4] || 1, NOW = Date.parse('2026-12-21T12:00:00Z');
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const A = {}, add = (k, m, v) => { (A[k] ||= {})[m] = (A[k][m] || 0) + v; };
const NT = [0, 3, 10, 30, 60], t0 = Date.now(); let scen = 0, regimeN = 0;
for (let s = from; s < from + N; s++) {
  const env = demoEnv(s, 1 + (s % 3) * 0.5), r = rng(s * 9973 + 1), rv = rng(s * 7919 + 2), L = env.locations.map(l => l.id), nTrain = NT[s % 5], incompleto = s % 5 === 1 || s % 7 === 0, regime = s % 5 === 2, congestione = r() * 0.6, sig = 0.08 + 0.1 * r(), seasonal = 1 + (r() - 0.5) * 0.1;
  const routes = Array.from({ length: 12 }, () => { const a = L[Math.floor(r() * L.length)]; let b = L[Math.floor(r() * L.length)]; while (b === a) b = L[Math.floor(r() * L.length)]; return [a, b, env.tt[a][b], env.loc[a].porto || env.loc[b].porto ? 1 : 0.4]; });
  const truth = (route, hour, dow, regimeShift = 1) => { const [, , base, ex] = route, f = hour < 6 ? 0.9 : hour < 10 ? 1 + congestione * ex : hour < 16 ? 1 + congestione * ex * 0.3 : hour < 20 ? 1 + congestione * ex * 1.1 : 0.95; return base * f * (dow === 0 ? 0.85 : dow === 6 ? 0.92 : 1) * seasonal * regimeShift; };
  const noisy = (m, rr) => { let x = m * Math.exp(sig * gauss(rr)); if (rr() < 0.03) x *= 1.8 + rr(); return Math.max(1, Math.round(x)); };
  const obs = []; for (const rt of routes) for (let i = 0; i < nTrain; i++) { const age = 1 + Math.floor(r() * 80), hour = 5 + Math.floor(r() * 16), ts = NOW - age * 864e5, dow = new Date(ts).getUTCDay(), shift = regime && age > 40 ? 0.75 : 1; const o = { a: rt[0], b: rt[1], previsti: rt[2], effettivi: noisy(truth(rt, hour, dow, shift), r), ts }; if (!(incompleto && r() < 0.6)) { o.ora = String(hour).padStart(2, '0') + ':00'; o.data = new Date(ts).toISOString().slice(0, 10); } obs.push(o); }
  const Mw = buildModel(obs, { now: NOW, weighted: true }), Mu = buildModel(obs, { now: NOW, weighted: false });
  const glob = {}; for (const o of obs) { const k = o.a + '>' + o.b; (glob[k] ||= []).push(o.effettivi / o.previsti); }
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length, medi = a => { const q = [...a].sort((x, y) => x - y); return q[Math.floor(q.length / 2)]; };
  const E = { M0: [], M1: [], M2: [], M3: [], M3u: [] }; let c80 = 0, c90 = 0, c80b = 0, nn = 0, brier = 0, bn = 0, hit = 0, lev = 0;
  for (const rt of routes) for (let i = 0; i < 20; i++) {
    const hour = 5 + Math.floor(rv() * 16), dow = Math.floor(rv() * 7), y = noisy(truth(rt, hour, dow), rv), when = { ora: String(hour).padStart(2, '0') + ':00', dow }, k = rt[0] + '>' + rt[1], base = rt[2];
    const e3 = estimate(Mw, rt[0], rt[1], base, when, { budget: base * 1.15 }), e3u = estimate(Mu, rt[0], rt[1], base, when);
    E.M0.push([base, y]); E.M1.push([glob[k]?.length >= 3 ? base * mean(glob[k]) : base, y]); E.M2.push([glob[k]?.length >= 3 ? base * medi(glob[k]) : base, y]); E.M3.push([e3.likely, y]); E.M3u.push([e3u.likely, y]);
    nn++; if (y <= e3.prudent) c80++; if (y <= e3.p90) c90++; if (y <= Math.round(base * 1.2)) c80b++; if (e3.fonte === 'appreso') { hit++; if (e3.pOnTime != null) { brier += (e3.pOnTime - (y <= base * 1.15 ? 1 : 0)) ** 2; bn++; } }
  }
  const mt = p => { const e = p.map(([a, b]) => a - b); return [e.reduce((x, y) => x + Math.abs(y), 0) / e.length, e.reduce((x, y) => x + y * y, 0) / e.length]; };
  const key = 'n' + nTrain + (regime ? 'R' : '') + (incompleto ? 'I' : ''); scen++; if (regime) regimeN++;
  for (const k of ['ALL', 'n' + nTrain, ...(regime ? ['regime'] : []), ...(incompleto ? ['incompleto'] : [])]) {
    add(k, 'scen', 1); for (const m of Object.keys(E)) { const [ma, ms] = mt(E[m]); add(k, m + '_mae', ma); add(k, m + '_mse', ms); }
    add(k, 'c80', c80 / nn); add(k, 'c90', c90 / nn); add(k, 'c80base', c80b / nn); add(k, 'learned', hit / nn); add(k, 'brier', bn ? brier / bn : 0); add(k, 'brierN', bn ? 1 : 0);
  }
}
const out = {}; for (const [k, v] of Object.entries(A)) { const n = v.scen, o = { scenari: n }; for (const m of ['M0', 'M1', 'M2', 'M3', 'M3u']) { o[m] = { mae: +(v[m + '_mae'] / n).toFixed(3), rmse: +Math.sqrt(v[m + '_mse'] / n).toFixed(3) }; } o.coperturaP80_appreso = +(v.c80 / n).toFixed(4); o.coperturaP90_appreso = +(v.c90 / n).toFixed(4); o.coperturaMargine20_senzaApprendimento = +(v.c80base / n).toFixed(4); o.quotaStimeApprese = +(v.learned / n).toFixed(3); o.brierPuntualita = v.brierN ? +(v.brier / v.brierN).toFixed(4) : null; out[k] = { ...o, _raw: v }; }
if (OUT) writeFileSync(OUT, JSON.stringify(out)); console.log(JSON.stringify({ scenari: scen, durataSec: +((Date.now() - t0) / 1000).toFixed(1), ALL: { ...out.ALL, _raw: undefined } }));
