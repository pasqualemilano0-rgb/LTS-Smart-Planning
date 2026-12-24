/** V7.0 — laboratorio isolato: mondi SINTETICI, revisioni quotidiane e confronto A/B/C in ordine temporale. Nessun dato reale; nessuna simulazione entra nella memoria operativa.
 *  365 giorni: 0–244 stima, 245–304 scelta (B o C), 305–364 holdout mai usato per scegliere. Uso: node tests/laboratorio70.mjs seme [mondo] */
import { rng, dayToDate } from '../engine.js';
import { fascia, wstats } from '../memory.js';
import { buildModel, wquantile, fasciaOf, dayType } from '../eta.js';
import { creaIntelligenza, misure, appaiato, TIPI70 } from '../intelligenza70.mjs';

export const D0 = 20454, GIORNI = 365, FASI = { scelta: 245, holdout: 305 }, MONDI = ['additivo', 'interazioni', 'cambiamenti', 'rumore'];
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), PIU = { carico: 'export', scarico: 'import' };
/** `verita(tipo, contesto, minuto)`: mediana vera. Quattro strutture diverse, compresa una senza alcun effetto da imparare. */
export function mondo(seme, tipo = MONDI[seme % 4], { viaggi = 18200, sedi = 40 } = {}) {
  const r = rng(seme * 9973 + 7), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), S = Array.from({ length: sedi }, (_, i) => ({ id: 'S' + i, base: 45 * Math.exp(0.45 * g()), op: { carico: 1, scarico: Math.exp(0.2 * g()) }, fo: Object.fromEntries(['notte', 'mattina', 'pomeriggio', 'sera'].map(f => [f, Math.exp(0.35 * g())])), peso: 1 / (1 + i) ** 0.8, dal: i >= sedi - 4 ? FASI.holdout + 5 : 0, cambio: r() < 0.4 ? 230 + Math.floor(r() * 100) : null, salto: Math.exp(0.5 * g()) }));
  const P = ['NA', 'SA'], H = [1, 1, 1, 1.3, 1.35, 1.1, 1, 0.95, 1.2, 1.15, 1, 1], W = [1, 1.12, 1, 1, 1.02, 1.15, 0.9], tt = {}, vt = {}; for (const p of P) for (const s of S) { tt[p + s.id] = 15 + Math.floor(r() * 70); vt[p + s.id] = Math.exp(0.12 * g()); } const add = tipo === 'additivo' || tipo === 'cambiamenti';
  const verita = (t, c, at) => { const m = at % 1440, d = Math.floor(at / 1440) - D0, h = Math.floor(m / 120), w = (Math.floor(at / 1440) + 4) % 7, e = tipo === 'rumore' ? 1 : add ? H[h] * W[w] : 1; if (t === 'percorrenza') { const s = c.b, p = c.a, k = tt[p + s] != null ? p + s : s + p; return c.previsti * vt[k] * (tipo === 'rumore' ? 1 : h >= 3 && h <= 4 ? 1.3 : h >= 8 && h <= 9 ? 1.2 : 1); } if (t === 'terminale') return (c.sede === 'NA' ? 42 : 30) * (c.op === 'export' ? 1.15 : 1) * e; const s = S[+c.sede.slice(1)]; return s.base * s.op[c.op] * e * (tipo === 'interazioni' ? s.fo[fascia(m)] : 1) * (tipo === 'cambiamenti' && s.cambio != null && d >= s.cambio ? s.salto : 1); };
  const oss = (t, c, at) => Math.max(1, Math.min(1400, Math.round(verita(t, c, at) * Math.exp((t === 'percorrenza' ? 0.1 : 0.28) * g()) * (r() < 0.02 ? 2.5 : 1)))), eventi = [], V = Array.from({ length: GIORNI }, () => []);
  for (let i = 0; i < viaggi; i++) { const d = Math.floor(i * GIORNI / viaggi), A = S.filter(s => d >= s.dal), tot = A.reduce((a, s) => a + s.peso * (s.dal ? 6 : 1), 0); let x = r() * tot, s = A[0]; for (const y of A) { x -= y.peso * (y.dal ? 6 : 1); if (x <= 0) { s = y; break; } } const op = r() < 0.5 ? 'carico' : 'scarico', p = P[+(r() < 0.4)], at = (D0 + d) * 1440 + 330 + Math.floor(r() * 690), prev = tt[p + s.id], id = seme + '-' + i, n = [], add2 = (tipo, c, at, k) => { const min = oss(tipo, c, at); n.push({ id: id + k, tipo, c, at, min }); return min; };
    const t1 = add2('terminale', { sede: p, op: PIU[op] }, at, 't'), t2 = add2('percorrenza', { a: p, b: s.id, previsti: prev }, at + t1, 'p'); if (r() < 0.75) add2('permanenza', { sede: s.id, op }, at + t1 + t2, 'd'); V[d].push(...n.filter(() => r() < 0.8)); }
  return { seme, tipo, S, P, tt, V, verita, r };
}
export const evento = (e, rev = 0, min = e.min) => ({ id: e.id, rev, tipo: e.tipo, origine: 'simulazione', verificato: true, data: dayToDate(Math.floor(e.at / 1440)), ora: hm(e.at % 1440), min, ...e.c, rif: e.id });

