import { planTrips, evaluate, normalizeTrip, travel, dayToDate, dayIndex, hm, rng, compat } from './engine.js';
import { risk, tsOf, presumed } from './containers.js';
import { reuseEval } from './flow.js';
import {porto38} from './operativo38.mjs';

const clone = o => structuredClone(o);
const mtOf = t => { const n = normalizeTrip(t); return n.start; };
export const setStart = (t, start) => ({ ...t, data: dayToDate(Math.floor(start / 1440)), ora: String(Math.floor((start % 1440) / 60)).padStart(2, '0') + ':' + String(start % 60).padStart(2, '0') });
const byStart = (a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id));
const winOf = t => { if (!t.finestra) return null; const a = tsOf(t.finestra.da.slice(0, 10), t.finestra.da.slice(11, 16)), z = tsOf(t.finestra.a.slice(0, 10), t.finestra.a.slice(11, 16)); return a == null || z == null || z < a ? null : [a, z]; };
export const candidateStarts = (t, nominal, step = 30) => { const w = winOf(t); if (!w) return [nominal]; const out = new Set([nominal]); for (let s = w[0]; s <= w[1]; s += step) out.add(s); out.add(w[0]); out.add(w[1]); return [...out].filter(s => s >= w[0] && s <= w[1]).sort((a, b) => Math.abs(a - nominal) - Math.abs(b - nominal)); };

/** Street Turn: ammesso solo con autorizzazione esplicita della compagnia registrata sul container (con riferimento). */
export function streetTurns(trips, byNum, env, cfg, ctx = {}) {
  const A = trips.filter(t => !ctx.locked?.[t.id] && t.container && byNum[t.container]?.direzione === 'import' && byNum[t.container]?.streetTurn?.autorizzato && (!ctx.carrierAllows || ctx.carrierAllows(byNum[t.container].compagnia)) && String(byNum[t.container].streetTurn.riferimento || '').trim() && t.tipo === 'sgancio' === false && !t.accettazione);
  const B = trips.filter(t => !ctx.locked?.[t.id] && t.container && byNum[t.container]?.direzione === 'export' && byNum[t.container]?.pienoVuoto === 'vuoto');
  const cand = [], tr = (a, b) => travel(env, a, b);
  for (const a of A) for (const b of B) {
    const ca = byNum[a.container], cb = byNum[b.container]; if (a.id === b.id || (cfg.operativo38&&(porto38(a)||porto38(b))) || !reuseEval(a, b, { byNum, carrierAllows: ctx.carrierAllows }).ok || ca.compagnia !== cb.compagnia || ca.formato !== cb.formato || a.compagnia !== b.compagnia || a.formato !== b.formato) continue;
    const X = a.destinazione, Y = b.destinazione, Di = a.riconsegna, De = b.ritiro, T = b.riconsegna;
    const xy = tr(X, Y), xd = Di ? tr(X, Di) : null, dy = tr(De, Y); if ([xy, xd, dy].some(v => v == null)) continue;
    const sa = mtOf(a), sb = mtOf(b), t1 = tr(a.ritiro, X); if (t1 == null || sa == null || sb == null) continue;
    const arr = sa + t1 + cfg.serviceDiretto + xy, yS = sb + dy; if (arr > yS + cfg.tolerance || yS - arr > 180) continue;
    const save = xd + dy - xy; if (save <= 0) continue;
    cand.push({ a, b, save, yS });
  }
  cand.sort((x, y) => y.save - x.save); const used = new Set(), out = [];
  for (const c of cand) { if (used.has(c.a.id) || used.has(c.b.id)) continue; used.add(c.a.id); used.add(c.b.id); out.push(c); }
  return out.map(({ a, b, save, yS }) => ({ save, a, b, merged: { ...a, id: a.id + '+' + b.id, tipo: 'diretto', via: [{ sito: b.destinazione, data: dayToDate(Math.floor(yS / 1440)), ora: String(Math.floor((yS % 1440) / 60)).padStart(2, '0') + ':' + String(yS % 60).padStart(2, '0') }], riconsegna: b.riconsegna, valore: a.valore != null && b.valore != null ? a.valore + b.valore : null, dh: false, accettazione: b.accettazione, merged: [a.id, b.id], streetTurn: { da: a.id, a: b.id, container: a.container }, container: a.container } }));
}

