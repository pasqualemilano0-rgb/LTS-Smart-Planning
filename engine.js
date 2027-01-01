export const FORMATI = ['20', '40', '40HC', '45'];
export const TIPI = ['diretto', 'sgancio'];
import { RULES } from './legal.js';
import { isOpen, carrierProblems } from './terminals.js';
import { roleProblems, dirOf, roles } from './flow.js';
export const PRIORITA = ['alta', 'normale', 'bassa'];
export const OPERAZIONI = ['carico', 'scarico'];
export const DEFAULTS = {
  targetDay: 35, targetMonth: 980, monthDays: 28, remainingDays: 28, workSaturdays: true, saturdaysWorked: 2, drivers: 25,
  tolerance: 15, ...RULES.params, riskSlack: 15, heavyMin: 240, prolungata: 120,
  portService: 30, serviceDiretto: 60, serviceSgancio: 15, navettaValue: 10,
  portHours: { NA: [360, 1320], SA: [360, 1320] }, portCongestion: { NA: 0, SA: 0 }, divieti: [],
  weights: { econ: 1, hours: 1, shortfall: 1, empty: 0.5, wait: 0.3, burden: 0.3 },
};
/** Configurazione operativa: nessun orario porto presunto, nessun valore navetta presunto; parametri di servizio da confermare. */
export const cfgRealDefaults = () => ({ ...structuredClone(DEFAULTS), portHours: { NA: null, SA: null }, navettaValue: 0, svcOk: false });
export function workingDays(year, month, saturdays = true, fromDay = 1) {
  let n = 0, sat = 0; const last = new Date(Date.UTC(year, month, 0)).getUTCDate(), maxSat = saturdays === true ? Infinity : +saturdays || 0;
  for (let d = fromDay; d <= last; d++) { const w = new Date(Date.UTC(year, month - 1, d)).getUTCDay(); if (w >= 1 && w <= 5) n++; else if (w === 6 && sat < maxSat) { n++; sat++; } }
  return n;
}
export const needDaily = (cfg, d) => Math.max(0, (cfg.targetMonth - (d?.mtd?.earned || 0)) / Math.max(1, cfg.remainingDays ?? cfg.monthDays));

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hm = m => { const d = Math.floor(m / 1440), r = ((m % 1440) + 1440) % 1440; return String(Math.floor(r / 60)).padStart(2, '0') + ':' + String(r % 60).padStart(2, '0') + (d > 0 ? ' +' + d + 'g' : ''); };
export function parseTime(s) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); if (!m) return null; const h = +m[1], n = +m[2]; return h < 24 && n < 60 ? h * 60 + n : null; }
export function dayIndex(s) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return null; const t = Date.parse(s + 'T00:00:00Z'); return Number.isNaN(t) ? null : Math.floor(t / 86400000); }
export const dayToDate = d => new Date(d * 86400000).toISOString().slice(0, 10);
export const weekKey = d => d - ((d + 3) % 7);

export function makeEnv(locations, tt, hooks = {}) {
  const loc = {}; for (const l of locations) loc[l.id] = l;
  return { locations, loc, tt: tt || {}, dwell: hooks.dwell, adj: hooks.adj, term: hooks.term, carr: hooks.carr };
}
/** `when` (facoltativo) = {at: minuti assoluti di partenza, dir, pv}: usato solo dalle stime contestuali (`adj.ctx`). */
export function travel(env, a, b, when) {
  if (a === b) return 0;
  const v = env.tt[a]?.[b] ?? env.tt[b]?.[a];
  if (!(typeof v === 'number' && v >= 0 && Number.isFinite(v))) return null;
  return env.adj ? Math.max(0, Math.round(env.adj(a, b, v, when))) : v;
}

export function normalizeTrip(t) {
  const di = dayIndex(t.data), tm = parseTime(t.ora);
  const via = (t.via || []).map(v => { const di = dayIndex(v.data), tm = parseTime(v.ora); return { ...v, start: di == null || tm == null ? null : di * 1440 + tm }; });
  const ts = x => { if (!x) return null; const d = dayIndex(String(x).slice(0, 10)), m = parseTime(String(x).slice(11, 16)); return d == null || m == null ? null : d * 1440 + m; };
  const acc = t.accettazione ? { a: ts(t.accettazione.apertura), z: ts(t.accettazione.cutoff) } : null;
  return { ...t, acc, via, valore: t.valore === null || t.valore === '' || t.valore === undefined ? null : Number.isFinite(+t.valore) ? +t.valore : null, start: di == null || tm == null ? null : di * 1440 + tm };
}
/** Opt-in experimental terminal pickup. Never infer it from a normal
 * import/export movement or an arbitrary service label. The actual cargo
 * remains full/empty all the way to the explicit handoff/storage point. */
