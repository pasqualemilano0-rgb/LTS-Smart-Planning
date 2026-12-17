import { planTrips, evaluate, normalizeTrip, travel, dayToDate, dayIndex, hm } from './engine.js';
import { risk, tsOf } from './containers.js';

const clone = o => structuredClone(o);
const mtOf = t => { const n = normalizeTrip(t); return n.start; };
const setStart = (t, start) => ({ ...t, data: dayToDate(Math.floor(start / 1440)), ora: String(Math.floor((start % 1440) / 60)).padStart(2, '0') + ':' + String(start % 60).padStart(2, '0') });
const byStart = (a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id));
const winOf = t => { if (!t.finestra) return null; const a = tsOf(t.finestra.da.slice(0, 10), t.finestra.da.slice(11, 16)), z = tsOf(t.finestra.a.slice(0, 10), t.finestra.a.slice(11, 16)); return a == null || z == null || z < a ? null : [a, z]; };
export const candidateStarts = (t, nominal, step = 30) => { const w = winOf(t); if (!w) return [nominal]; const out = new Set([nominal]); for (let s = w[0]; s <= w[1]; s += step) out.add(s); out.add(w[0]); out.add(w[1]); return [...out].filter(s => s >= w[0] && s <= w[1]).sort((a, b) => Math.abs(a - nominal) - Math.abs(b - nominal)); };

/** Street Turn: ammesso solo con autorizzazione esplicita della compagnia registrata sul container (con riferimento). */
export function streetTurns(trips, byNum, env, cfg, ctx = {}) {
  const A = trips.filter(t => !ctx.locked?.[t.id] && t.container && byNum[t.container]?.direzione === 'import' && byNum[t.container]?.streetTurn?.autorizzato && (!ctx.carrierAllows || ctx.carrierAllows(byNum[t.container].compagnia)) && String(byNum[t.container].streetTurn.riferimento || '').trim() && t.tipo === 'sgancio' === false);
  const B = trips.filter(t => !ctx.locked?.[t.id] && t.container && byNum[t.container]?.direzione === 'export' && byNum[t.container]?.pienoVuoto === 'vuoto');
  const cand = [], tr = (a, b) => travel(env, a, b);
  for (const a of A) for (const b of B) {
    const ca = byNum[a.container], cb = byNum[b.container]; if (a.id === b.id || ca.compagnia !== cb.compagnia || ca.formato !== cb.formato || a.compagnia !== b.compagnia || a.formato !== b.formato) continue;
    const X = a.destinazione, Y = b.destinazione, Di = a.riconsegna, De = b.ritiro, T = b.riconsegna;
    const xy = tr(X, Y), xd = Di ? tr(X, Di) : null, dy = tr(De, Y); if ([xy, xd, dy].some(v => v == null)) continue;
    const sa = mtOf(a), sb = mtOf(b), t1 = tr(a.ritiro, X); if (t1 == null || sa == null || sb == null) continue;
    const arr = sa + t1 + cfg.serviceDiretto + xy, yS = sb + dy; if (arr > yS + cfg.tolerance || yS - arr > 180) continue;
    const save = xd + dy - xy; if (save <= 0) continue;
    cand.push({ a, b, save, yS });
  }
  cand.sort((x, y) => y.save - x.save); const used = new Set(), out = [];
  for (const c of cand) { if (used.has(c.a.id) || used.has(c.b.id)) continue; used.add(c.a.id); used.add(c.b.id); out.push(c); }
  return out.map(({ a, b, save, yS }) => ({ save, a, b, merged: { ...a, id: a.id + '+' + b.id, tipo: 'diretto', via: [{ sito: b.destinazione, data: dayToDate(Math.floor(yS / 1440)), ora: String(Math.floor((yS % 1440) / 60)).padStart(2, '0') + ':' + String(yS % 60).padStart(2, '0') }], riconsegna: b.riconsegna, valore: a.valore != null && b.valore != null ? a.valore + b.valore : null, merged: [a.id, b.id], streetTurn: { da: a.id, a: b.id, container: a.container }, container: a.container } }));
}

