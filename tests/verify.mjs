import { isOpen } from '../terminals.js';
import { compat, travel, weekKey, normalizeTrip } from '../engine.js';
import { dirOf } from '../flow.js';

const night = (a, b) => { for (let d = Math.floor(a / 1440); d <= Math.floor(b / 1440); d++) if (a < d * 1440 + 240 && b > d * 1440) return true; return false; };
export function verify(plan, trips, env) {
  const cfg = plan.cfg, err = [], seen = new Map();
  for (const t of trips) seen.set(t.id, 0);
  for (const u of plan.unassigned) { if (!u.code || !u.reason) err.push('non assegnato senza motivo ' + u.id); seen.set(u.id, (seen.get(u.id) || 0) + 1); }
  const byId = Object.fromEntries(trips.map(t => [t.id, normalizeTrip(t)]));
  for (const { driver, trips: ts, ev } of plan.byDriver) {
    for (const t of ts) seen.set(t.id, (seen.get(t.id) || 0) + 1);
    if (!ev.ok) { err.push('piano autista non valido ' + driver.id); continue; }
    const s = ev.seg;
    for (let i = 1; i < s.length; i++) if (s[i].from < s[i - 1].to) err.push('sovrapposizione ' + driver.id);
    const duties = []; let cur = null, cont = 0; const isRed = d => d.redRest || d.end - d.start > cfg.maxSpan;
    const wk = {}, work = {};
    for (const x of s) {
      const wf = weekKey(Math.floor(x.from / 1440)), gap = cur ? x.from - cur.end : Infinity;
      let nd = gap >= cfg.dailyRest;
      let rr = false;
      if (!nd && gap >= cfg.dailyRestReduced && duties.filter(d => isRed(d) && weekKey(Math.floor(d.start / 1440)) === wf).length < cfg.reducedPerWeek) { nd = true; rr = true; }
      if (!cur || nd) { cur = { start: x.from, end: x.to, drive: 0, work: 0, redRest: rr }; duties.push(cur); cont = 0; }
      cur.end = x.to;
      if (x.k === 'pausa' || (x.k === 'attesa' && x.to - x.from >= cfg.breakMin)) cont = 0;
      const m = x.to - x.from, w = weekKey(Math.floor(x.from / 1440));
      if (x.k === 'guida-vuoto' || x.k === 'guida-carico') {
        cont += m; cur.drive += m; cur.work += m; wk[w] = (wk[w] || 0) + m; work[w] = (work[w] || 0) + m;
        if (cont > cfg.breakAfter) err.push('guida continua ' + driver.id);
        if (x.k === 'guida-carico' && travel(env, x.a, x.b, env.adj?.ctx ? { at: x.from, dir: dirOf(byId[x.trip]), pv: x.pv } : undefined) !== m) err.push('percorrenza alterata ' + x.trip);
        for (const v of cfg.divieti || []) { const d0 = Math.floor(Date.parse(v.data + 'T00:00:00Z') / 86400000) * 1440; if (x.from < d0 + 1440 && x.to > d0) err.push('divieto ' + driver.id); }
      } else if (x.k === 'servizio') { cur.work += m; work[w] = (work[w] || 0) + m; }
    }
    const extW = {}, redW = {};
    for (const d of duties) {
      const w = weekKey(Math.floor(d.start / 1440));
      if (d.drive > cfg.maxDriveExt) err.push('guida giornaliera ' + driver.id);
      if (d.drive > cfg.maxDrive) extW[w] = (extW[w] || 0) + 1;
      if (d.end - d.start > cfg.maxSpanReduced) err.push('impegno ' + driver.id);
      if (isRed(d)) redW[w] = (redW[w] || 0) + 1;
      if (night(d.start, d.end) && d.work > cfg.nightWork) err.push('lavoro notturno ' + driver.id);
    }
    for (const v of Object.values(extW)) if (v > cfg.extPerWeek) err.push('guida estesa ' + driver.id);
    for (const v of Object.values(redW)) if (v > cfg.reducedPerWeek) err.push('riposo ridotto ' + driver.id);
    for (const [w, v] of Object.entries(wk)) { if (v > cfg.weekDrive) err.push('guida settimanale ' + driver.id); if (v + (wk[+w - 7] || 0) > cfg.fortnightDrive) err.push('guida bisettimanale ' + driver.id); }
    for (const v of Object.values(work)) if (v > cfg.maxWorkWeek) err.push('lavoro settimanale ' + driver.id);
    const navDay = {};
    for (const x of s) if (x.nav === 'navetta') { const d = Math.floor(x.from / 1440); navDay[d] = (navDay[d] || 0) + 1; }
    for (const [d, c] of Object.entries(navDay)) if (c > 1) err.push('navetta doppia ' + driver.id + ' g' + d);
    let earn = 0;
    for (const p of ev.per) {
      const t = byId[p.id];
      if (!compat(driver, t)) err.push('compatibilità ' + t.id);
      if (p.begin < t.start || p.begin > t.start + cfg.tolerance) err.push('appuntamento ' + t.id);
      earn += t.valore || 0;
      const pw = env.loc[t.ritiro].orari ? null : cfg.portHours[env.loc[t.ritiro].porto];
      if (env.loc[t.ritiro].orari && !isOpen(env.loc[t.ritiro], p.begin).ok) err.push('porto chiuso ' + t.id);
      if (pw) { const tod = p.begin % 1440; if (tod < pw[0] || tod > pw[1]) err.push('porto chiuso ' + t.id); }
      if (driver.indisponibile?.length && driver.indisponibile.some(d => Math.floor(Date.parse(d + 'T00:00:00Z') / 86400000) === Math.floor(t.start / 1440))) err.push('autista indisponibile ' + t.id);
    }
    earn += ev.navs.filter(v => v.credited).length * cfg.navettaValue;
    if (Math.abs(earn - ev.earn) > 1e-6) err.push('economia incoerente ' + driver.id);
  }
  for (const [id, c] of seen) if (c !== 1) err.push('viaggio ' + id + ' contato ' + c + ' volte');
  return err;
}
