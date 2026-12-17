export const FORMATI = ['20', '40', '40HC', '45'];
export const TIPI = ['diretto', 'sgancio'];
export const DEFAULTS = {
  targetDay: 35, targetMonth: 980, monthDays: 28,
  tolerance: 15, maxDrive: 540, breakAfter: 270, breakMin: 45, maxSpan: 780, dailyRest: 660, weekDrive: 3360,
  portService: 30, serviceDiretto: 60, serviceSgancio: 15, navettaValue: 10,
  portHours: { NA: [360, 1320], SA: [360, 1320] },
  weights: { econ: 1, hours: 1, shortfall: 1, empty: 0.5, wait: 0.3 },
};

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hm = m => { const d = Math.floor(m / 1440), r = ((m % 1440) + 1440) % 1440; return String(Math.floor(r / 60)).padStart(2, '0') + ':' + String(r % 60).padStart(2, '0') + (d > 0 ? ' +' + d + 'g' : ''); };
export function parseTime(s) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); if (!m) return null; const h = +m[1], n = +m[2]; return h < 24 && n < 60 ? h * 60 + n : null; }
export function dayIndex(s) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return null; const t = Date.parse(s + 'T00:00:00Z'); return Number.isNaN(t) ? null : Math.floor(t / 86400000); }
export const dayToDate = d => new Date(d * 86400000).toISOString().slice(0, 10);
export const weekKey = d => d - ((d + 3) % 7);

export function makeEnv(locations, tt) {
  const loc = {}; for (const l of locations) loc[l.id] = l;
  return { locations, loc, tt: tt || {} };
}
export function travel(env, a, b) {
  if (a === b) return 0;
  const v = env.tt[a]?.[b] ?? env.tt[b]?.[a];
  return typeof v === 'number' && v >= 0 && Number.isFinite(v) ? v : null;
}

export function normalizeTrip(t) {
  const di = dayIndex(t.data), tm = parseTime(t.ora);
  return { ...t, valore: t.valore === null || t.valore === '' || t.valore === undefined ? null : Number.isFinite(+t.valore) ? +t.valore : null, start: di == null || tm == null ? null : di * 1440 + tm };
}
export function validateTrip(t, env) {
  const e = [];
  if (!String(t.cliente || '').trim()) e.push(['DATI', 'cliente mancante']);
  if (!String(t.compagnia || '').trim()) e.push(['DATI', 'compagnia mancante']);
  if (!FORMATI.includes(t.formato)) e.push(['DATI', 'formato container non valido']);
  if (!TIPI.includes(t.tipo)) e.push(['DATI', 'tipo operazione non valido']);
  if (t.start == null) e.push(['DATI', 'data o orario non validi']);
  for (const k of ['ritiro', 'destinazione']) if (!env.loc[t[k]]) e.push(['DATI', k + ' non valido']);
  if (t.tipo === 'diretto' && !env.loc[t.riconsegna]) e.push(['DATI', 'riconsegna mancante per operazione diretta']);
  if (t.tipo === 'sgancio' && t.riconsegna && !env.loc[t.riconsegna]) e.push(['DATI', 'riconsegna non valida']);
  return e;
}
export function legs(t, env, cfg) {
  const L = [];
  const a = travel(env, t.ritiro, t.destinazione);
  if (a == null) return { err: 'percorrenza non definita ' + t.ritiro + '→' + t.destinazione };
  L.push({ from: t.ritiro, to: t.destinazione, min: a, svc: t.tipo === 'diretto' ? cfg.serviceDiretto : cfg.serviceSgancio });
  if (t.tipo === 'diretto') {
    const b = travel(env, t.destinazione, t.riconsegna);
    if (b == null) return { err: 'percorrenza non definita ' + t.destinazione + '→' + t.riconsegna };
    L.push({ from: t.destinazione, to: t.riconsegna, min: b, svc: 0 });
  }
  return { L };
}
export const compat = (d, t) => d.formati.includes(t.formato) && (!d.compagnie?.length || d.compagnie.includes(t.compagnia));