const STRATS = [
  { id: 'base', nome: 'Base (come V2.1)', w: {}, ord: false, adv: false },
  { id: 'meno-vuoto', nome: 'Meno percorrenza a vuoto', w: { empty: 3 }, ord: false, adv: false },
  { id: 'equita', nome: 'Equità economica e di impegno', w: { econ: 2.5, hours: 2, burden: 2 }, ord: false, adv: false },
  { id: 'scadenze', nome: 'Scadenze e penali per prime', w: {}, ord: true, adv: false },
  { id: 'avanzata', nome: 'Combinazioni, Street Turn e più giorni', w: {}, ord: true, adv: true },
  { id: 'avanzata-equa', nome: 'Combinazioni avanzate, equità economica e di impegno', w: { econ: 2.5, hours: 2, burden: 2 }, ord: true, adv: true },
  { id: 'avanzata-tutto', nome: 'Combinazioni avanzate, meno vuoto ed equità', w: { empty: 2, econ: 2, hours: 1.5, burden: 1.5 }, ord: true, adv: true },
  { id: 'avanzata-vuoto', nome: 'Combinazioni avanzate, meno vuoto', w: { empty: 3 }, ord: true, adv: true },
];
export const strategyList = () => STRATS.map(({ id, nome }) => ({ id, nome }));

export function planMetrics(plan, ctx) {
  const k = plan.kpi; let pen = 0, unk = 0, late = 0;
  for (const b of plan.byDriver) for (const x of b.ev.per) { const t = b.trips.find(y => y.id === x.id), ids = t.merged || [t.id]; const c = ctx.byNum[t.container]; if (!c) continue; const r = risk(c, ctx.now, x.end); pen += r.expo; if (r.unknown) unk++; if (r.level === 'bad') late++; }
  let unRisk = 0; for (const u of plan.unassigned) { const t = ctx.byId[u.id] || ctx.trips.find(y => y.id === u.id); const c = t && ctx.byNum[t.container]; if (c) { const r = risk(c, ctx.now, mtOf(t) + 1440); if (r.level !== 'ok') unRisk++; if (r.unknown) unk++; pen += r.expo; } }
  const comboFail = plan.byDriver.reduce((s, b) => s + b.trips.filter(t => ctx.comboBad?.(t)).length, 0);
  const earns = plan.byDriver.map(b => b.ev.earn), me = earns.reduce((a, x) => a + x, 0) / (earns.length || 1), cv = me > 0 ? k.stdEarn / me : 0;
  const m = { cvGuadagno: +cv.toFixed(4), assegnati: k.assigned, nonAssegnati: plan.unassigned.length, vuotoMin: k.emptyMin, attesaMin: k.waitMin, stdGuadagno: +k.stdEarn.toFixed(2), stdOre: +k.stdHours.toFixed(2), aRischio: k.atRisk, penale: +pen.toFixed(2), penaleIncognita: unk, scadenzeInRischio: unRisk + late, comboFail };
  m.score = +(m.nonAssegnati * 1000 + m.penale + unRisk * 200 + late * 100 + unk * 20 + m.vuotoMin / 60 * 3 + m.cvGuadagno * 150 + m.stdOre * 20 + m.aRischio * 5 + m.attesaMin / 60 + comboFail * 20).toFixed(2);
  return m;
}