const STRATS = [
  { id: 'base', nome: 'Base (come V2.1)', w: {}, ord: false, adv: false },
  { id: 'meno-vuoto', nome: 'Meno percorrenza a vuoto', w: { empty: 3 }, ord: false, adv: false },
  { id: 'equita', nome: 'Equità economica e di impegno', w: { econ: 2.5, hours: 2, burden: 2 }, ord: false, adv: false },
  { id: 'scadenze', nome: 'Scadenze e penali per prime', w: {}, ord: true, adv: false },
  { id: 'avanzata', nome: 'Combinazioni, Street Turn e più giorni', w: {}, ord: true, adv: true },
  { id: 'avanzata-equa', nome: 'Combinazioni avanzate, equità economica e di impegno', w: { econ: 2.5, hours: 2, burden: 2 }, ord: true, adv: true },
  { id: 'avanzata-tutto', nome: 'Combinazioni avanzate, meno vuoto ed equità', w: { empty: 2, econ: 2, hours: 1.5, burden: 1.5 }, ord: true, adv: true },
  { id: 'rolling', nome: 'Rolling horizon (giorno per giorno)', w: {}, ord: true, adv: false, alg: 'rolling' },
  { id: 'rolling-avanzata', nome: 'Rolling horizon con combinazioni avanzate', w: { empty: 2, econ: 2, hours: 1.5, burden: 1.5 }, ord: true, adv: true, alg: 'rolling' },
  { id: 'alns', nome: 'ALNS (distruzione/ricostruzione) su strategia avanzata', w: { empty: 2, econ: 2, hours: 1.5, burden: 1.5 }, ord: true, adv: true, alg: 'alns' },
  { id: 'equita-compensi', nome: 'Equità dei compensi con riequilibrio (V3.6)', w: { econ: 2.5, hours: 2, burden: 2 }, ord: true, adv: false, eq: true },
  { id: 'completa-v36', nome: 'Combinazioni avanzate, meno vuoto, equità e riequilibrio (V3.6)', w: { empty: 2, econ: 2.5, hours: 1.5, burden: 1.5 }, ord: true, adv: true, eq: true },
  { id: 'avanzata-vuoto', nome: 'Combinazioni avanzate, meno vuoto', w: { empty: 3 }, ord: true, adv: true },
];
export const strategyList = () => STRATS.map(({ id, nome }) => ({ id, nome }));

export function planMetrics(plan, ctx) {
  const k = plan.kpi; let pen = 0, unk = 0, late = 0;
  for (const b of plan.byDriver) for (const x of b.ev.per) { const t = b.trips.find(y => y.id === x.id), ids = t.merged || [t.id]; const c = ctx.byNum[t.container]; if (!c) continue; const r = risk(c, ctx.now, x.end); pen += r.expo; if (r.unknown) unk++; if (r.level === 'bad') late++; }
  let unRisk = 0; for (const u of plan.unassigned) { const t = ctx.byId[u.id] || ctx.trips.find(y => y.id === u.id); const c = t && ctx.byNum[t.container]; if (c) { const r = risk(c, ctx.now, mtOf(t) + 1440); if (r.level !== 'ok') unRisk++; if (r.unknown) unk++; pen += r.expo; } }
  let presunti = 0; for (const b of plan.byDriver) for (const x of b.ev.per) { const t = b.trips.find(y => y.id === x.id), c = ctx.byNum[t.container]; if (c && presumed(c, x.begin)) presunti++; }
  const comboFail = plan.byDriver.reduce((s, b) => s + b.trips.filter(t => ctx.comboBad?.(t)).length, 0);
  const earns = plan.byDriver.map(b => b.ev.earn), me = earns.reduce((a, x) => a + x, 0) / (earns.length || 1), cv = me > 0 ? k.stdEarn / me : 0;
  const m = { cvGuadagno: +cv.toFixed(4), assegnati: k.assigned, nonAssegnati: plan.unassigned.length, vuotoMin: k.emptyMin, attesaMin: k.waitMin, stdGuadagno: +k.stdEarn.toFixed(2), stdOre: +k.stdHours.toFixed(2), aRischio: k.atRisk, penale: +pen.toFixed(2), penaleIncognita: unk, scadenzeInRischio: unRisk + late, comboFail, presunti, trattenuti: plan.held || 0 };
  m.score = +(m.nonAssegnati * 1000 + m.penale + unRisk * 200 + late * 100 + unk * 20 + m.vuotoMin / 60 * 3 + m.cvGuadagno * 150 + m.stdOre * 20 + m.aRischio * 5 + m.attesaMin / 60 + comboFail * 20 + presunti * 300).toFixed(2);
  return m;
}

