/** V7.2 Fase 5.5 — snapshot puro, isolato dai file pubblicati.
 * Ripresa meccanica di planTrips e vincoliSemirimorchio dai moduli legacy.
 * Conserva l'ordine dei confronti e la precisione dell'obiettivo; la cache
 * è per singola chiamata, driver e identità dei viaggi normalizzati. Il
 * risultato finale annotato non è riusato fuori dalla chiamata. Il profilo
 * di driver equivalente è utilizzato esclusivamente nel controllo da solo,
 * in cui si leggono ok/reason; nessun piano mutabile è condiviso fra driver.
 */
import {DEFAULTS,normalizeTrip,validateTrip,legs,compat,evaluate,needDaily,legalSummary,hm} from './engine.js';
import {isOpen} from './terminals.js';
import {alla,haSemirimorchio,sganciaAggancia} from './autisti.js';
export const statistichePlan55=()=>({calls:0,hits:0,misses:0,soloHits:0,soloMisses:0,plans:0});
function profiloSolo(d){
  const array=x=>x==null||Array.isArray(x)&&x.every(v=>typeof v==='string');
  if(typeof d.base!=='string'||!Array.isArray(d.formati)||!array(d.formati)||!array(d.compagnie)||!array(d.indisponibile))return null;
  return JSON.stringify([d.base,d.formati,d.compagnie??[],d.indisponibile??[]]);
}
function cacheValutazioni(stats){let serial=0,entries=0;const trips=new WeakMap(),drivers=new WeakMap();if(stats)stats.plans++;
  const token=t=>{if(!trips.has(t))trips.set(t,serial++);return trips.get(t);};
  return (d,ts,env,cfg)=>{if(stats)stats.calls++;let m=drivers.get(d);if(!m){m=new Map();drivers.set(d,m);}const k=ts.map(token).join(',');if(m.has(k)){if(stats)stats.hits++;return m.get(k);}if(stats)stats.misses++;const ev=evaluate(d,ts,env,cfg);if(entries<12000){m.set(k,ev);entries++;}return ev;};
}
const closedWhy = (env, cfg, id, time) => {
  const l = env.loc[id], r = isOpen(l, time); if (!r.ok) return l.nome + ': ' + r.why + ' (' + hm(time) + ')'; if (l?.orari) return null;
  const p = l?.porto; if (!p) return null;
  const w = cfg.portHours[p]; if (!w) return null;
  const tod = ((time % 1440) + 1440) % 1440; return tod >= w[0] && tod <= w[1] ? null : 'fuori dall’apertura del porto (' + hm(time) + ')';
};
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const std = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
function objective(evs, cfg, need, T) {
  const w = cfg.weights, earn = evs.map(e => e.earn), hrs = evs.map(e => e.engaged / 60);
  const short = earn.reduce((s, x, i) => s + Math.max(0, need[i] - x), 0) / (T * evs.length);
  return w.econ * std(earn) / T + w.hours * std(hrs) / 9 + w.shortfall * short + w.empty * evs.reduce((s, e) => s + e.empty, 0) / 60 / evs.length + (w.wait || 0) * evs.reduce((s, e) => s + e.wait, 0) / 60 / evs.length + (w.burden || 0) * std(evs.map(e => e.heavy));
}
const PR = { alta: 0, normale: 1, bassa: 2 };
const byStart = (a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id));