function runOne(S, trips0, drivers, env, cfg, ctx, opts) {
  const w = { ...cfg.weights, ...Object.fromEntries(Object.entries(S.w).map(([k, v]) => [k, (cfg.weights?.[k] ?? 1) * v])) };
  const c2 = { ...cfg, weights: w }; let trips = clone(trips0), notes = [];
  if (S.ord) trips = trips.map(t => { const c = ctx.byNum[t.container]; if (!c) return t; const r = risk(c, mtOf(t) ?? ctx.now); return r.level !== 'ok' ? { ...t, priorita: 'alta' } : t; });
  let merges = [];
  if (S.adv) { merges = streetTurns(trips, ctx.byNum, env, c2, { ...ctx, locked: opts.locks }); const drop = new Set(merges.flatMap(m => [m.a.id, m.b.id])); trips = [...trips.filter(t => !drop.has(t.id)), ...merges.map(m => m.merged)]; }
  const mk = () => planTrips(trips, drivers, env, c2, { locks: opts.locks });
  let plan = mk();
  if (merges.length) { const bad = new Set(plan.unassigned.map(u => u.id)), back = merges.filter(m => bad.has(m.merged.id)); if (back.length) { const ids = new Set(back.map(m => m.merged.id)); trips = [...trips.filter(t => !ids.has(t.id)), ...back.flatMap(m => [m.a, m.b])]; merges = merges.filter(m => !ids.has(m.merged.id)); plan = mk(); } }
  if (merges.length) notes.push(merges.length + ' Street Turn applicati (' + Math.round(merges.reduce((s, m) => s + m.save, 0)) + ' min di percorrenza a vuoto evitati, stimati)');
  if (S.adv) { const r = flexible(plan, trips, drivers, env, c2, ctx, opts); if (r) { plan = r.plan; trips = r.trips; notes.push(...r.notes); } }
  plan.merges = merges.map(m => ({ a: m.a.id, b: m.b.id, id: m.merged.id, save: m.save, container: m.merged.container }));
  return { plan, trips, notes };
}

/** Più giorni / finestre di disponibilità: sposta solo viaggi con finestra, convalidando ogni sequenza con il motore normativo. */
function flexible(plan, trips, drivers, env, cfg, ctx, opts) {
  const flex = trips.filter(t => winOf(t)); if (!flex.length) return null;
  const notes = []; const seqs = Object.fromEntries(plan.byDriver.map(b => [b.driver.id, b.trips.map(t => normalizeTrip(t))]));
  const cur = Object.fromEntries(plan.byDriver.map(b => [b.driver.id, b.ev])); const T = Object.fromEntries(trips.map(t => [t.id, t])); const moved = {}; let placed = 0, shifted = 0;
  const cost = e => e.empty + e.wait;
  for (const u of plan.unassigned) {
    const t0 = T[u.id]; if (!t0 || !winOf(t0) || opts.locks?.[t0.id]) continue; const nom = mtOf(t0); let best = null;
    for (const d of drivers) for (const s of candidateStarts(t0, nom, 30)) { const t = normalizeTrip(setStart(t0, s)); const arr = [...(seqs[d.id] || []), t].sort(byStart); const e = evaluate(d, arr, env, cfg); if (!e.ok) continue; const c = cost(e) - (cur[d.id] ? cost(cur[d.id]) : 0) + Math.abs(s - nom) / 60; if (!best || c < best.c) best = { c, d, s, arr, e }; }
    if (best) { seqs[best.d.id] = best.arr; cur[best.d.id] = best.e; moved[t0.id] = best.s; placed++; }
  }
  for (const b of plan.byDriver) for (const t of [...(seqs[b.driver.id] || [])]) {
    const t0 = T[t.id]; if (!t0 || !winOf(t0) || opts.locks?.[t.id] || moved[t.id] != null && false) continue; const nom = moved[t.id] ?? t.start;
    for (const s of candidateStarts(t0, t.start, 30)) { if (s === t.start) continue; const t2 = normalizeTrip(setStart(t0, s)), arr = (seqs[b.driver.id]).map(x => (x.id === t.id ? t2 : x)).sort(byStart), e = evaluate(b.driver, arr, env, cfg); if (e.ok && cost(e) + 10 < cost(cur[b.driver.id])) { seqs[b.driver.id] = arr; cur[b.driver.id] = e; moved[t.id] = s; shifted++; break; } }
  }
  if (!placed && !shifted) return null;
  const t2 = trips.map(t => (moved[t.id] != null ? { ...setStart(t, moved[t.id]), spostatoDa: t.ora } : t));
  const locks = Object.fromEntries(Object.entries(seqs).flatMap(([d, a]) => a.map(t => [t.id, d]))); const p2 = planTrips(t2, drivers, env, cfg, { locks: { ...locks, ...opts.locks } });
  if (p2.unassigned.length > plan.unassigned.length - placed || p2.unassigned.some(u => u.code === 'BLOCCO_NON_VALIDO')) return null;
  if (placed) notes.push(placed + ' viaggi collocati scegliendo un altro orario/giorno nella finestra di disponibilità');
  if (shifted) notes.push(shifted + ' viaggi spostati nella finestra per ridurre vuoto e attese');
  return { plan: p2, trips: t2, notes };
}