const dispOf = c => { const v = c?.dispConfermata || c?.dispPrevista; return v ? tsOf(String(v).slice(0, 10), String(v).slice(11, 16)) : null; };
/** Nessun ritiro prima della disponibilità: sposta dentro la finestra consentita, altrimenti il viaggio resta escluso (non confermabile). */
export function availAdjust(trips, byNum) {
  const held = [], ok = trips.map(t => {
    const c0 = byNum[t.container], dep = c0 && (c0.depositiAutorizzati?.length ? c0.depositiAutorizzati : c0.riconsegnaA ? [c0.riconsegnaA] : null);
    if (c0 && t.operazione === 'scarico' && t.riconsegna && dep && !dep.includes(t.riconsegna)) { held.push({ id: t.id, code: 'RICONSEGNA_NON_AUTORIZZATA', reason: 'riconsegna del vuoto presso struttura non autorizzata per il container' }); return null; }
    const d = dispOf(byNum[t.container]), st = mtOf(t); if (d == null || st == null) return t;
    if (st >= d) { const w0 = winOf(t); return w0 && w0[0] < d ? { ...t, finestra: { ...t.finestra, da: new Date(d * 60000).toISOString().slice(0, 16) } } : t; }
    const w = winOf(t); if (w && d <= w[1]) return { ...setStart(t, d), finestra: { ...t.finestra, da: new Date(d * 60000).toISOString().slice(0, 16) }, spostatoDa: t.ora }; held.push({ id: t.id, code: 'DISPONIBILITA_NON_CONFERMATA', reason: 'ritiro previsto prima della disponibilità del container (' + new Date(d * 60000).toISOString().slice(0, 16).replace('T', ' ') + '): nessun ritiro basato su disponibilità presunta' }); return null;
  }).filter(Boolean);
  return { trips: ok, held };
}
function runOne(S, trips0, drivers, env, cfg, ctx, opts) {
  const av = availAdjust(trips0, ctx.byNum); trips0 = av.trips;
  const w = { ...cfg.weights, ...Object.fromEntries(Object.entries(S.w).map(([k, v]) => [k, (cfg.weights?.[k] ?? 1) * v])) };
  const c2 = { ...cfg, weights: w }; let trips = clone(trips0), notes = [];
  if (S.ord) trips = trips.map(t => { const c = ctx.byNum[t.container]; if (!c) return t; const r = risk(c, mtOf(t) ?? ctx.now); return r.level !== 'ok' ? { ...t, priorita: 'alta' } : t; });
  let merges = [];
  if (S.adv) { merges = streetTurns(trips, ctx.byNum, env, c2, { ...ctx, locked: opts.locks }); const drop = new Set(merges.flatMap(m => [m.a.id, m.b.id])); trips = [...trips.filter(t => !drop.has(t.id)), ...merges.map(m => m.merged)]; }
  const mk = () => (S.alg === 'rolling' ? rolling(trips, drivers, env, c2, opts.locks) : planTrips(trips, drivers, env, c2, { locks: opts.locks }));
  let plan = mk();
  if (merges.length) { const bad = new Set(plan.unassigned.map(u => u.id)), back = merges.filter(m => bad.has(m.merged.id)); if (back.length) { const ids = new Set(back.map(m => m.merged.id)); trips = [...trips.filter(t => !ids.has(t.id)), ...back.flatMap(m => [m.a, m.b])]; merges = merges.filter(m => !ids.has(m.merged.id)); plan = mk(); } }
  if (merges.length) notes.push(merges.length + ' Street Turn applicati (' + Math.round(merges.reduce((s, m) => s + m.save, 0)) + ' min di percorrenza a vuoto evitati, stimati)');
  if (S.adv) { const r = flexible(plan, trips, drivers, env, c2, ctx, opts); if (r) { plan = r.plan; trips = r.trips; notes.push(...r.notes); } }
  if (S.eq) { const r = equalize(plan, trips, drivers, env, c2, opts); if (r) { plan = r.plan; notes.push('Riequilibrio compensi: ' + r.moved + ' viaggi spostati tra autisti (convalidati dal motore normativo)'); } }
  if (S.alg === 'alns') { const r = alns(plan, trips, drivers, env, c2, opts, opts.seed ?? 1, opts.alnsIters ?? 10); if (r) { plan = r; notes.push('ALNS: soluzione migliorata rispetto alla costruzione iniziale'); } }
  plan.unassigned = [...plan.unassigned, ...av.held]; plan.held = av.held.length;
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
  const res = STRATS.filter(s => !opts.only || opts.only.includes(s.id)).map(S => { const t0 = Date.now(), r = runOne(S, trips, drivers, env, cfg, ctx, opts); return { id: S.id, nome: S.nome, ms: Date.now() - t0, plan: r.plan, trips: r.trips, notes: r.notes, m: planMetrics(r.plan, ctx) }; });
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

/** Rolling horizon: si pianifica un giorno alla volta, congelando le assegnazioni dei giorni precedenti. */
export function rolling(trips, drivers, env, cfg, locks = {}) {
  const nt = trips.map(normalizeTrip), days = [...new Set(nt.map(t => Math.floor((t.start ?? 0) / 1440)))].sort((a, b) => a - b);
  let assign = { ...locks }, plan = null;
  for (const d of days) { const sub = trips.filter(t => Math.floor((normalizeTrip(t).start ?? 0) / 1440) <= d); plan = planTrips(sub, drivers, env, cfg, { locks: assign }); assign = { ...locks, ...Object.fromEntries(plan.byDriver.flatMap(b => b.trips.map(t => [t.id, b.driver.id]))) }; }
  return planTrips(trips, drivers, env, cfg, { locks: assign });
}
const stdv = a => { const m = a.reduce((s, x) => s + x, 0) / (a.length || 1); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length || 1)); };
/** ALNS: distrugge una parte del piano (casuale + stesso giorno), ricostruisce per inserimento al minimo costo, accetta se migliora. Ogni sequenza è validata da evaluate. */
/** V3.6 — riequilibrio dei compensi: sposta/scambia viaggi tra il più ricco e il più povero, accetta solo se il motore normativo convalida entrambe le sequenze e il costo (dispersione compensi + vuoto + attese) cala. */
export function equalize(plan, trips, drivers, env, cfg, opts = {}) {
  const locks = opts.locks || {}, T = Object.fromEntries(trips.map(t => [t.id, normalizeTrip(t)])), D = Object.fromEntries(drivers.map(d => [d.id, d]));
  const seq = Object.fromEntries(plan.byDriver.map(b => [b.driver.id, b.trips.map(t => T[t.id] || normalizeTrip(t))])), ev = Object.fromEntries(plan.byDriver.map(b => [b.driver.id, b.ev]));
  const dc = e => (e.empty / 60) * 3 + e.wait / 60, cost = E => 6 * stdv(Object.values(E).map(e => e.earn)) / 10 + Object.values(E).reduce((s, e) => s + dc(e), 0) / 4 + stdv(Object.values(E).map(e => e.engaged / 60));
  let best = cost(ev), moved = 0;
  for (let it = 0; it < (opts.eqIters ?? 30); it++) {
    const ids = Object.keys(ev).sort((x, y) => ev[y].earn - ev[x].earn), his = ids.slice(0, 4), los = ids.filter(i => !D[i]?.indisponibile?.length).slice(-8).reverse();
    let found = null;
    for (const hi of his) for (const lo of los) {
      if (hi === lo || ev[hi].earn - ev[lo].earn < 1) continue;
      for (const t of seq[hi]) {
        if (locks[t.id] || t.merged || !compat(D[lo], t)) continue;
        const b = [...seq[lo], t].sort((x, y) => x.start - y.start), a = seq[hi].filter(x => x.id !== t.id), eb = evaluate(D[lo], b, env, cfg); if (!eb.ok) continue;
        const ea = evaluate(D[hi], a, env, cfg); if (ea.ok) { const c = cost({ ...ev, [hi]: ea, [lo]: eb }); if (c < best - 1e-9 && (!found || c < found.c)) found = { hi, lo, a, b, ea, eb, c }; }
        for (const u of seq[lo]) { if (locks[u.id] || u.merged || (u.valore || 0) >= (t.valore || 0) || !compat(D[hi], u)) continue; const a2 = [...a, u].sort((x, y) => x.start - y.start), b2 = b.filter(x => x.id !== u.id), ea2 = evaluate(D[hi], a2, env, cfg), eb2 = ea2.ok ? evaluate(D[lo], b2, env, cfg) : null; if (!ea2.ok || !eb2.ok) continue; const c = cost({ ...ev, [hi]: ea2, [lo]: eb2 }); if (c < best - 1e-9 && (!found || c < found.c)) found = { hi, lo, a: a2, b: b2, ea: ea2, eb: eb2, c }; }
      }
    }
    if (!found) break; seq[found.hi] = found.a; seq[found.lo] = found.b; ev[found.hi] = found.ea; ev[found.lo] = found.eb; best = found.c; moved++;
  }
  if (!moved) return null;
  const asg = Object.fromEntries(Object.entries(seq).flatMap(([d, v]) => v.map(t => [t.id, d]))), p2 = planTrips(trips, drivers, env, cfg, { locks: { ...asg, ...locks } });
  return p2.unassigned.length <= plan.unassigned.length ? { plan: p2, moved } : null;
}
export function alns(plan, trips, drivers, env, cfg, opts, seed, iters) {
  const r = rng(seed * 7919 + 13), locks = opts.locks || {}, T = Object.fromEntries(trips.map(t => [t.id, normalizeTrip(t)]));
  const seq = Object.fromEntries(plan.byDriver.map(b => [b.driver.id, b.trips.map(t => T[t.id] || normalizeTrip(t))])), ev = Object.fromEntries(plan.byDriver.map(b => [b.driver.id, b.ev]));
  let un = plan.unassigned.filter(u => T[u.id] && !['DATI', 'PERCORRENZA', 'PORTO_CHIUSO', 'IMPOSSIBILE_DA_SOLO', 'NESSUN_MEZZO_COMPATIBILE', 'BLOCCO_NON_VALIDO'].includes(u.code)).map(u => u.id);
  const fixed = new Set(plan.unassigned.filter(u => !un.includes(u.id)).map(u => u.id));
  const dc = e => (e.empty / 60) * 3 + e.wait / 60, cost = (E, nu) => nu * 1000 + Object.values(E).reduce((s, e) => s + dc(e), 0) + 5 * stdv(Object.values(E).map(e => e.earn)) + 10 * stdv(Object.values(E).map(e => e.engaged / 60));
  let best = cost(ev, un.length + fixed.size), cur = { seq, ev, un }, improved = false;
  for (let it = 0; it < iters; it++) {
    const S2 = Object.fromEntries(Object.entries(cur.seq).map(([k, v]) => [k, [...v]])), E2 = { ...cur.ev };
    const all = Object.entries(S2).flatMap(([d, v]) => v.map(t => [d, t])).filter(([, t]) => !locks[t.id] && !t.merged);
    const k = Math.min(all.length, Math.max(3, Math.floor(all.length * 0.12))), pivot = all.length ? all[Math.floor(r() * all.length)][1] : null, rem = [];
    const pool = r() < 0.5 && pivot ? all.filter(([, t]) => Math.floor(t.start / 1440) === Math.floor(pivot.start / 1440)) : all;
    for (let j = 0; j < k && pool.length; j++) { const i = Math.floor(r() * pool.length), [d, t] = pool.splice(i, 1)[0]; if (!S2[d].includes(t)) continue; S2[d] = S2[d].filter(x => x.id !== t.id); rem.push(t.id); }
    for (const d of Object.keys(S2)) if (rem.length) E2[d] = evaluate(drivers.find(x => x.id === d), S2[d], env, cfg);
    const retry = cur.un.length > 10 ? cur.un.filter(() => r() < 10 / cur.un.length) : cur.un, keepUn = cur.un.filter(x => !retry.includes(x)), rest = [], order = [...rem, ...retry].map(id => T[id]).sort((a, b) => a.start - b.start);
    for (const t of order) {
      let bestI = null;
      for (const d of drivers) { if (!compat(d, t)) continue; const arr = [...S2[d.id], t].sort((a, b) => a.start - b.start), e = evaluate(d, arr, env, cfg); if (!e.ok) continue; const dl = dc(e) - dc(E2[d.id]) + Math.abs((e.earn - E2[d.id].earn)) * 0 + (E2[d.id].earn + (t.valore || 0)) * 0.02; if (!bestI || dl < bestI.dl) bestI = { d, arr, e, dl }; }
      if (bestI) { S2[bestI.d.id] = bestI.arr; E2[bestI.d.id] = bestI.e; } else rest.push(t.id);
    }
    const un2 = [...keepUn, ...rest], c2 = cost(E2, un2.length + fixed.size);
    if (c2 <= best) { if (c2 < best - 1e-9) improved = true; best = c2; cur = { seq: S2, ev: E2, un: un2 }; }
  }
  if (!improved) return null;
  const asg = Object.fromEntries(Object.entries(cur.seq).flatMap(([d, v]) => v.map(t => [t.id, d]))), p2 = planTrips(trips, drivers, env, cfg, { locks: { ...asg, ...locks } });
  return p2.unassigned.length <= plan.unassigned.length ? p2 : null;
}

/** Applica un evento a COPIE dei dati (nessun effetto sugli originali). Ritardo = appuntamento spostato; attesa/rientro = durata aggiunta al viaggio. */
export function applicaEvento({ trips, drivers, env, byNum = {} }, e) {
  let T = trips.map(t => ({ ...t })), D = drivers.map(d => ({ ...d })); byNum = { ...byNum };
  const ids = e.tripIds ?? [e.tripId], min = Math.max(0, +e.minuti || 0), piu = k => { T = T.map(t => (ids.includes(t.id) ? { ...t, [k]: (t[k] || 0) + min } : t)); }, luoghi = f => { const L = env.locations.map(l => (l.id === e.sito ? f(l) : l)); env = { ...env, locations: L, loc: Object.fromEntries(L.map(l => [l.id, l])) }; };
  if (e.tipo === 'ritardo') T = T.map(t => (t.id === e.tripId ? { ...setStart(t, mtOf(t) + (+e.minuti || 0)), spostatoDa: t.ora } : t));
  else if (e.tipo === 'attesa_cliente') piu('attesaExtra');
  else if (e.tipo === 'ritardo_rientro') piu('ritardoFine');
  else if (e.tipo === 'autista_indisponibile') D = D.map(d => (d.id === e.driverId ? { ...d, indisponibile: [...(d.indisponibile || []), e.data] } : d));
  else if (e.tipo === 'terminal_chiuso') luoghi(l => ({ ...l, chiusure: [...(l.chiusure || []), { data: e.data, da: e.da ?? null, a: e.a ?? null, motivo: e.motivo || 'chiusura comunicata' }] }));
  else if (e.tipo === 'container_non_disponibile') byNum[e.numero] = { ...byNum[e.numero], dispPrevista: e.fino, dispConfermata: undefined };
  else if (e.tipo === 'cutoff') T = T.map(t => (t.booking === e.booking && t.accettazione ? { ...t, accettazione: { ...t.accettazione, cutoff: e.cutoff } } : t));
  else if (e.tipo === 'accettazione') T = T.map(t => (t.booking === e.booking ? { ...t, accettazione: { ...t.accettazione, ...(e.apertura ? { apertura: e.apertura } : {}), ...(e.cutoff ? { cutoff: e.cutoff } : {}) } } : t));
  else throw new Error('Evento non gestito: ' + e.tipo);
  return { trips: T, drivers: D, env, byNum };
}
/** Ricalcolo dinamico: applica l'evento ai dati, mantiene bloccate TUTTE le assegnazioni approvate (quelle non più valide risultano BLOCCO_NON_VALIDO e richiedono l'autorizzazione dell'amministratore). Propone, non applica. */
export function replan(trips, drivers, env, cfg, ctx, { approved = {}, evento }) {
  const { trips: T, drivers: D, env: E, byNum } = applicaEvento({ trips, drivers, env, byNum: ctx.byNum }, evento);
  const R = runStrategies(T, D, E, cfg, { ...ctx, byNum }, { locks: approved });
  const asg = Object.fromEntries(R.best.plan.byDriver.flatMap(b => b.trips.map(t => [t.id, b.driver.id]))), cambi = [];
  for (const [id, d] of Object.entries(approved)) if (asg[id] !== d) cambi.push({ id, da: d, a: asg[id] || null, motivo: R.best.plan.unassigned.find(u => u.id === id)?.reason || 'riassegnato' });
  return { ...R, cambi, richiedeAutorizzazione: cambi.length > 0 };
}