export function planTrips55(rawTrips, drivers, env, cfg, opts = {}, stats = null) {
  cfg = { ...DEFAULTS, ...cfg, weights: { ...DEFAULTS.weights, ...cfg?.weights }, portHours: { ...DEFAULTS.portHours, ...cfg?.portHours } };
  const locks = opts.locks || {};
  const evalua=cacheValutazioni(stats);
  const trips = rawTrips.map(normalizeTrip), unassigned = [], valid = [], candCount = {};
  for (const t of trips) {
    const e = validateTrip(t, env);
    if (e.length) { unassigned.push({ id: t.id, code: e[0][0], reason: e.map(x => x[1]).join('; ') }); continue; }
    const R = legs(t, env, cfg);
    if (R.err) { unassigned.push({ id: t.id, code: 'PERCORRENZA', reason: R.err }); continue; }
    { const cw = closedWhy(env, cfg, t.ritiro, t.start); if (cw) { unassigned.push({ id: t.id, code: 'PORTO_CHIUSO', reason: 'ritiro: ' + cw }); continue; } }
    const cand = drivers.filter(d => compat(d, t));
    if (!cand.length) { unassigned.push({ id: t.id, code: 'NESSUN_MEZZO_COMPATIBILE', reason: (drivers.every(d => !d.formati?.length) ? 'nessun autista con formati configurati; ' : '') + 'nessun autista/mezzo compatibile con formato ' + t.formato + ' e compagnia ' + t.compagnia }); continue; }
    // This loop uses only the ok/code/reason of an isolated evaluation.
    // Identical static driver profiles are equivalent for engine.evaluate;
    // never share its mutable detailed result between different drivers.
    const group=new Map();const solo=cand.map(d=>{const key=profiloSolo(d);if(key!=null&&group.has(key)){if(stats)stats.soloHits++;return group.get(key);}if(stats)stats.soloMisses++;const r=evalua(d,[t],env,cfg);const v={ok:r.ok,code:r.code,reason:r.reason};if(key!=null)group.set(key,v);return v;});
    if (!solo.some(r => r.ok) && !(opts.sequenza && locks[t.id])) { const c = {}; solo.forEach(r => c[r.reason] = (c[r.reason] || 0) + 1); unassigned.push({ id: t.id, code: 'IMPOSSIBILE_DA_SOLO', reason: 'non eseguibile da nessun autista nemmeno libero: ' + Object.entries(c).sort((a, b) => b[1] - a[1])[0][0] }); continue; }
    candCount[t.id] = solo.filter(r => r.ok).length;
    valid.push(t);
  }
  const order = [...valid].sort((a, b) => (opts.sequenza ? 0 : (PR[a.priorita] ?? 1) - (PR[b.priorita] ?? 1)) || byStart(a, b));
  const days = Math.max(1, new Set(valid.map(t => Math.floor(t.start / 1440))).size);
  const lists = Object.fromEntries(drivers.map(d => [d.id, []]));
  const evs = Object.fromEntries(drivers.map(d => [d.id, evalua(d, [], env, cfg)]));
  const needFissi=drivers.map(d=>needDaily(cfg,d)*days), Tneed=Math.max(1,mean(needFissi));
  const J = () => objective(drivers.map(d => evs[d.id]), cfg, needFissi, Tneed);
  const failInfo = {}, lockedIds = new Set();
  for (const t of order) {
    const d = drivers.find(x => x.id === locks[t.id]); if (!d) continue;
    const r = evalua(d, [...lists[d.id], t].sort(byStart), env, cfg);
    if (r.ok) { lists[d.id] = [...lists[d.id], t].sort(byStart); evs[d.id] = r; lockedIds.add(t.id); }
    else unassigned.push({ id: t.id, code: 'BLOCCO_NON_VALIDO', reason: 'assegnazione bloccata non eseguibile: ' + r.reason });
  }
  const pending = order.filter(t => !lockedIds.has(t.id) && !unassigned.some(u => u.id === t.id));
  const place = t => {
    let best = null, bj = Infinity; const fails = {};
    for (const d of drivers) {
      if (!compat(d, t)) continue;
      const r = evalua(d, [...lists[d.id], t].sort(byStart), env, cfg);
      if (!r.ok) { fails[r.code] = (fails[r.code] || 0) + 1; continue; }
      const prev = evs[d.id]; evs[d.id] = r; const j = J(); evs[d.id] = prev;
      if (j < bj - 1e-12) { bj = j; best = [d, r]; }
    }
    if (!best) { failInfo[t.id] = fails; return false; }
    lists[best[0].id] = [...lists[best[0].id], t].sort(byStart); evs[best[0].id] = best[1]; return true;
  };
  let left = pending.filter(t => !place(t));
  for (let pass = 0; pass < 2; pass++) {
    let moved = false;
    for (const d1 of drivers) for (const t of [...lists[d1.id]]) {
      if (lockedIds.has(t.id)) continue;
      const rest = lists[d1.id].filter(x => x !== t), r1 = evalua(d1, rest, env, cfg);
      if (!r1.ok) continue;
      const base = J(); let best = null, bj = base - 1e-9;
      for (const d2 of drivers) {
        if (d2 === d1 || !compat(d2, t)) continue;
        const l2 = [...lists[d2.id], t].sort(byStart), r2 = evalua(d2, l2, env, cfg);
        if (!r2.ok) continue;
        const p1 = evs[d1.id], p2 = evs[d2.id]; evs[d1.id] = r1; evs[d2.id] = r2; const j = J(); evs[d1.id] = p1; evs[d2.id] = p2;
        if (j < bj) { bj = j; best = [d2, l2, r2]; }
      }
      if (best) { lists[d1.id] = rest; evs[d1.id] = r1; lists[best[0].id] = best[1]; evs[best[0].id] = best[2]; moved = true; }
    }
    left = left.filter(t => !place(t));
    if (!moved) break;
  }
  for (const t of left) {
    const f = failInfo[t.id] || {};
    unassigned.push({ id: t.id, code: 'CAPACITA', reason: 'nessun autista disponibile nel rispetto di appuntamenti e vincoli normativi: ' + (Object.entries(f).map(([k, v]) => k + '×' + v).join(', ') || 'n/d') });
  }
  const byDriver = drivers.map(d => ({ driver: d, trips: lists[d.id], ev: evs[d.id] }));
  for (const b of byDriver) for (const p of b.ev.per) {
    const t = b.trips.find(x => x.id === p.id), need = needDaily(cfg, b.driver);
    p.motivo = [lockedIds.has(p.id) ? 'assegnazione bloccata dall’amministratore' : null, p.paired ? 'abbinato in sequenza (vuoto ' + p.empty + ' min)' : 'inizio turno (vuoto ' + p.empty + ' min)', candCount[p.id] + ' autisti compatibili', t.priorita === 'alta' ? 'priorità alta' : null, p.dwellSrc === 'appreso' ? 'permanenza appresa ' + p.dwell + ' min' : null, b.ev.earn < need * days ? 'autista sotto il fabbisogno economico' : null].filter(Boolean).join(' · ');
  }
  const tot = byDriver.reduce((s, x) => s + x.ev.earn, 0), n = valid.length - left.length - unassigned.filter(u => u.code === 'BLOCCO_NON_VALIDO').length;
  const avgDay = tot / (drivers.length * days), risky = byDriver.flatMap(b => b.ev.per.filter(p => p.start + cfg.tolerance - p.arr < cfg.riskSlack).map(p => p.id));
  const kpi = {
    trips: trips.length, assigned: n, unassigned: unassigned.length, days, locked: lockedIds.size,
    earnTotal: tot, avgDayPerDriver: avgDay, monthProjection: avgDay * cfg.monthDays,
    targetDay: cfg.targetDay, targetMonth: cfg.targetMonth, needDay: mean(drivers.map(d => needDaily(cfg, d))),
    driversAtTarget: byDriver.filter(x => x.ev.earn >= needDaily(cfg, x.driver) * days).length,
    stdEarn: std(byDriver.map(x => x.ev.earn)), stdHours: std(byDriver.map(x => x.ev.engaged / 60)),
    pairs: byDriver.reduce((s, x) => s + x.ev.per.filter(p => p.paired).length, 0),
    emptyMin: byDriver.reduce((s, x) => s + x.ev.empty, 0), waitMin: byDriver.reduce((s, x) => s + x.ev.wait, 0),
    missingValue: trips.filter(t => t.valore === null).length, atRisk: new Set(risky).size,
    learnedDwell: byDriver.reduce((s, x) => s + x.ev.per.filter(p => p.dwellSrc === 'appreso').length, 0),
    objective: J(),
  };
  return { cfg, byDriver, unassigned, kpi, legal: legalSummary(byDriver, cfg) };
}