/** A: regole attuali di memory.js (livelli con almeno 3 casi, peso 90 giorni) ed eta.js (V6.8: tratta, fascia e giorno, 45 giorni), valori predefiniti se mancano. Riscritte con indici per velocità; l'equivalenza con Memory è verificata nei test. */
export function attuale() {
  const M = new Map(), cache = new Map(), put = (k, v) => (M.get(k) ?? M.set(k, []).get(k)).push(v), chi = e => { const m = e.at % 1440, f = fascia(m), g = (Math.floor(e.at / 1440) + 4) % 7, c = e.c; return e.tipo === 'permanenza' ? [[c.sede, c.op, g, f], [c.sede, c.op, f], [c.sede, c.op], [c.sede]].map((x, i) => 'd' + i + x.join('|')) : e.tipo === 'terminale' ? ['t' + c.sede + f + c.op, 'u' + c.sede + f] : ['p' + c.a + '>' + c.b]; };
  return { aggiungi: e => chi(e).forEach(k => put(k, e.tipo === 'percorrenza' ? { a: 'a', b: 'b', previsti: e.c.previsti, effettivi: e.min, ora: hm(e.at % 1440), data: dayToDate(Math.floor(e.at / 1440)), ts: (e.at + e.min) * 6e4 } : { min: e.min, ts: (e.at + e.min) * 6e4 })), stima(e, ora) { for (const k of chi(e)) { const L = M.get(k); if (!(L?.length >= 3)) continue; if (e.tipo === 'percorrenza') { const d = Math.floor(e.at / 1440), m = e.at % 1440, k6 = k + ora, M = cache.get(k6) ?? cache.set(k6, buildModel(L, { now: ora * 6e4 })).get(k6), f = 'a>b|' + fasciaOf(m), g = [[f + '|' + dayType((d + 4) % 7), 6], [f, 6], ['a>b', 3]].map(([q, n]) => [M.get(q), n]).find(([g, n]) => g && g.rs.length >= n)?.[0]; if (!g) continue; const u = 1 + g.ws.reduce((x, y) => x + y * y, 0) / g.ws.reduce((x, y) => x + y, 0) ** 2; return [0.5, 0.8, 0.9].map(q => Math.round(e.c.previsti * wquantile(g.rs, g.ws, q === 0.5 ? q : Math.min(1, q * u)))); } const s = wstats(L.slice(-400), ora * 6e4); return [s.mediana, s.p80, s.p90]; } const b = e.tipo === 'permanenza' ? 60 : e.tipo === 'terminale' ? 30 : e.c.previsti; return [b, b, b]; } };
}
/** Un anno in ordine di tempo: ogni mattina previsioni, a sera esiti; con errori corretti, cancellazioni, duplicati, arrivi in ritardo e fuori ordine. */
export function anno(W, { param, disturbi = true, finoA = GIORNI, registraDa = FASI.scelta } = {}) {
  let ora = D0 * 1440; const IA = creaIntelligenza({ laboratorio: true, adesso: () => ora, param }), A = attuale(), r = rng(W.seme * 31 + 5), stimaA = new Map(), conta = { corrette: 0, cancellate: 0, duplicate: 0, ritardate: 0, scambiate: 0 }, dopo = Array.from({ length: GIORNI + 40 }, () => []), finale = new Map(), scelte = {}; let gen = 0, ms = 0;
  for (let d = 0; d < finoA; d++) {
    ora = (D0 + d) * 1440 + 1; if (d >= registraDa - 1 || d % 30 === 29) IA.addestra();
    if (d === FASI.holdout) for (const t of TIPI70) { const x = IA.confronta(t); scelte[t] = x; if (x.esito === 'C') IA.promuovi(t, 'C', { approvata: true }); }
    if (d >= registraDa) for (const e of W.V[d]) { const p0 = performance.now(); IA.registra(e.id, e.tipo, e.c, e.at, e.tipo === 'permanenza' ? { soglia: 90 } : undefined); ms += performance.now() - p0; stimaA.set(e.id, A.stima(e, ora)); }
    ora = (D0 + d + 2) * 1440 - 1; const lotto = [], fuori = dopo[d];
    for (const e of W.V[d]) { const x = disturbi ? r() : 1; finale.set(e.id, e); if (x < 0.02) { lotto.push(evento(e, 0, Math.min(1400, e.min * 4 + 30))); dopo[d + 1 + Math.floor(r() * 20)].push(evento(e, 1)); conta.corrette++; } else if (x < 0.03) { lotto.push(evento(e)); dopo[d + 1 + Math.floor(r() * 20)].push({ id: e.id, rev: 1, eliminato: true }); finale.delete(e.id); conta.cancellate++; } else if (x < 0.05) { lotto.push(evento(e), evento(e)); conta.duplicate++; } else if (x < 0.07) { dopo[d + 1 + Math.floor(r() * 5)].push(evento(e)); conta.ritardate++; } else if (x < 0.08) { lotto.push(evento(e, 1)); dopo[d + 2].push(evento(e, 0, e.min + 200)); conta.scambiate++; } else lotto.push(evento(e)); A.aggiungi(e); }
    IA.applica('lab', { generazione: ++gen, eventi: [...lotto, ...fuori] });
  }
  if (finoA === GIORNI) { ora = (D0 + GIORNI + 45) * 1440; IA.applica('lab', { generazione: ++gen, eventi: dopo.slice(GIORNI).flat() }); }
  return { IA, stimaA, conta, finale, scelte, msPrevisione: ms / Math.max(1, stimaA.size), imposta: x => { ora = x; }, get gen() { return gen; } };
}
const T3 = { A: x => x.a, B: x => x.b, C: x => x.c, scelto: x => [x.p50, x.p80, x.p90] };
/** Risultati del solo holdout. A riceve sempre dati già puliti: il confronto non la penalizza. */
export function valuta(W, Y, { da = FASI.holdout, a = GIORNI } = {}) {
  const out = {};
  for (const t of TIPI70) {
    const C = Y.IA.coppie(t, { da: (D0 + da) * 1440, a: (D0 + a) * 1440 }).filter(x => x.p.b && x.p.c).map(x => ({ ...x, p: { ...x.p, a: Y.stimaA.get(x.p.id) } })), str = { nuovi: x => x.p.n < 5, scarsi: x => x.p.n >= 5 && x.p.n < 50, ricchi: x => x.p.n >= 50 }, riga = L => ({ ...Object.fromEntries(Object.entries(T3).map(([k, q]) => [k, misure(L, q)])), sceltoVsA: appaiato(L, T3.A, T3.scelto), CvsB: appaiato(L, T3.B, T3.C) });
    out[t] = { tutti: riga(C), selezione: Y.scelte[t]?.esito, strati: Object.fromEntries(Object.entries(str).map(([k, f]) => [k, riga(C.filter(f))]).filter(([, x]) => x.B.n)) };
    if (t === 'permanenza') { const R = C.filter(x => x.p.rischio != null), y = x => +(x.y > 90), m = R.reduce((s, x) => s + y(x), 0) / R.length, br = f => R.reduce((s, x) => s + (f(x) - y(x)) ** 2, 0) / R.length; out[t].rischio = { n: R.length, frequenza: +m.toFixed(3), brier: +br(x => x.p.rischio).toFixed(4), brierCostante: +br(() => m).toFixed(4), calibrazione: [0, 0.1, 0.25, 0.5, 0.75].map((lo, i, Z) => { const L = R.filter(x => x.p.rischio >= lo && x.p.rischio < (Z[i + 1] ?? 1.01)); return L.length ? { previsto: +(L.reduce((s, x) => s + x.p.rischio, 0) / L.length).toFixed(2), reale: +(L.reduce((s, x) => s + y(x), 0) / L.length).toFixed(2), n: L.length } : null; }).filter(Boolean) }; }
  }
  return out;
}
if (import.meta.url === 'file://' + process.argv[1]) { const t0 = Date.now(), W = mondo(+process.argv[2] || 1, process.argv[3]), Y = anno(W, process.argv[4] ? { param: JSON.parse(process.argv[4]) } : {}), v = valuta(W, Y); for (const t of TIPI70) { const x = v[t].tutti; console.log(W.tipo, t, 'sel', v[t].selezione, ...['A', 'B', 'C'].map(k => `${k}: n${x[k].n} mae${x[k].mae} c80 ${x[k].copertura80} c90 ${x[k].copertura90} L${x[k].perdita} w${x[k].ampiezza}`), 'gain', x.sceltoVsA.guadagno, x.sceltoVsA.ic95.join()); } console.log(JSON.stringify(v.permanenza.rischio), Y.conta, 'ms/prev', Y.msPrevisione.toFixed(2), Date.now() - t0, 'ms', Y.IA.misure); }