export function ritiroPorto73(t,env){
  const x=t?.porto73;if(!x)return null;
  const kinds=['ritiro_vuoto_magazzino','ritiro_pieno_magazzino','ritiro_vuoto_viaggio','ritiro_pieno_viaggio'];
  const bad=motivo=>({ok:false,motivo});
  if(env?.porto73Attivo!==true)return bad('Movimento porto sperimentale non attivo');
  const text=v=>typeof v==='string'&&v.trim().length>0;
  const ts=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v))return null;const d=dayIndex(v.slice(0,10)),m=parseTime(v.slice(11));return d==null||dayToDate(d)!==v.slice(0,10)||m==null?null:d*1440+m;};
  const pieno=kinds.includes(x.tipo)&&x.tipo.includes('_pieno_'),viaggio=kinds.includes(x.tipo)&&x.tipo.endsWith('_viaggio');
  const terminal=env.loc?.[t.ritiro],dest=env.loc?.[t.destinazione],a=ts(x.apertura),z=ts(x.cutoff);
  if(!kinds.includes(x.tipo)||t.servizio!=='Lavorato Porto'||t.tipo!=='diretto'||t.recupero||t.mag64||t.deposito68||t.dh||t.merged||t.via?.length||t.accettazione||t.ritardoFine>0||t.attesaExtra>0||!text(t.container)||!text(x.ciclo)||!text(x.rifAutorizzazione)||!(['porto','terminal','terminal_esterno'].includes(terminal?.tipo)||!pieno&&terminal?.tipo==='deposito'&&env.calendarioTerminal73?.role(terminal,'ritiro_vuoto',t))||!['cliente','deposito','terminal_esterno'].includes(dest?.tipo)||t.ritiro===t.destinazione||t.destinazione!==t.riconsegna||x.destinazione!==t.destinazione||t.operazione!==(pieno?'scarico':'carico')||x.pienoVuoto!==(pieno?'pieno':'vuoto')||a==null||z==null||a>z||!Number.isSafeInteger(x.servizioMin)||x.servizioMin<0||x.servizioMin>720)return bad('Struttura o finestra ritiro porto non verificabile');
  if(viaggio?!text(x.viaggioSuccessivo)||!text(x.uidSuccessivo)||x.viaggioSuccessivo===t.id:!!(x.viaggioSuccessivo||x.uidSuccessivo))return bad('Collegamento porto/viaggio incoerente');
  // Pickup is not a final empty-container return. Check the actual pickup
  // gate and equipment, not the carrier's final-return list at staging.
  const norm=s=>String(s??'').trim().toUpperCase(),comp=norm(t.compagnia),car=env.carr?.[comp],op=pieno?'ritiro_pieno':'ritiro_vuoto';
  if(terminal.compagnie?.length&&!terminal.compagnie.some(v=>norm(v)===comp)||terminal.formati?.length&&!terminal.formati.includes(t.formato)||terminal.operazioni?.length&&!terminal.operazioni.includes(op)||dest.formati?.length&&!dest.formati.includes(t.formato)||car?.ritiro?.length&&!car.ritiro.includes(t.ritiro)||car?.formati?.length&&!car.formati.includes(t.formato))return bad('Terminal, compagnia, formato o operazione incompatibile');
  return {ok:true,tipo:x.tipo,pv:x.pienoVuoto,a,z,servizioMin:x.servizioMin,viaggio};
}
export function validateTrip(t, env) {
  const e = [];
  if (!String(t.cliente || '').trim()) e.push(['DATI', 'cliente mancante']);
  if (!String(t.compagnia || '').trim()) e.push(['DATI', 'compagnia mancante']);
  if (!FORMATI.includes(t.formato)) e.push(['DATI', 'formato container non valido']);
  if (!TIPI.includes(t.tipo)) e.push(['DATI', 'tipo operazione non valido']);
  if (t.operazione && !OPERAZIONI.includes(t.operazione)) e.push(['DATI', 'carico/scarico non valido']);
  if (t.priorita && !PRIORITA.includes(t.priorita)) e.push(['DATI', 'priorità non valida']);
  if (t.start == null) e.push(['DATI', 'data o orario non validi']);
  for (const k of ['ritiro', 'destinazione']) if (!env.loc[t[k]]) e.push(['DATI', k + ' non valido']);
  if (t.accettazione && (t.acc.a == null && t.acc.z == null || (t.acc.a != null && t.acc.z != null && t.acc.z < t.acc.a))) e.push(['DATI', 'finestra di accettazione non valida']);
  for (const v of t.via || []) if (!env.loc[v.sito] || v.start == null) e.push(['DATI', 'tappa intermedia non valida']);
  if (t.tipo === 'diretto' && !env.loc[t.riconsegna]) e.push(['DATI', 'riconsegna mancante per operazione diretta']);
  if (t.tipo === 'sgancio' && t.riconsegna && !env.loc[t.riconsegna]) e.push(['DATI', 'riconsegna non valida']);
  const lp=ritiroPorto73(t,env);if(lp){if(!lp.ok)e.push(['RITIRO_PORTO73',lp.motivo]);}else e.push(...carrierProblems(env, t), ...roleProblems(env, t));
  return e;
}
export function legs(t, env, cfg) {
  const L = [];
  const lp=ritiroPorto73(t,env);
  if(lp){if(!lp.ok)return {err:lp.motivo};const a=travel(env,t.ritiro,t.destinazione);if(a==null)return {err:'Percorrenza ritiro porto non definita'};return {L:[{from:t.ritiro,to:t.destinazione,min:a,svc:lp.servizioMin,src:'servizio di passaggio dichiarato',pv:lp.pv}],ritiroPorto:lp};}
  const a = travel(env, t.ritiro, t.destinazione);
  if (a == null) return { err: 'percorrenza non definita ' + t.ritiro + '→' + t.destinazione };
  const imp = t.operazione !== 'carico', pv = t.via?.length || t.merged ? [] : t.recupero ? [imp ? 'vuoto' : 'pieno'] : imp ? ['pieno', 'vuoto'] : ['vuoto', 'pieno'];
  let svc = t.tipo === 'diretto' && !t.dh ? cfg.serviceDiretto : cfg.serviceSgancio, src = t.dh ? 'drop&hook' : 'predefinito';
  if (t.tipo === 'diretto' && !t.dh && env.dwell) { const d = env.dwell(t); if (d && Number.isFinite(d.min)) { svc = d.min; src = d.source; } }
  if (t.attesaExtra > 0) svc += t.attesaExtra;
  L.push({ from: t.ritiro, to: t.destinazione, min: a, svc, src, pv: pv[0] });
  let prev = t.destinazione;
  for (const v of t.via || []) {
    const m = travel(env, prev, v.sito); if (m == null) return { err: 'percorrenza non definita ' + prev + '→' + v.sito };
    L.push({ from: prev, to: v.sito, min: m, svc: v.svc ?? cfg.serviceDiretto, at: v.start, src: 'tappa' }); prev = v.sito;
  }
  if (t.tipo === 'diretto') {
    const b = travel(env, prev, t.riconsegna);
    if (b == null) return { err: 'percorrenza non definita ' + prev + '→' + t.riconsegna };
    L.push({ from: prev, to: t.riconsegna, min: b, svc: 0, pv: pv[1] });
  }
  if (t.ritardoFine > 0) L.at(-1).svc += t.ritardoFine;
  return { L };
}
export const compat = (d, t) => d.formati.includes(t.formato) && (!d.compagnie?.length || d.compagnie.includes(t.compagnia));