export function vincoliSemirimorchio55(trips, drivers, env, cfg, locks = {}, sost = null, stats = null) {
  const ristretti = trips.filter(sganciaAggancia), bloccati = { ...locks }, esclusi = [], ids = new Set(ristretti.map(t => t.id));
  if (!ristretti.length) return { trips, locks: bloccati, esclusi, ristretti: ids };
  const byId = Object.fromEntries(drivers.map(d => [d.id, d])), lockR = {}, perData = sost?.lista?.length > 0;
  for (const t of ristretti) { const d = byId[locks[t.id]]; if (d && haSemirimorchio(alla(d, t.data, sost))) { delete bloccati[t.id]; esclusi.push({ id: t.id, code: 'SEMIRIMORCHIO', reason: 'sgancio/aggancio bloccato su ' + d.nome + ', che ha il semirimorchio in dotazione' + (perData ? ' il ' + t.data : '') }); } else if (d) lockR[t.id] = d.id; }
  const out = new Set(esclusi.map(x => x.id)), da = ristretti.filter(t => !out.has(t.id)), gruppi = perData ? [...new Set(da.map(t => t.data))].map(g => [g, da.filter(t => t.data === g)]) : [[null, da]], A = { byDriver: [], unassigned: [] };
  for (const [g, tr] of gruppi) { const liberi = (g ? drivers.map(d => alla(d, g, sost)) : drivers).filter(d => !haSemirimorchio(d)), r = liberi.length && tr.length ? planTrips55(tr, liberi, env, cfg, { locks: Object.fromEntries(tr.filter(t => lockR[t.id]).map(t => [t.id, lockR[t.id]])) }, stats) : { byDriver: [], unassigned: tr.map(t => ({ id: t.id, reason: 'nessun autista senza semirimorchio' })) }; A.byDriver.push(...r.byDriver); A.unassigned.push(...r.unassigned); }
  for (const b of A.byDriver) for (const t of b.trips) bloccati[t.id] = b.driver.id;
  for (const u of A.unassigned) { esclusi.push({ id: u.id, code: 'SEMIRIMORCHIO', reason: 'sgancio/aggancio: nessun autista senza semirimorchio assegnabile' + (u.reason ? ' (' + u.reason + ')' : '') }); delete bloccati[u.id]; }
  const ex = new Set(esclusi.map(x => x.id));
  return { trips: trips.filter(t => !ex.has(t.id)), locks: bloccati, esclusi, ristretti: ids };
}