export function comboAnalysis(plan, ctx = {}) {
  const out = [];
  for (const b of plan.byDriver) { const tr = b.trips, per = b.ev.per;
    for (let i = 1; i < per.length; i++) { const a = tr[i - 1], c = tr[i], pa = per[i - 1], pc = per[i], tp = [];
      if (a.merged || c.merged) { if (a.streetTurn) tp.push('Street Turn'); }
      const da = ctx.byNum?.[a.container]?.direzione, dc = ctx.byNum?.[c.container]?.direzione;
      if (da === 'import' && dc === 'export') tp.push('Import + export');
      if (a.operazione === 'scarico' && c.operazione === 'carico' && a.destinazione === c.ritiro) tp.push('Scarico + carico');
      if (a.tipo === 'sgancio' && (c.ritiro === a.destinazione || c.recupero)) tp.push('Sgancio + aggancio');
      if (a.ritiro === c.ritiro) tp.push('Ritiri multipli');
      if (a.riconsegna && a.riconsegna === c.riconsegna) tp.push('Riconsegne combinate');
      if (pc.empty > 0 && pc.empty < 20) tp.push('Concatenato (vuoto < 20 min)');
      if (tp.length) out.push({ driver: b.driver.id, nome: b.driver.nome, a: a.id, b: c.id, tipi: tp, vuoto: pc.empty, attesa: pc.begin - pc.arr });
    }
    for (const n of b.ev.navs) out.push({ driver: b.driver.id, nome: b.driver.nome, a: n.trip, b: n.trip, tipi: [n.credited ? 'Navetta Napoli–Salerno (conteggiata)' : 'Navetta (non conteggiata: già una nel giorno)'], vuoto: 0, attesa: 0 });
  }
  return out;
}

/** Confronta le strategie e propone la migliore; ogni piano passa dal motore normativo. */
export function runStrategies(trips, drivers, env, cfg, ctx0 = {}, opts = {}) {
  const ctx = { now: Math.floor(Date.now() / 60000), byNum: {}, ...ctx0 }; ctx.trips = trips; ctx.byId = Object.fromEntries(trips.map(t => [t.id, t]));
  const res = STRATS.filter(s => !opts.only || opts.only.includes(s.id)).map(S => { const r = runOne(S, trips, drivers, env, cfg, ctx, opts); return { id: S.id, nome: S.nome, plan: r.plan, trips: r.trips, notes: r.notes, m: planMetrics(r.plan, ctx) }; });
  const best = res.reduce((b, r) => (r.m.score < b.m.score - 1e-9 ? r : b), res[0]), base = res.find(r => r.id === 'base') || res[0];
  const d = (k, un) => { const v = best.m[k] - base.m[k]; return v === 0 ? null : (v < 0 ? '−' : '+') + Math.abs(v).toFixed(k.startsWith('std') ? 2 : 0) + un; };
  const why = [];
  if (best.id === base.id) why.push('La strategia di base ottiene già il punteggio migliore: nessuna alternativa riduce non assegnati, penali, vuoto e squilibri senza peggiorare altri indicatori.');
  else {
    why.push('Scelta “' + best.nome + '” (punteggio ' + best.m.score + ' contro ' + base.m.score + ' della base).');
    for (const [k, l, u] of [['nonAssegnati', 'viaggi non assegnati', ''], ['vuotoMin', 'percorrenza a vuoto', ' min'], ['stdGuadagno', 'dispersione dei guadagni', ' €'], ['stdOre', 'dispersione delle ore', ' h'], ['penale', 'penali stimate', ' €'], ['aRischio', 'viaggi a rischio ritardo', '']]) { const x = d(k, u); if (x) why.push(l + ': ' + x + ' rispetto alla base'); }
    why.push(...best.notes);
  }
  why.push('Vincoli normativi, di compatibilità e di apertura dei terminal sono verificati dal motore su ogni strategia: gli indicatori non possono migliorare violandoli.');
  return { best, base, risultati: res, why, combos: comboAnalysis(best.plan, ctx) };
}