const closedWhy = (env, cfg, id, time) => {
  const l = env.loc[id], r = isOpen(l, time); if (!r.ok) return l.nome + ': ' + r.why + ' (' + hm(time) + ')'; if (l?.orari) return null;
  const p = l?.porto; if (!p) return null;
  const w = cfg.portHours[p]; if (!w) return null;
  const tod = ((time % 1440) + 1440) % 1440; return tod >= w[0] && tod <= w[1] ? null : 'fuori dall’apertura del porto (' + hm(time) + ')';
};
const portSvc = (env, cfg, id, time, dir, op) => {
  const stima=env.tempiTerminal73?.stima(id,op,time);
  if(['media_dichiarata','intervallo_dichiarato'].includes(stima?.stato)&&Number.isSafeInteger(stima.minuti)&&stima.minuti>=0)return stima.minuti;
  const l = env.loc[id], p = l?.porto; if (!p) return 0;
  const base = l.ingresso != null || l.uscita != null ? (l.ingresso || 0) + (l.uscita || 0) : cfg.portService, x = env.term?.(id, time, base, dir);
  return base + (x != null ? x : cfg.portCongestion?.[p] || 0);
};
const nightHit = (a, b) => { for (let d = Math.floor(a / 1440); d <= Math.floor(b / 1440); d++) if (a < d * 1440 + 240 && b > d * 1440) return true; return false; };
const banHit = (cfg, a, b) => (cfg.divieti || []).find(v => { const d = dayIndex(v.data); if (d == null) return false; const s = d * 1440 + (parseTime(v.da) ?? 0), e = d * 1440 + (parseTime(v.a) ?? 1440); return a < e && b > s; });