const portOk = (env, cfg, id, time) => {
  const p = env.loc[id]?.porto; if (!p) return true;
  const w = cfg.portHours[p]; if (!w) return true;
  const tod = ((time % 1440) + 1440) % 1440; return tod >= w[0] && tod <= w[1];
};

export function evaluate(driver, trips, env, cfg) {
  const seg = [], per = [], navs = [], duties = [], wk = {};
  let loc = driver.base, now = null, duty = null, sinceBreak = 0, time = 0, empty = 0, driveTot = 0, earn = 0, wait = 0;
  const days = new Set(), navDays = new Set();
  const stop = (t, code, reason) => ({ ok: false, tripId: t.id, code, reason });
  for (const t of trips) {
    try {
      if (!compat(driver, t)) return stop(t, 'COMPAT', 'formato/compagnia non compatibili con il mezzo');
      const R = legs(t, env, cfg); if (R.err) return stop(t, 'PERCORRENZA', R.err);
      const S = t.start, t0 = travel(env, loc, t.ritiro);
      if (t0 == null) return stop(t, 'PERCORRENZA', 'percorrenza non definita ' + loc + '→' + t.ritiro);
      const depart = now === null ? S - t0 : Math.max(now, S - t0);
      if (now !== null && now + t0 > S + cfg.tolerance) return stop(t, 'APPUNTAMENTO', 'appuntamento non raggiungibile (arrivo ' + hm(now + t0) + ' dopo ' + hm(S + cfg.tolerance) + ')');
      const fresh = now === null || depart - now >= cfg.dailyRest;
      if (fresh) { if (duty) duties.push(duty); duty = { start: depart, end: depart, drive: 0, n: 0 }; sinceBreak = 0; }
      else if (depart > now) { const brk = depart - now >= cfg.breakMin; seg.push({ k: brk ? 'pausa' : 'attesa', from: now, to: depart }); wait += depart - now; if (brk) sinceBreak = 0; }
      time = depart;
      const drive = (min, k, from, to, nav) => {
        if (min > cfg.breakAfter) throw stop(t, 'LIMITE_GUIDA', 'tratta di guida continua oltre ' + cfg.breakAfter + ' min');
        if (sinceBreak + min > cfg.breakAfter) { seg.push({ k: 'pausa', from: time, to: time + cfg.breakMin }); time += cfg.breakMin; sinceBreak = 0; }
        seg.push({ k, from: time, to: time + min, a: from, b: to, trip: t.id, nav });
        const w = weekKey(Math.floor(time / 1440)); wk[w] = (wk[w] || 0) + min;
        time += min; duty.drive += min; sinceBreak += min; driveTot += min;
        if (duty.drive > cfg.maxDrive) throw stop(t, 'LIMITE_GUIDA', 'guida giornaliera oltre ' + cfg.maxDrive + ' min');
        if (wk[w] > cfg.weekDrive) throw stop(t, 'LIMITE_GUIDA', 'guida settimanale oltre ' + cfg.weekDrive + ' min');
      };
      const serve = (min, at) => { if (min > 0) { seg.push({ k: 'servizio', from: time, to: time + min, a: at, trip: t.id }); time += min; } };
      const nav = t0 > 0 && env.loc[loc]?.porto && env.loc[t.ritiro]?.porto && env.loc[loc].porto !== env.loc[t.ritiro].porto;
      let credited = false;
      if (nav) { const key = Math.floor(depart / 1440); credited = !navDays.has(key); navDays.add(key); navs.push({ day: key, trip: t.id, credited }); }
      if (t0 > 0) drive(t0, 'guida-vuoto', loc, t.ritiro, nav ? (credited ? 'navetta' : 'navetta-ripetuta') : undefined);
      empty += t0;
      if (time > S + cfg.tolerance) return stop(t, 'APPUNTAMENTO', 'appuntamento non rispettato dopo pausa obbligatoria');
      if (time < S) { const brk = S - time >= cfg.breakMin; seg.push({ k: brk ? 'pausa' : 'attesa', from: time, to: S }); wait += S - time; if (brk) sinceBreak = 0; time = S; }
      const begin = time;
      if (!portOk(env, cfg, t.ritiro, time)) return stop(t, 'PORTO_CHIUSO', 'ritiro in porto fuori orario (' + hm(time) + ')');
      if (env.loc[t.ritiro].porto) serve(cfg.portService, t.ritiro);
      for (const l of R.L) {
        if (l.min > 0) drive(l.min, 'guida-carico', l.from, l.to);
        if (l.svc) serve(l.svc, l.to);
      }
      const last = R.L[R.L.length - 1].to;
      if (t.tipo === 'diretto') {
        if (!portOk(env, cfg, last, time)) return stop(t, 'PORTO_CHIUSO', 'riconsegna in porto fuori orario (' + hm(time) + ')');
        if (env.loc[last].porto) serve(cfg.portService, last);
      }
      duty.end = time; duty.n++;
      if (time - duty.start > cfg.maxSpan) return stop(t, 'LIMITE_IMPEGNO', 'impegno giornaliero oltre ' + cfg.maxSpan + ' min');
      per.push({ id: t.id, start: S, begin, end: time, empty: t0, order: duty.n, paired: duty.n > 1 });
      earn += (t.valore || 0) + (credited ? cfg.navettaValue : 0);
      days.add(Math.floor(S / 1440)); loc = last; now = time;
    } catch (x) { if (x && x.ok === false) return x; throw x; }
  }
  if (duty) duties.push(duty);
  const engaged = duties.reduce((s, d) => s + d.end - d.start, 0);
  return { ok: true, seg, per, navs, duties, earn, engaged, drive: driveTot, empty, wait, days: days.size, n: trips.length, endLoc: loc };
}

const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const std = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
function objective(evs, cfg, days) {
  const T = cfg.targetDay * days, w = cfg.weights;
  const earn = evs.map(e => e.earn), hrs = evs.map(e => e.engaged / 60);
  const short = earn.reduce((s, x) => s + Math.max(0, T - x), 0) / (T * evs.length);
  return w.econ * std(earn) / T + w.hours * std(hrs) / 9 + w.shortfall * short + w.empty * evs.reduce((s, e) => s + e.empty, 0) / 60 / evs.length + (w.wait || 0) * evs.reduce((s, e) => s + e.wait, 0) / 60 / evs.length;
}
const byStart = (a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id));

export function planTrips(rawTrips, drivers, env, cfg) {
  cfg = { ...DEFAULTS, ...cfg, weights: { ...DEFAULTS.weights, ...cfg?.weights }, portHours: { ...DEFAULTS.portHours, ...cfg?.portHours } };
  const trips = rawTrips.map(normalizeTrip), unassigned = [], valid = [];
  for (const t of trips) {
    const e = validateTrip(t, env);
    if (e.length) { unassigned.push({ id: t.id, code: e[0][0], reason: e.map(x => x[1]).join('; ') }); continue; }
    const R = legs(t, env, cfg);
    if (R.err) { unassigned.push({ id: t.id, code: 'PERCORRENZA', reason: R.err }); continue; }
    if (!portOk(env, cfg, t.ritiro, t.start)) { unassigned.push({ id: t.id, code: 'PORTO_CHIUSO', reason: 'orario di ritiro fuori dall’apertura del porto' }); continue; }
    const cand = drivers.filter(d => compat(d, t));
    if (!cand.length) { unassigned.push({ id: t.id, code: 'NESSUN_MEZZO_COMPATIBILE', reason: (drivers.every(d => !d.formati?.length) ? 'nessun autista con formati configurati; ' : '') + 'nessun autista/mezzo compatibile con formato ' + t.formato + ' e compagnia ' + t.compagnia }); continue; }
    const solo = cand.map(d => evaluate(d, [t], env, cfg));
    if (!solo.some(r => r.ok)) { const c = {}; solo.forEach(r => c[r.reason] = (c[r.reason] || 0) + 1); unassigned.push({ id: t.id, code: 'IMPOSSIBILE_DA_SOLO', reason: 'non eseguibile da nessun autista nemmeno libero: ' + Object.entries(c).sort((a, b) => b[1] - a[1])[0][0] }); continue; }
    valid.push(t);
  }
  valid.sort(byStart);
  const days = Math.max(1, new Set(valid.map(t => Math.floor(t.start / 1440))).size);
  const lists = Object.fromEntries(drivers.map(d => [d.id, []]));
  const evs = Object.fromEntries(drivers.map(d => [d.id, evaluate(d, [], env, cfg)]));
  const J = () => objective(drivers.map(d => evs[d.id]), cfg, days);
  const failInfo = {};
  const place = t => {
    let best = null, bj = Infinity; const fails = {};
    for (const d of drivers) {
      if (!compat(d, t)) continue;
      const r = evaluate(d, [...lists[d.id], t].sort(byStart), env, cfg);
      if (!r.ok) { fails[r.code] = (fails[r.code] || 0) + 1; continue; }
      const prev = evs[d.id]; evs[d.id] = r; const j = J(); evs[d.id] = prev;
      if (j < bj - 1e-12) { bj = j; best = [d, r]; }
    }
    if (!best) { failInfo[t.id] = fails; return false; }
    lists[best[0].id] = [...lists[best[0].id], t].sort(byStart); evs[best[0].id] = best[1]; return true;
  };
  let left = valid.filter(t => !place(t));
  for (let pass = 0; pass < 2; pass++) {
    let moved = false;
    for (const d1 of drivers) for (const t of [...lists[d1.id]]) {
      const rest = lists[d1.id].filter(x => x !== t), r1 = evaluate(d1, rest, env, cfg);
      if (!r1.ok) continue;
      const base = J(); let best = null, bj = base - 1e-9;
      for (const d2 of drivers) {
        if (d2 === d1 || !compat(d2, t)) continue;
        const l2 = [...lists[d2.id], t].sort(byStart), r2 = evaluate(d2, l2, env, cfg);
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
    unassigned.push({ id: t.id, code: 'CAPACITA', reason: 'nessun autista disponibile nel rispetto di appuntamenti e limiti: ' + (Object.entries(f).map(([k, v]) => k + '×' + v).join(', ') || 'n/d') });
  }
  const byDriver = drivers.map(d => ({ driver: d, trips: lists[d.id], ev: evs[d.id] }));
  const tot = byDriver.reduce((s, x) => s + x.ev.earn, 0), n = valid.length - left.length;
  const avgDay = tot / (drivers.length * days);
  const kpi = {
    trips: trips.length, assigned: n, unassigned: unassigned.length, days,
    earnTotal: tot, avgDayPerDriver: avgDay, monthProjection: avgDay * cfg.monthDays,
    targetDay: cfg.targetDay, targetMonth: cfg.targetMonth,
    driversAtTarget: byDriver.filter(x => x.ev.earn >= cfg.targetDay * days).length,
    stdEarn: std(byDriver.map(x => x.ev.earn)), stdHours: std(byDriver.map(x => x.ev.engaged / 60)),
    pairs: byDriver.reduce((s, x) => s + x.ev.per.filter(p => p.paired).length, 0),
    emptyMin: byDriver.reduce((s, x) => s + x.ev.empty, 0), waitMin: byDriver.reduce((s, x) => s + x.ev.wait, 0),
    missingValue: trips.filter(t => t.valore === null).length,
    navCredited: byDriver.reduce((s, x) => s + x.ev.navs.filter(v => v.credited).length, 0),
    objective: J(),
  };
  return { cfg, byDriver, unassigned, kpi };
}

export function hashInputs(o) { const s = JSON.stringify(o); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }
