import { compat, travel, weekKey, normalizeTrip } from '../engine.js';

export function verify(plan, trips, env) {
  const cfg = plan.cfg, err = [];
  const seen = new Map();
  for (const t of trips) seen.set(t.id, 0);
  for (const u of plan.unassigned) { if (!u.code || !u.reason) err.push('non assegnato senza motivo ' + u.id); seen.set(u.id, (seen.get(u.id) || 0) + 1); }
  const byId = Object.fromEntries(trips.map(t => [t.id, normalizeTrip(t)]));
  for (const { driver, trips: ts, ev } of plan.byDriver) {
    for (const t of ts) seen.set(t.id, (seen.get(t.id) || 0) + 1);
    if (!ev.ok) { err.push('piano autista non valido ' + driver.id); continue; }
    const s = ev.seg;
    for (let i = 1; i < s.length; i++) if (s[i].from < s[i - 1].to) err.push('sovrapposizione ' + driver.id);
    let cont = 0, dStart = null, dEnd = null, dDrive = 0; const wk = {}; let tot = 0, earn = 0;
    for (let i = 0; i < s.length; i++) {
      const x = s[i];
      if (dEnd !== null && x.from - dEnd >= cfg.dailyRest) { if (dEnd - dStart > cfg.maxSpan) err.push('impegno ' + driver.id); dStart = null; dDrive = 0; cont = 0; }
      if (dStart === null) dStart = x.from;
      if (x.k === 'pausa' || (x.k === 'attesa' && x.to - x.from >= cfg.breakMin)) cont = 0;
      if (x.k === 'guida-vuoto' || x.k === 'guida-carico') {
        const m = x.to - x.from; cont += m; dDrive += m; tot += m;
        const w = weekKey(Math.floor(x.from / 1440)); wk[w] = (wk[w] || 0) + m;
        if (cont > cfg.breakAfter) err.push('guida continua ' + driver.id);
        if (dDrive > cfg.maxDrive) err.push('guida giornaliera ' + driver.id);
        if (wk[w] > cfg.weekDrive) err.push('guida settimanale ' + driver.id);
        if (x.k === 'guida-carico' && travel(env, x.a, x.b) !== m) err.push('percorrenza alterata ' + x.trip);
      }
      dEnd = x.to;
      if (i === s.length - 1 && dEnd - dStart > cfg.maxSpan) err.push('impegno ' + driver.id);
    }
    const navDay = {};
    for (const x of s) if (x.nav === 'navetta') { const d = Math.floor(x.from / 1440); navDay[d] = (navDay[d] || 0) + 1; }
    for (const [d, c] of Object.entries(navDay)) if (c > 1) err.push('navetta doppia ' + driver.id + ' g' + d);
    for (const p of ev.per) {
      const t = byId[p.id];
      if (!compat(driver, t)) err.push('compatibilità ' + t.id);
      if (p.begin < t.start || p.begin > t.start + cfg.tolerance) err.push('appuntamento ' + t.id);
      earn += t.valore || 0;
      const pw = cfg.portHours[env.loc[t.ritiro].porto];
      if (pw) { const tod = p.begin % 1440; if (tod < pw[0] || tod > pw[1]) err.push('porto chiuso ' + t.id); }
    }
    earn += ev.navs.filter(v => v.credited).length * cfg.navettaValue;
    if (Math.abs(earn - ev.earn) > 1e-6) err.push('economia incoerente ' + driver.id);
    if (tot !== ev.drive) err.push('guida incoerente ' + driver.id);
  }
  for (const [id, c] of seen) if (c !== 1) err.push('viaggio ' + id + ' contato ' + c + ' volte');
  return err;
}