export function evaluate(driver, trips, env, cfg) {
  const seg = [], per = [], navs = [], duties = [], wk = {}, wkWork = {};
  let loc = driver.base, now = null, duty = null, sinceBreak = 0, time = 0, empty = 0, driveTot = 0, earn = 0, wait = 0, heavy = 0, svcTot = 0;
  const days = new Set(), navDays = new Set();
  const stop = (t, code, reason) => ({ ok: false, tripId: t.id, code, reason });
  const wkOf = m => weekKey(Math.floor(m / 1440));
  const countWk = (prop, w) => duties.filter(d => d[prop] && wkOf(d.start) === w).length + (duty && duty[prop] && wkOf(duty.start) === w && !duties.includes(duty) ? 1 : 0);
  for (const t of trips) {
    try {
      if (!compat(driver, t)) return stop(t, 'COMPAT', 'formato/compagnia non compatibili con il mezzo');
      if (driver.indisponibile?.includes(dayToDate(Math.floor(t.start / 1440)))) return stop(t, 'INDISPONIBILE', 'autista indisponibile nella data');
      const R = legs(t, env, cfg); if (R.err) return stop(t, 'PERCORRENZA', R.err);
      const S = t.start, ctx = env.adj?.ctx, W = (at, pv) => (ctx ? { at, dir: dirOf(t), pv } : undefined); let t0 = travel(env, loc, t.ritiro);
      if (t0 == null) return stop(t, 'PERCORRENZA', 'percorrenza non definita ' + loc + '→' + t.ritiro);
      let depart = now === null ? S - t0 : Math.max(now, S - t0);
      if (ctx && t0 > 0) { const via = at => travel(env, loc, t.ritiro, W(at)); let m = via(S - t0), p = S - m; for (let i = 0; i < 4 && p + via(p) > S; i++) { m = Math.max(m, via(p)); p = S - m; } depart = now === null ? p : Math.max(now, p); t0 = via(depart); }
      if (now !== null && depart + t0 > S + cfg.tolerance) return stop(t, 'APPUNTAMENTO', 'appuntamento non raggiungibile (arrivo ' + hm(depart + t0) + ' dopo ' + hm(S + cfg.tolerance) + ')');
      let fresh = now === null || depart - now >= cfg.dailyRest, redRest = false;
      if (!fresh && depart - now >= cfg.dailyRestReduced && countWk('red', wkOf(depart)) < cfg.reducedPerWeek) { fresh = true; redRest = true; }
      if (fresh) { if (duty) duties.push(duty); duty = { start: depart, end: depart, drive: 0, work: 0, n: 0, ext: false, red: redRest }; sinceBreak = 0; }
      else if (depart > now) { const brk = depart - now >= cfg.breakMin; seg.push({ k: brk ? 'pausa' : 'attesa', from: now, to: depart }); wait += depart - now; if (brk) sinceBreak = 0; }
      time = depart;
      const drive = (min, k, from, to, nav, pv) => {
        if (ctx) min = travel(env, from, to, W(time, pv));
        if (min > cfg.breakAfter) throw stop(t, 'LIMITE_GUIDA', 'tratta di guida continua oltre ' + cfg.breakAfter + ' min');
        if (sinceBreak + min > cfg.breakAfter) { seg.push({ k: 'pausa', from: time, to: time + cfg.breakMin }); time += cfg.breakMin; sinceBreak = 0; if (ctx) min = travel(env, from, to, W(time, pv)); if (min > cfg.breakAfter) throw stop(t, 'LIMITE_GUIDA', 'tratta di guida continua oltre ' + cfg.breakAfter + ' min'); }
        const ban = banHit(cfg, time, time + min); if (ban) throw stop(t, 'DIVIETO_CIRCOLAZIONE', 'divieto di circolazione: ' + (ban.descrizione || ban.data));
        seg.push({ k, from: time, to: time + min, a: from, b: to, trip: t.id, nav, ...(ctx ? { pv } : {}) });
        const w = wkOf(time); wk[w] = (wk[w] || 0) + min; wkWork[w] = (wkWork[w] || 0) + min;
        time += min; if (k === 'guida-vuoto') t0 = min; duty.drive += min; duty.work += min; sinceBreak += min; driveTot += min;
        if (duty.drive > cfg.maxDriveExt) throw stop(t, 'LIMITE_GUIDA', 'guida giornaliera oltre ' + cfg.maxDriveExt + ' min');
        if (duty.drive > cfg.maxDrive) { duty.ext = true; if (countWk('ext', wkOf(duty.start)) > cfg.extPerWeek) throw stop(t, 'LIMITE_GUIDA', 'guida giornaliera estesa oltre ' + cfg.extPerWeek + ' volte a settimana'); }
        if (wk[w] > cfg.weekDrive) throw stop(t, 'LIMITE_GUIDA', 'guida settimanale oltre ' + cfg.weekDrive + ' min');
        if ((wk[w] || 0) + (wk[w - 7] || 0) > cfg.fortnightDrive) throw stop(t, 'LIMITE_GUIDA', 'guida bisettimanale oltre ' + cfg.fortnightDrive + ' min');
        if (wkWork[w] > cfg.maxWorkWeek) throw stop(t, 'LAVORO_SETTIMANALE', 'lavoro settimanale oltre ' + cfg.maxWorkWeek + ' min');
      };
      const serve = (min, at) => { if (min > 0) { seg.push({ k: 'servizio', from: time, to: time + min, a: at, trip: t.id }); const w = wkOf(time); wkWork[w] = (wkWork[w] || 0) + min; duty.work += min; svcTot += min; time += min; if (wkWork[w] > cfg.maxWorkWeek) throw stop(t, 'LAVORO_SETTIMANALE', 'lavoro settimanale oltre ' + cfg.maxWorkWeek + ' min'); } };
      const nav = t0 > 0 && env.loc[loc]?.porto && env.loc[t.ritiro]?.porto && env.loc[loc].porto !== env.loc[t.ritiro].porto;
      let credited = false;
      if (nav) { const key = Math.floor(depart / 1440); credited = !navDays.has(key); navDays.add(key); navs.push({ day: key, trip: t.id, credited }); }
      if (t0 > 0) drive(t0, 'guida-vuoto', loc, t.ritiro, nav ? (credited ? 'navetta' : 'navetta-ripetuta') : undefined);
      empty += t0;
      const arr = time;
      if (time > S + cfg.tolerance) return stop(t, 'APPUNTAMENTO', 'appuntamento non rispettato dopo pausa obbligatoria');
      if (time < S) { const brk = S - time >= cfg.breakMin; seg.push({ k: brk ? 'pausa' : 'attesa', from: time, to: S }); wait += S - time; if (brk) sinceBreak = 0; time = S; }
      const begin = time;
      const cal=env.calendarioTerminal73,rr=cal||env.tempiTerminal73?roles(t):null;
      const gate=(id,op,a,b)=>{if(cal){const x=cal.check(id,op,a,b,t);if(x)throw stop(t,x.code,x.reason);}};
      { const cw = closedWhy(env, cfg, t.ritiro, time); if (cw) return stop(t, 'PORTO_CHIUSO', 'ritiro: ' + cw); }
      if(R.ritiroPorto&&time<R.ritiroPorto.a)return stop(t,'RITIRO_PORTO_NON_APERTO73','Ritiro prima della finestra autorizzata');
      serve(portSvc(env, cfg, t.ritiro, time, dirOf(t),R.ritiroPorto?'ritiro_'+R.ritiroPorto.pv:rr?.ritiro?.op), t.ritiro);
      gate(t.ritiro,R.ritiroPorto?'ritiro_'+R.ritiroPorto.pv:rr?.ritiro?.op,begin,time);
      if(R.ritiroPorto){
        if(time>R.ritiroPorto.z)return stop(t,'RITIRO_PORTO_CUTOFF73','Ritiro oltre la finestra autorizzata');
        for(let m=begin;m<=time;m++){const o=isOpen(env.loc[t.ritiro],m);if(o.noData||!o.ok)return stop(t,'ORARIO_RITIRO_PORTO73','Terminal chiuso o orario non verificato durante il ritiro');}
      }
      const fineRitiroPorto=R.ritiroPorto?time:null;
      let arrivoFinale=null;
      for (const l of R.L) {
        if (l.min > 0) drive(l.min, 'guida-carico', l.from, l.to, undefined, l.pv);
        const arrivoTappa=time,finale=t.tipo==='diretto'&&l.to===t.riconsegna&&(l===R.L.at(-1)||l===R.L.at(-2)&&R.L.at(-1).from===l.to&&R.L.at(-1).min===0);
        if(finale&&arrivoFinale==null)arrivoFinale=arrivoTappa;
        if (l.at != null) { if (time > l.at + cfg.tolerance) return stop(t, 'APPUNTAMENTO', 'appuntamento intermedio non rispettato presso ' + l.to); if (time < l.at) { const brk = l.at - time >= cfg.breakMin; seg.push({ k: brk ? 'pausa' : 'attesa', from: time, to: l.at }); wait += l.at - time; if (brk) sinceBreak = 0; time = l.at; } }
        if (R.ritiroPorto||!(t.tipo === 'diretto' && l === R.L[R.L.length - 1])) { const cw = isOpen(env.loc[l.to], time).ok ? null : closedWhy(env, cfg, l.to, time); if (cw) return stop(t, 'PORTO_CHIUSO', 'destinazione: ' + cw); }
        if (l.svc) serve(l.svc, l.to);
        if(!finale)gate(l.to,rr?.destinazione?.op,arrivoTappa,time);
      }
      const last = R.L[R.L.length - 1].to;
      if (t.acc && (t.acc.a != null || t.acc.z != null)) {
        if (t.acc.z != null && time > t.acc.z) return stop(t, 'ACCETTAZIONE_CUTOFF', 'riconsegna oltre il cut-off (' + hm(t.acc.z) + ')');
        if (t.acc.a != null && time < t.acc.a) { if (t.acc.a - time > (cfg.maxAccWait ?? 120)) return stop(t, 'ACCETTAZIONE_NON_APERTA', 'riconsegna prima dell’apertura accettazione (' + hm(t.acc.a) + ')'); seg.push({ k: 'attesa', from: time, to: t.acc.a }); wait += t.acc.a - time; time = t.acc.a; }
      }
      if (t.tipo === 'diretto') {
        { const cw = closedWhy(env, cfg, last, time); if (cw) return stop(t, 'PORTO_CHIUSO', 'riconsegna: ' + cw); }
        if(!R.ritiroPorto){
          const stimato=env.tempiTerminal73?.stima(last,rr?.riconsegna?.op,time);
          serve(portSvc(env, cfg, last, time, dirOf(t),rr?.riconsegna?.op), last);
          if(['media_dichiarata','intervallo_dichiarato'].includes(stimato?.stato)&&t.acc?.z!=null&&time>t.acc.z)return stop(t,'ACCETTAZIONE_CUTOFF','permanenza stimata oltre cut-off ('+hm(t.acc.z)+')');
        }
        gate(last,rr?.riconsegna?.op,arrivoFinale??time,time);
      }
      duty.end = time; duty.n++;
      const span = time - duty.start;
      if (span > cfg.maxSpanReduced) return stop(t, 'LIMITE_IMPEGNO', 'impegno giornaliero oltre ' + cfg.maxSpanReduced + ' min');
      if (span > cfg.maxSpan) { duty.red = true; if (countWk('red', wkOf(duty.start)) > cfg.reducedPerWeek) return stop(t, 'LIMITE_IMPEGNO', 'riposo ridotto oltre ' + cfg.reducedPerWeek + ' volte a settimana'); }
      if (nightHit(duty.start, duty.end) && duty.work > cfg.nightWork) return stop(t, 'LAVORO_NOTTURNO', 'lavoro notturno oltre ' + cfg.nightWork + ' min');
      const dur = time - begin + t0; if (dur >= cfg.heavyMin) heavy++;
      per.push({ id: t.id, start: S, arr, begin, end: time, empty: t0, order: duty.n, paired: duty.n > 1, dwell: R.L[0].svc, dwellSrc: R.L[0].src,...(R.ritiroPorto?{fineRitiroPorto}: {}) });
      earn += (t.valore || 0) + (credited ? cfg.navettaValue : 0);
      days.add(Math.floor(S / 1440)); loc = last; now = time;
    } catch (x) { if (x && x.ok === false) return x; throw x; }
  }
  if (duty) duties.push(duty);
  const byWeek = {}; for (const d of duties) { const w = wkOf(d.start); (byWeek[w] ||= []).push(d); }
  for (const [w, ds] of Object.entries(byWeek)) {
    const ws = +w * 1440, we = ws + 7 * 1440, dd = new Set(ds.flatMap(d => [Math.floor(d.start / 1440), Math.floor(d.end / 1440)]).filter(x => x >= +w && x < +w + 7));
    if (dd.size < 6) continue;
    const idle = []; let p = ws; for (const d of [...ds].sort((a, b) => a.start - b.start)) { idle.push(d.start - p); p = Math.max(p, d.end); } idle.push(we - p);
    if (Math.max(...idle) < cfg.weeklyRestReduced) { const lt = trips.filter(t => wkOf(t.start) === +w).at(-1) || trips.at(-1); return stop(lt, 'RIPOSO_SETTIMANALE', 'nessun riposo settimanale di almeno ' + cfg.weeklyRestReduced + ' min'); }
  }
  const engaged = duties.reduce((s, d) => s + d.end - d.start, 0);
  return { ok: true, seg, per, navs, duties, earn, engaged, drive: driveTot, empty, wait, heavy, work: driveTot + svcTot, days: days.size, n: trips.length, endLoc: loc, legal: { maxDriveDay: Math.max(0, ...duties.map(d => d.drive)), maxSpan: Math.max(0, ...duties.map(d => d.end - d.start)), ext: duties.filter(d => d.ext).length, reduced: duties.filter(d => d.red).length, maxWeekDrive: Math.max(0, ...Object.values(wk)), maxWeekWork: Math.max(0, ...Object.values(wkWork)) } };
}

