/** V5.3 collaudo completo — SIMULAZIONE (non dati reali, non tachigrafo). A: 200 scenari × 25 autisti motore precedente/nuovo con semirimorchio; B: apprendimento progressivo; C: periodo lungo (4 settimane). Ipotesi dichiarate nel JSON. */
import { writeFileSync } from 'node:fs';
import { planTrips, DEFAULTS, rng } from '../engine.js';
import { scenario52, IPOTESI } from './simulate-v52.mjs';
import { stato53, IPOTESI53 } from './simulate-v53.mjs';
import { verify } from './verify.mjs';
import { applyCalibration } from '../calibration.js';
import { suggerisci, economia, equita, targets } from '../assign53.mjs';
import { vincoliSemirimorchio, completaPiano, sganciaAggancia } from '../autisti.js';
import { registra, classifica, stat } from '../apprendimento53.mjs';
import { analizzaAutista } from '../predittivo53.mjs';
import { fattoreAppreso, registraEsito } from '../predittivo53.mjs';
import { proposte, abbina, registraCombo, statCombo, COSTI } from '../multiday53.mjs';

const r2 = x => +x.toFixed(3), avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const withTrailer = ds => ds.map((d, i) => ({ ...d, semirimorchio: i % 2 === 0 }));
const viol = plan => plan.byDriver.filter(b => b.driver.semirimorchio).reduce((a, b) => a + b.trips.filter(sganciaAggancia).length, 0);

export function partA(N = 200) {
  const cfg0 = applyCalibration({ ...DEFAULTS, navettaValue: IPOTESI.valoreNavetta }), oggi = IPOTESI53.oggi, rows = [], fail = [];
  for (let s = 1; s <= N; s++) {
    const sc = scenario52(s), st = stato53(s, sc), drivers = withTrailer(st.drivers), cfg = { ...cfg0 };
    const old = planTrips(sc.trips, drivers, sc.env, cfg), vin = vincoliSemirimorchio(sc.trips, drivers, sc.env, cfg, {});
    const nw = suggerisci({ trips: vin.trips, drivers, env: sc.env, cfg, assign: st.assign, locks: vin.locks, tuttiViaggi: [...st.tuttiViaggi, ...sc.trips], oggi }); completaPiano(nw.plan, vin);
    for (const [n, p] of [['precedente', old], ['nuovo', nw.plan]]) for (const e of verify(p, sc.trips, sc.env)) fail.push(`scenario ${s} ${n}: ${e}`);
    const eco = economia({ drivers, trips: st.tuttiViaggi, assign: st.assign, cfg, oggi }), eo = equita(eco, old.byDriver, cfg), en = nw.equita;
    const m = (p, e, v) => ({ assegnati: p.kpi.assigned, nonAssegnati: p.kpi.unassigned, vuotoMin: p.kpi.emptyMin, guadagnoTotale: p.kpi.earnTotal, violazioniSemirimorchio: v, ...e });
    rows.push({ s, precedente: m(old, eo, viol(old)), nuovo: m(nw.plan, en, viol(nw.plan)), esclusiSemirimorchio: vin.esclusi.length });
  }
  const c = k => ({ precedente: r2(avg(rows.map(r => r.precedente[k]))), nuovo: r2(avg(rows.map(r => r.nuovo[k]))) }), T = targets(cfg0).mensile;
  return { fail, rows, summary: { scenari: N, autisti: 25, autistiConSemirimorchio: 13, obiettivoMensile: T, assegnati: c('assegnati'), nonAssegnati: c('nonAssegnati'), vuotoMin: c('vuotoMin'), guadagnoTotale: c('guadagnoTotale'),
    dispersioneProiezione: c('dev'), gini: c('gini'), minProiezione: c('min'), autistiSottoObiettivo: c('sottoObiettivo'), violazioniSemirimorchio: { precedente: rows.reduce((a, r) => a + r.precedente.violazioniSemirimorchio, 0), nuovo: rows.reduce((a, r) => a + r.nuovo.violazioniSemirimorchio, 0) },
    scenariAssegnatiPeggiori: rows.filter(r => r.nuovo.assegnati < r.precedente.assegnati).length, violazioniNormative: fail.length, ipotesi: { ...IPOTESI53, semirimorchio: 'un autista su due (indice pari)' } } };
}

export function partB(N = 200) {
  const T = ['T1', 'T2', 'T3'], WIN = [[0, 10], [10, 20], [20, 40], [40, 80]], acc = WIN.map(() => ({ ok: 0, n: 0, okFlat: 0, okStat: 0 })), dacc = WIN.map(() => ({ ok: 0, n: 0, okFlat: 0, okStat: 0 }));
  const tim = [1, 3, 5, 10, 20, 40].map(n => ({ n, med: 0, mean: 0, def: 0, c: 0 }));
  for (let s = 1; s <= N; s++) {
    const r = rng(s * 3571), drift = s % 2 === 0, main = () => r() < .65 ? 0 : r() < .72 ? 1 : 2, now0 = Date.parse('2027-01-01T00:00:00Z');
    let ent = null; const flat = { 0: 0, 1: 0, 2: 0 };
    for (let i = 0; i < 80; i++) {
      const day = i * 1.5, off = drift && i >= 40 ? 1 : 0, k = (main() + (s % 3) + off) % 3, now = now0 + day * 864e5, pred = classifica(ent ? [ent[0], ent[1], ent[2]].filter(Boolean) : [], 'MSC', 'ritiro_vuoto', now, +process.env.EMIVITA || undefined)[0]?.struttura;
      const flatBest = T[Object.entries(flat).sort((a, b) => b[1] - a[1])[0][0] * 1 || 0], w = WIN.findIndex(([a, b]) => i >= a && i < b), A = drift ? dacc : acc;
      if (pred) { A[w].n++; if (pred === T[k]) A[w].ok++; if (flatBest === T[k]) A[w].okFlat++; if (T[0] === T[k]) A[w].okStat++; }
      ent ||= [null, null, null]; ent[k] = registra(ent[k], { azienda: 'MSC', ruolo: 'ritiro_vuoto', struttura: T[k], data: new Date(now).toISOString(), opId: `o${i}` }); flat[k]++;
    }
    const base = 45, vals = Array.from({ length: 40 }, () => { const u = Math.exp(0.25 * (r() + r() + r() - 1.5) * 2); return base * u * (r() < 0.05 ? 6 : 1); });
    for (const x of tim) { const v = vals.slice(0, x.n), st = stat(v), mean = avg(v); x.med += Math.abs((st.mediana ?? 60) - base) / base; x.mean += Math.abs(mean - base) / base; x.def += Math.abs(60 - base) / base; x.c++; }
  }
  const f = A => A.map((a, i) => ({ finestra: `operazioni ${WIN[i][0] + 1}-${WIN[i][1]}`, n: a.n, accuratezzaAppresa: r2(a.ok / (a.n || 1)), accuratezzaFrequenzaPiatta: r2(a.okFlat / (a.n || 1)), accuratezzaDefaultFisso: r2(a.okStat / (a.n || 1)) }));
  return { terminalStabile: f(acc), terminalConDeriva: f(dacc), tempi: tim.map(x => ({ misure: x.n, erroreMedianaPct: r2(100 * x.med / x.c), erroreMediaPct: r2(100 * x.mean / x.c), erroreDefaultPct: r2(100 * x.def / x.c) })), ipotesi: 'distribuzioni sintetiche: 65% terminal principale; deriva a 60 giorni su metà dei casi; durate lognormali con 5% di anomalie' };
}

export function partC(N = 12) {
  const cfg0 = applyCalibration({ ...DEFAULTS, navettaValue: IPOTESI.valoreNavetta }), out = [], fail = [], sh = (trips, w) => trips.map(t => ({ ...t, data: new Date(Date.parse(t.data + 'T00:00:00Z') + (7 * (w - 1)) * 864e5).toISOString().slice(0, 10) }));
  for (let s = 1; s <= N; s++) {
    const base = scenario52(1000 + s), drivers = withTrailer(base.drivers.map(d => ({ ...d }))), tot = { old: {}, nw: {} }, hist = { old: [], nw: [] }, drive = { old: {}, nw: {} }, wk = { old: {}, nw: {} };
    for (let w = 1; w <= 4; w++) {
      const sc = scenario52(1000 + s * 10 + w), trips = sh(sc.trips, w), oggi = trips.map(t => t.data).sort()[0], cfg = { ...cfg0 };
      const old = planTrips(trips, drivers, sc.env, cfg), vin = vincoliSemirimorchio(trips, drivers, sc.env, cfg, {});
      const dn = drivers.map(d => ({ ...d, mtd: { earned: tot.nw[d.id] ?? 0 } })), nw = suggerisci({ trips: vin.trips, drivers: dn, env: sc.env, cfg, assign: {}, locks: vin.locks, tuttiViaggi: [...hist.nw, ...trips], oggi }); completaPiano(nw.plan, vin);
      for (const [k, p] of [['old', old], ['nw', nw.plan]]) {
        for (const e of verify(p, trips, sc.env)) fail.push(`s${s} w${w} ${k}: ${e}`);
        for (const b of p.byDriver) { const id = b.driver.id; tot[k][id] = (tot[k][id] ?? 0) + b.ev.earn; drive[k][id] = [...(drive[k][id] ?? []), b.ev.drive]; wk[k][id] = [...(wk[k][id] ?? []), b.ev.drive]; if (b.ev.earn) hist[k].push({ id: `H${id}${w}${k}`, autista: id, data: oggi, valore: b.ev.earn, esec: 'completato' }); }
      }
    }
    const row = k => { const v = drivers.map(d => tot[k][d.id] ?? 0), m = avg(v), sd = Math.sqrt(avg(v.map(x => (x - m) ** 2))), gini = (() => { const a = [...v].sort((x, y) => x - y), n = a.length, S = a.reduce((x, y) => x + y, 0) || 1; return a.reduce((acc, x, i) => acc + (2 * (i + 1) - n - 1) * x, 0) / (n * S); })();
      const f2 = drivers.map(d => { const a = drive[k][d.id] ?? []; let mx = 0; for (let i = 0; i < a.length; i += 2) mx = Math.max(mx, (a[i] ?? 0) + (a[i + 1] ?? 0)); return mx; }), wmax = drivers.map(d => Math.max(0, ...(wk[k][d.id] ?? [0])));
      return { media: r2(m), dispersione: r2(sd), gini: r2(gini), min: r2(Math.min(...v)), max: r2(Math.max(...v)), scostamentoMedioObiettivo: r2(avg(v.map(x => Math.abs(x - targets(cfg0).mensile)))), guidaBisettimanaleMaxMin: Math.round(Math.max(...f2)), guidaSettimanaleMaxMin: Math.round(Math.max(...wmax)) }; };
    out.push({ s, precedente: row('old'), nuovo: row('nw') });
  }
  const c = k => ({ precedente: r2(avg(out.map(r => r.precedente[k]))), nuovo: r2(avg(out.map(r => r.nuovo[k]))) });
  return { fail, righe: out, summary: { scenari: N, settimane: 4, autisti: 25, media: c('media'), dispersione: c('dispersione'), gini: c('gini'), minimo: c('min'), scostamentoMedioObiettivo: c('scostamentoMedioObiettivo'), guidaBisettimanaleMaxMin: { precedente: Math.max(...out.map(r => r.precedente.guidaBisettimanaleMaxMin)), nuovo: Math.max(...out.map(r => r.nuovo.guidaBisettimanaleMaxMin)) }, guidaSettimanaleMaxMin: { precedente: Math.max(...out.map(r => r.precedente.guidaSettimanaleMaxMin)), nuovo: Math.max(...out.map(r => r.nuovo.guidaSettimanaleMaxMin)) }, limiti: { guidaBisettimanaleMin: 5400, guidaSettimanaleMin: 3360 }, violazioniNormative: fail.length, nota: 'SIMULAZIONE: durate di guida stimate dal modello, non dati di tachigrafo reali.' } };
}

/** D: Multi-day, Street Turn e pernotto sugli STESSI 200 scenari. Ipotesi dichiarate: autorizzazione street turn 30 %, container idoneo 85 %, booking presente 70 %, compenso pernotto 30 € (NON il valore LTS reale), parametri di costo di COSTI. Baseline = rientro alla base senza street turn. */
export const IPOTESI_D = { streetTurnAutorizzato: 0.3, containerIdoneo: 0.85, bookingPresente: 0.7, pernottoCent: 3000, costi: COSTI };
export function partD(N = 200) {
  const cfg0 = applyCalibration({ ...DEFAULTS, navettaValue: IPOTESI.valoreNavetta }), rows = [], cat = {}, prog = [];
  for (let s = 1; s <= N; s++) {
    const sc = scenario52(s), r = rng(s * 131), plan = planTrips(sc.trips, sc.drivers, sc.env, cfg0), assign = Object.fromEntries(plan.byDriver.flatMap(b => b.trips.map(t => [t.id, b.driver.id])));
    const byNum = {}, trips = sc.trips.map(t => { const o = { ...t }; if (o.container) byNum[o.container] = { numero: o.container, compagnia: o.compagnia, formato: o.formato, condizioni: r() < IPOTESI_D.containerIdoneo ? 'idoneo' : 'da verificare', streetTurn: r() < IPOTESI_D.streetTurnAutorizzato ? { autorizzato: true, riferimento: 'AUT-' + s } : { autorizzato: false } }; if (o.operazione === 'carico' && r() < IPOTESI_D.bookingPresente) o.booking = 'BK' + o.id; return o; });
    const P = abbina(proposte(trips, { assign, drivers: sc.drivers, env: sc.env, cfg: cfg0, byNum, extras: { pernotto: IPOTESI_D.pernottoCent }, max: 100000 })), F = P.filter(p => p.fattibile);
    const nuovo = F.reduce((a, p) => a + p.scelta.costoAzienda, 0), vecchio = F.reduce((a, p) => a + (p.riferimento?.costoAzienda ?? p.scelta.costoAzienda), 0), km = x => F.reduce((a, p) => a + (x(p) ?? 0), 0);
    const st = F.filter(p => p.scelta.schema === 'street-turn'), pe = F.filter(p => p.scelta.opzione === 'pernotto');
    for (const p of F) { const tipo = p.scelta.schema === 'street-turn' ? 'street-turn' : p.scelta.opzione, k = p.compagnia + '|' + tipo; cat[k] = registraCombo(cat[k], { azienda: p.compagnia, tipo, id: s + ':' + p.a + '>' + p.b, risparmio: p.risparmio ?? 0, data: '2027-01-12' }) ?? cat[k]; }
    if ([10, 50, 100, 200].includes(s)) prog.push({ scenariOsservati: s, tipiAppresi: Object.values(cat).filter(e => statCombo(e).n >= 3).length, casiTotali: Object.values(cat).reduce((a, e) => a + e.es.length, 0), mediana: +(Object.values(cat).map(e => statCombo(e)).filter(x => x.n >= 3).reduce((a, x, _, A) => a + x.mediana / A.length, 0)).toFixed(2) });
    rows.push({ s, coppie: P.length, fattibili: F.length, streetTurn: st.length, pernotti: pe.length, costoPrecedente: +vecchio.toFixed(2), costoNuovo: +nuovo.toFixed(2), kmPrecedente: +km(p => p.riferimento?.km ?? p.scelta.km).toFixed(1), kmNuovo: +km(p => p.scelta.km).toFixed(1), incoerenze: F.filter(p => p.scelta.motivi.length || (p.scelta.opzione === 'pernotto' && p.scelta.compensoPernotto == null)).length + st.filter(p => !p.streetTurn.ammesso).length });
  }
  const T = k => rows.reduce((a, r) => a + r[k], 0), peggio = rows.filter(r => r.costoNuovo > r.costoPrecedente + 1e-9).length;
  return { rows, progressivo: prog, summary: { scenari: N, coppieAnalizzate: T('coppie'), coppieFattibili: T('fattibili'), streetTurnProposti: T('streetTurn'), pernottiProposti: T('pernotti'), costoVariabile: { precedente: +T('costoPrecedente').toFixed(2), nuovo: +T('costoNuovo').toFixed(2) }, km: { precedente: +T('kmPrecedente').toFixed(1), nuovo: +T('kmNuovo').toFixed(1) }, scenariCostoPeggiore: peggio, incoerenze: T('incoerenze'), ipotesi: IPOTESI_D } };
}

/** E: orizzonte mobile predittivo sugli STESSI 200 scenari (stesso piano di partenza). Baseline = strategia miope (rientra se possibile oggi, altrimenti pernotta). Ipotesi: compenso pernotto 30 € (non LTS reale), luoghi di riposo non dichiarati (→ da verificare), ore residue ignote (→ da verificare). */
export function partE(N = 200) {
  const cfg0 = applyCalibration({ ...DEFAULTS, navettaValue: IPOTESI.valoreNavetta }), rows = [];
  for (let s = 1; s <= N; s++) {
    const sc = scenario52(s), plan = planTrips(sc.trips, sc.drivers, sc.env, cfg0), t0 = sc.trips.map(t => t.data).sort()[0], R = { autisti: 0, confrontabili: 0, miopeNonFattibile: 0, nuovoNonFattibile: 0, anticipati: 0, successivi: 0, daVerificare: 0, costoM: 0, costoN: 0, kmM: 0, kmN: 0, nottiM: 0, nottiN: 0, idleM: 0, idleN: 0, incoerenze: 0 };
    for (const b of plan.byDriver) {
      const a = analizzaAutista({ driver: b.driver, trips: b.trips, env: sc.env, cfg: cfg0, extras: { pernotto: IPOTESI_D.pernottoCent }, da: t0, conMiope: true }); if (a.vuoto) continue;
      R.autisti++; if (a.stato === 'da-verificare') R.daVerificare++;
      if (!a.scelta) { R.nuovoNonFattibile++; continue; } if (!a.miope?.fattibile) { R.miopeNonFattibile++; continue; }
      R.confrontabili++; if (a.consiglio === 'pernotto-anticipato') R.anticipati++; if (a.consiglio === 'pernotto-successivo') R.successivi++;
      for (const [k, x] of [['M', a.miope], ['N', a.scelta]]) { R['costo' + k] += x.costo; R['km' + k] += x.km; R['notti' + k] += x.notti; R['idle' + k] += x.improduttivoMin; }
      if (a.scelta.costo > a.miope.costo + 1e-9 || (a.scelta.notti && a.scelta.compensoNonDisponibile)) R.incoerenze++;
    }
    rows.push({ s, ...Object.fromEntries(Object.entries(R).map(([k, v]) => [k, +(+v).toFixed(2)])) });
  }
  const T = k => +rows.reduce((a, r) => a + r[k], 0).toFixed(2);
  return { rows, summary: { scenari: N, autistiAnalizzati: T('autisti'), confrontabili: T('confrontabili'), miopeNonFattibile: T('miopeNonFattibile'), nuovoNonFattibile: T('nuovoNonFattibile'), pernottoAnticipatoConsigliato: T('anticipati'), pernottoSuccessivoConsigliato: T('successivi'), programmazioniDaVerificare: T('daVerificare'),
    costo: { miope: T('costoM'), nuovo: T('costoN') }, km: { miope: T('kmM'), nuovo: T('kmN') }, notti: { miope: T('nottiM'), nuovo: T('nottiN') }, improduttivoMin: { miope: T('idleM'), nuovo: T('idleN') }, incoerenze: T('incoerenze'), orizzonteGiorniMin: 7 } };
}
/** F: apprendimento dei tempi. Il modello sottostima/sovrastima i tempi di un fattore reale per autista (ipotesi lognormale attorno a 1.15); con n esiti osservati il fattore appreso corregge la scelta. Metrica: la sequenza scelta con il fattore appreso, valutata sul fattore vero. */
export function partF(N = 200) {
  const cfg0 = applyCalibration({ ...DEFAULTS, navettaValue: IPOTESI.valoreNavetta }), NS = [0, 3, 10, 30], acc = NS.map(n => ({ n, err: 0, infeasible: 0, extra: 0, c: 0 }));
  for (let s = 1; s <= N; s++) {
    const sc = scenario52(s), r = rng(s * 977), plan = planTrips(sc.trips, sc.drivers, sc.env, cfg0), t0 = sc.trips.map(t => t.data).sort()[0];
    const cand = plan.byDriver.filter(x => new Set(x.trips.map(t => t.data)).size >= 2).slice(0, 3);
    for (const b of cand) { const f = Math.min(1.45, Math.max(0.8, 1.15 * Math.exp(0.1 * (r() + r() + r() - 1.5) * 2))), args = { driver: b.driver, trips: b.trips, env: sc.env, cfg: cfg0, extras: { pernotto: IPOTESI_D.pernottoCent }, da: t0, conSequenze: true };
    const verit = analizzaAutista({ ...args, fattore: f }), ottimo = verit.scelta; if (!ottimo) continue; let e = null, k = 0;
    for (const [i, x] of acc.entries()) { while (k < NS[i]) { e = registraEsito(e, { id: 'o' + k, previsto: 100, reale: 100 * f * Math.exp(0.08 * (r() + r() - 1) * 2) }); k++; } const p = fattoreAppreso(e), pred = analizzaAutista({ ...args, fattore: p }), v = pred.scelta?.vec?.join(''), real = verit.sequenze.find(q => q.vec.join('') === v);
      x.c++; x.err += Math.abs(p - f); if (!real?.fattibile) x.infeasible++; else x.extra += real.costo - ottimo.costo; }
    }
  }
  return NS.map((n, i) => ({ esitiOsservati: n, erroreFattoreMedio: +(acc[i].err / (acc[i].c || 1)).toFixed(3), sequenzaNonFattibileNelReale: +(acc[i].infeasible / (acc[i].c || 1)).toFixed(3), costoExtraMedioVsOttimo: +(acc[i].extra / ((acc[i].c - acc[i].infeasible) || 1)).toFixed(2), casi: acc[i].c }));
}

if (import.meta.url === 'file://' + process.argv[1] && process.argv[4] === 'solo-E') { const e = partE(+process.argv[2] || 200), f = partF(+process.argv[2] || 200), fl = process.argv[3], j = JSON.parse((await import('node:fs')).readFileSync(fl)); j.E = e.summary; j.Eapprendimento = f; j.scenariE = e.rows; writeFileSync(fl, JSON.stringify(j, null, 1)); console.log(JSON.stringify({ E: e.summary, apprendimento: f }, null, 1)); }
else if (import.meta.url === 'file://' + process.argv[1] && process.argv[4] === 'solo-D') { const d = partD(+process.argv[2] || 200), f = process.argv[3], j = JSON.parse((await import('node:fs')).readFileSync(f)); j.D = d.summary; j.Dprogressivo = d.progressivo; j.scenariD = d.rows; writeFileSync(f, JSON.stringify(j, null, 1)); console.log(JSON.stringify({ D: d.summary, progressivo: d.progressivo }, null, 1)); }
else if (import.meta.url === 'file://' + process.argv[1]) {
  const N = +process.argv[2] || 200, a = partA(N), b = partB(N), c = partC(Math.max(4, Math.round(N / 16)));
  const d = partD(N), e = partE(N), res = { A: a.summary, B: b, C: c.summary, D: d.summary, Dprogressivo: d.progressivo, E: e.summary, Eapprendimento: partF(N) };
  console.log(JSON.stringify(res, null, 1));
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify({ ...res, scenariA: a.rows, scenariC: c.righe, scenariD: d.rows }, null, 1));
  const f = [...a.fail, ...c.fail]; if (f.length) { console.error(f.slice(0, 30).join('\n')); process.exit(1); }
}