const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const std = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
function objective(evs, cfg, days, drivers) {
  const w = cfg.weights, earn = evs.map(e => e.earn), hrs = evs.map(e => e.engaged / 60);
  const need = drivers.map(d => needDaily(cfg, d) * days), T = Math.max(1, mean(need));
  const short = earn.reduce((s, x, i) => s + Math.max(0, need[i] - x), 0) / (T * evs.length);
  return w.econ * std(earn) / T + w.hours * std(hrs) / 9 + w.shortfall * short + w.empty * evs.reduce((s, e) => s + e.empty, 0) / 60 / evs.length + (w.wait || 0) * evs.reduce((s, e) => s + e.wait, 0) / 60 / evs.length + (w.burden || 0) * std(evs.map(e => e.heavy));
}
const PR = { alta: 0, normale: 1, bassa: 2 };
const byStart = (a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id));

export function planTrips(rawTrips, drivers, env, cfg, opts = {}) {
  cfg = { ...DEFAULTS, ...cfg, weights: { ...DEFAULTS.weights, ...cfg?.weights }, portHours: { ...DEFAULTS.portHours, ...cfg?.portHours } };
  const locks = opts.locks || {};
  const trips = rawTrips.map(normalizeTrip), unassigned = [], valid = [], candCount = {};
  for (const t of trips) {
    const e = validateTrip(t, env);
    if (e.length) { unassigned.push({ id: t.id, code: e[0][0], reason: e.map(x => x[1]).join('; ') }); continue; }
    const R = legs(t, env, cfg);
    if (R.err) { unassigned.push({ id: t.id, code: 'PERCORRENZA', reason: R.err }); continue; }
    { const cw = closedWhy(env, cfg, t.ritiro, t.start); if (cw) { unassigned.push({ id: t.id, code: 'PORTO_CHIUSO', reason: 'ritiro: ' + cw }); continue; } }
    const cand = drivers.filter(d => compat(d, t));
    if (!cand.length) { unassigned.push({ id: t.id, code: 'NESSUN_MEZZO_COMPATIBILE', reason: (drivers.every(d => !d.formati?.length) ? 'nessun autista con formati configurati; ' : '') + 'nessun autista/mezzo compatibile con formato ' + t.formato + ' e compagnia ' + t.compagnia }); continue; }
    const solo = cand.map(d => evaluate(d, [t], env, cfg));
    if (!solo.some(r => r.ok) && !(opts.sequenza && locks[t.id])) { const c = {}; solo.forEach(r => c[r.reason] = (c[r.reason] || 0) + 1); unassigned.push({ id: t.id, code: 'IMPOSSIBILE_DA_SOLO', reason: 'non eseguibile da nessun autista nemmeno libero: ' + Object.entries(c).sort((a, b) => b[1] - a[1])[0][0] }); continue; }
    candCount[t.id] = solo.filter(r => r.ok).length;
    valid.push(t);
  }
  const order = [...valid].sort((a, b) => (opts.sequenza ? 0 : (PR[a.priorita] ?? 1) - (PR[b.priorita] ?? 1)) || byStart(a, b));
  const days = Math.max(1, new Set(valid.map(t => Math.floor(t.start / 1440))).size);
  const lists = Object.fromEntries(drivers.map(d => [d.id, []]));
  const evs = Object.fromEntries(drivers.map(d => [d.id, evaluate(d, [], env, cfg)]));
  const J = () => objective(drivers.map(d => evs[d.id]), cfg, days, drivers);
  const failInfo = {}, lockedIds = new Set();
  for (const t of order) {
    const d = drivers.find(x => x.id === locks[t.id]); if (!d) continue;
    const r = evaluate(d, [...lists[d.id], t].sort(byStart), env, cfg);
    if (r.ok) { lists[d.id] = [...lists[d.id], t].sort(byStart); evs[d.id] = r; lockedIds.add(t.id); }
    else unassigned.push({ id: t.id, code: 'BLOCCO_NON_VALIDO', reason: 'assegnazione bloccata non eseguibile: ' + r.reason });
  }
  const pending = order.filter(t => !lockedIds.has(t.id) && !unassigned.some(u => u.id === t.id));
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
  let left = pending.filter(t => !place(t));
  for (let pass = 0; pass < 2; pass++) {
    let moved = false;
    for (const d1 of drivers) for (const t of [...lists[d1.id]]) {
      if (lockedIds.has(t.id)) continue;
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

export function legalSummary(byDriver, cfg) {
  return {
    versione: RULES.version, stato: RULES.stato,
    violazioni: 0,
    verificate: ['guida giornaliera', 'guida continua e pause', 'guida settimanale e bisettimanale', 'impegno giornaliero e riposo giornaliero (anche ridotto)', 'lavoro settimanale', 'lavoro notturno', 'riposo settimanale (settimane con ≥6 giorni pianificati)', ...(cfg.divieti?.length ? ['divieti di circolazione caricati'] : [])],
    nonVerificabili: [...RULES.nonVerificabile.filter(x => cfg.divieti?.length ? !x.startsWith('Divieti') : true)],
    massimi: { guidaGiorno: Math.max(0, ...byDriver.map(b => b.ev.legal.maxDriveDay)), impegno: Math.max(0, ...byDriver.map(b => b.ev.legal.maxSpan)), guidaSettimana: Math.max(0, ...byDriver.map(b => b.ev.legal.maxWeekDrive)), lavoroSettimana: Math.max(0, ...byDriver.map(b => b.ev.legal.maxWeekWork)) },
  };
}

/** Alternative per un viaggio assegnato: altri autisti eseguibili, con variazione dell'obiettivo (più basso = meglio). */
export function alternatives(plan, tripId, env, n = 3) {
  const { cfg, byDriver } = plan, cur = byDriver.find(b => b.trips.some(t => t.id === tripId)); if (!cur) return [];
  const t = cur.trips.find(x => x.id === tripId), days = plan.kpi.days, drivers = byDriver.map(b => b.driver);
  const evs = Object.fromEntries(byDriver.map(b => [b.driver.id, b.ev])), J = () => objective(drivers.map(d => evs[d.id]), cfg, days, drivers), base = J(), out = [];
  const r1 = evaluate(cur.driver, cur.trips.filter(x => x.id !== tripId), env, cfg); if (!r1.ok) return [];
  for (const b of byDriver) {
    if (b === cur || !compat(b.driver, t)) continue;
    const r2 = evaluate(b.driver, [...b.trips, t].sort(byStart), env, cfg); if (!r2.ok) continue;
    const p1 = evs[cur.driver.id], p2 = evs[b.driver.id]; evs[cur.driver.id] = r1; evs[b.driver.id] = r2; const j = J(); evs[cur.driver.id] = p1; evs[b.driver.id] = p2;
    out.push({ driver: b.driver.id, nome: b.driver.nome, delta: j - base, vuoto: r2.empty - b.ev.empty, guadagno: r2.earn });
  }
  return out.sort((a, b) => a.delta - b.delta).slice(0, n);
}

export function hashInputs(o) { const s = JSON.stringify(o); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }
