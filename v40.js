import { shiftDate } from './trips.js';
import {porto38} from './operativo38.mjs';
const pad = n => String(n).padStart(2, '0');
/** Sposta data/ora di un viaggio di `delta` minuti (anche oltre la mezzanotte). */
export function shiftTime(data, ora, delta) {
  const [h, m] = ora.split(':').map(Number), tot = h * 60 + m + delta, d = Math.floor(tot / 1440), r = ((tot % 1440) + 1440) % 1440;
  return { data: d ? shiftDate(data, d) : data, ora: pad(Math.floor(r / 60)) + ':' + pad(r % 60) };
}
/** Pixel trascinati → minuti, arrotondati a `step`. */
export const snapMin = (dx, pxPerMin, step = 30) => Math.round(dx / pxPerMin / step) * step;
/** Finestra oraria (minuti assoluti) che contiene tutti gli intervalli del giorno, arrotondata all'ora, minimo 8 ore. */
export function dayWindow(items, dayStart) {
  const hit = items.filter(i => i.to > dayStart && i.from < dayStart + 1440);
  if (!hit.length) return { a: dayStart + 360, z: dayStart + 1080 };
  let a = Math.floor((Math.max(Math.min(...hit.map(i => i.from)), dayStart) - 30) / 60) * 60, z = Math.ceil((Math.min(Math.max(...hit.map(i => i.to)), dayStart + 1440) + 30) / 60) * 60;
  a = Math.max(a, dayStart); z = Math.min(z, dayStart + 1440);
  if (z - a < 480) { const e = Math.ceil((480 - (z - a)) / 2 / 60) * 60; a = Math.max(dayStart, a - e); z = Math.min(dayStart + 1440, a + 480 > z ? a + 480 : z); }
  return { a, z };
}
/** Valori proposti per un cliente: confermati se provengono dall'anagrafica LTS (stabilimento), suggeriti se dall'ultimo viaggio. */
export function prefill(trips, locations, cliente, nz, operazione) {
  const n = nz(cliente || ''); if (!n) return { values: {}, prov: {} };
  const last = [...trips].reverse().find(t => nz(t.cliente) === n && (!operazione || t.operazione === operazione)), site = locations.find(l => l.cliente && nz(l.cliente) === n), values = {}, prov = {};
  if (last) for (const k of ['compagnia', 'formato', 'tipo', 'ora', 'ritiro', 'destinazione', 'riconsegna']) if (last[k] != null && last[k] !== '') { values[k] = last[k]; prov[k] = 'suggerito'; }
  if (site) { values.destinazione = site.id; prov.destinazione = 'confermato'; }
  return { values, prov, da: last ? last.id : null };
}
/** Accettazioni con cut-off entro `ore` ore (non ancora scaduto). */
export function urgentAcceptances(navi, now, tsOf, ore = 24) {
  return navi.filter(n => { const z = n.cutoff ? tsOf(n.cutoff.slice(0, 10), n.cutoff.slice(11, 16)) : null; return z != null && z >= now && (z - now) / 60 < ore; });
}
/** Autisti disponibili nel giorno (non indisponibili). */
export const driversFree = (drivers, data) => drivers.filter(d => !(d.indisponibile || []).includes(data));
/** Archivio: viaggi completati raggruppati per data, con totali. */
export function archiveGroups(trips, q = '') {
  const s = q.trim().toLowerCase(), L = trips.filter(t => t.esec === 'completato' && (!s || [t.id, t.cliente, t.compagnia, t.booking, t.container].filter(Boolean).join(' ').toLowerCase().includes(s))).sort((a, b) => (b.data + b.ora).localeCompare(a.data + a.ora)), m = new Map();
  for (const t of L) { const g = m.get(t.data) || { data: t.data, trips: [], tot: 0 }; g.trips.push(t); g.tot += +t.valore || 0; m.set(t.data, g); }
  return [...m.values()];
}
/** Compenso del giorno: ogni viaggio, con la propria navetta riconosciuta dal motore, appartiene al giorno in cui inizia (anche se la navetta parte la sera prima): la somma dei giorni coincide con il totale del motore. */
export function dayEarn(per, valueOf, navs, day, navettaValue) {
  return per.filter(y => Math.floor(y.begin / 1440) === day).reduce((q, y) => q + (Number.isFinite(y.porto38Euro)?y.porto38Euro:(+valueOf(y.id) || 0)) + ((navs || []).some(n => n.trip === y.id && n.credited) ? +navettaValue || 0 : 0), 0);
}
/**
 * Applica `mutate` in modo atomico: se dopo il ricalcolo compare un nuovo viaggio non assegnato (o `check` fallisce)
 * ripristina integralmente lo stato salvato da `c.snapshot()` (piano, assegnazioni, blocchi, approvazione, viaggi).
 * c: { snapshot(), restore(s), getPlan(), regenerate() }. Restituisce { ok, fresh?, snap }.
 */
export function atomically(c, mutate, check) {
  const failed0 = new Set(c.getPlan().unassigned.map(u => u.id)), snap = c.snapshot();
  mutate(); c.regenerate();
  const p1 = c.getPlan(), fresh = p1.unassigned.find(u => !failed0.has(u.id)), bad = fresh ? null : check?.(p1);
  if (fresh || bad) { c.restore(snap); return { ok: false, fresh, bad }; }
  return { ok: true };
}
/**
 * Sposta un viaggio (o un abbinato) partendo dall'orario visualizzato nel piano e agendo sui viaggi originali.
 * Atomico (vedi `atomically`): rifiuta e ripristina tutto se compaiono nuovi non assegnati o se un abbinato si scioglie.
 * c: { trips (originali), locks, snapshot, restore, getPlan, regenerate }. Restituisce { ok, reason?, from, to, ids }.
 */
export function tryMove(c, id, delta, drv) {
  const hit = c.getPlan().byDriver.flatMap(b => b.trips.map(t => [t, b.driver.id])).find(([t]) => t.id === id);
  if (!hit) return { ok: false, reason: 'viaggio non assegnato: nessuna base per lo spostamento', ids: [id] };
  const [shown, from] = hit, ids = shown.merged || [id], orig = ids.map(i => c.trips.find(t => t.id === i));
  if (orig.some(t => !t)) return { ok: false, reason: 'viaggio originale non trovato', ids };
  const r = atomically(c, () => {
    if (delta) { if (ids.length === 1) Object.assign(orig[0], shiftTime(shown.data, shown.ora, delta)); else orig.forEach(t => Object.assign(t, shiftTime(t.data, t.ora, delta))); }
    c.locks[id] = drv || from;
  }, p => (p.byDriver.some(b => b.trips.some(t => t.id === id)) ? null : 'l’abbinamento non è più valido'));
  if (!r.ok) return { ok: false, reason: r.fresh ? (r.fresh.reason || r.fresh.code) + ' (' + r.fresh.id + ')' : r.bad, from, to: from, ids };
  return { ok: true, from, to: c.getPlan().byDriver.find(b => b.trips.some(t => t.id === id)).driver.id, ids };
}

/** Tutte le date effettive di esecuzione del piano: dal giorno di partenza (anche a vuoto) a quello di fine di ogni viaggio, più eventuali giorni extra (es. non assegnati). */
export function planDays(plan, extra = []) {
  const s = new Set(extra.filter(d => d != null));
  for (const b of plan.byDriver) for (const x of b.ev.per) for (let d = Math.floor((x.begin - (x.empty || 0)) / 1440), e = Math.floor((x.end - 1) / 1440); d <= e; d++) s.add(d);
  return [...s].sort((a, b) => a - b);
}
const toMin = (d, o) => Date.parse(d + 'T' + o + ':00Z') / 60000;
/**
 * Modifica manuale (data, ora, compenso) applicata ai viaggi ORIGINALI, mai alle copie derivate, in modo atomico.
 * Per un abbinato lo scostamento orario è applicato a entrambi gli originali; il compenso dell'abbinato (somma) non è
 * modificabile qui. Se non può essere applicata realmente (originale mancante, abbinamento sciolto, nuovi non assegnati)
 * ripristina integralmente lo stato precedente. f: { data, ora, valore? }. Restituisce { ok, reason? }.
 */
export function editTrip(c, id, f) {
  const p = c.getPlan(), shown = p.byDriver.flatMap(b => b.trips).find(t => t.id === id), ids = shown?.merged || [id], orig = ids.map(i => c.trips.find(t => t.id === i));
  if (orig.some(t => !t)) return { ok: false, reason: 'viaggio originale non trovato: nessuna modifica applicata' };
  if (ids.length > 1 && 'valore' in f && (f.valore ?? null) !== (shown.valore ?? null)) return { ok: false, reason: 'il compenso di un abbinato si modifica sui singoli viaggi' };
  const r = atomically(c, () => {
    if (ids.length > 1) { const d = toMin(f.data, f.ora) - toMin(shown.data, shown.ora); if (d) orig.forEach(t => Object.assign(t, shiftTime(t.data, t.ora, d))); }
    else { Object.assign(orig[0], { data: f.data, ora: f.ora }); if ('valore' in f) orig[0].valore = f.valore; }
  }, q => (ids.length > 1 && !q.byDriver.some(b => b.trips.some(t => t.id === id)) ? 'l’abbinamento non è più valido' : null));
  return r.ok ? { ok: true } : { ok: false, reason: r.fresh ? (r.fresh.reason || r.fresh.code) + ' (' + r.fresh.id + ')' : r.bad };
}

/** F18: read-only dispatch queue for a selected appointment date.
 * Plan rows and merged original IDs are reconciled, never treated as new work.
 * Unknown/contradictory data remains visible, never assigned automatically. */
export function codaPlancia18({trips=[],derived={},plan=null,data}){
 const open=trips.filter(t=>t&&t.esec!=='completato'), raw=new Map(), looked=new Map(), counts=new Map();
 for(const t of open){if(!t.id)continue;counts.set(t.id,(counts.get(t.id)||0)+1);raw.set(t.id,t);looked.set(t.id,t);}
 for(const t of Object.values(derived||{}))if(t?.id)looked.set(t.id,t);
 const refs=t=>[...new Set([t?.id,...(Array.isArray(t?.merged)?t.merged:[])].filter(Boolean))];
 const assigned=new Map(),assignedStarts=new Map(),blocked=new Set(),coda=[],vis=new Set(),anomalie=[];
 const mark=(m,id)=>m.set(id,(m.get(id)||0)+1);
 const validDate=validaDataPlancia;
 for(const t of open)if(!validDate(t.data))anomalie.push('Richiesta senza data valida: '+(t.id??'n.d.'));
 if(plan){
  for(const b of plan.byDriver||[])for(const t of b.trips||[]){
   const per=(b.ev?.per||[]).filter(x=>x.id===t.id);
   if(per.length!==1){anomalie.push('Piano senza intervallo univoco: '+t.id);continue;}
   for(const id of refs(t)){mark(assigned,id);if(Number.isFinite(per[0].begin)){const stamp=new Date(Math.floor(per[0].begin/1440)*86400000);if(Number.isFinite(stamp.getTime()))assignedStarts.set(id,stamp.toISOString().slice(0,10));}}
  }
  const nonAssegnati=new Map();
  for(const u of plan.unassigned||[])for(const id of refs(looked.get(u?.id)))mark(nonAssegnati,id);
  for(const u of plan.unassigned||[]){
   const t=looked.get(u?.id);
   if(!t){if(u?.id)blocked.add(u.id);anomalie.push('Viaggio non assegnato senza richiesta identificabile: '+(u?.id??'n.d.'));continue;}
   const members=refs(t);members.forEach(id=>blocked.add(id));
   if(vis.has(u.id)){anomalie.push('Non assegnato duplicato: '+u.id);continue;}vis.add(u.id);
   if(!validDate(t.data)){anomalie.push('Non assegnato senza data valida: '+u.id);continue;}
   if(t.data!==data)continue;
   if(t.esec==='completato'||members.some(id=>assigned.has(id)||counts.get(id)>1||nonAssegnati.get(id)>1)||[...(Array.isArray(t.merged)?t.merged:[])].some(id=>!raw.has(id))){
    anomalie.push('Riferimento in conflitto con il piano: '+u.id);coda.push({id:u.id,tipo:'incoerente',trip:t,modifica:false,originale:raw.has(u.id)});continue;
   }
   coda.push({id:u.id,tipo:'non_assegnato',trip:t,code:u.code,reason:u.reason||(!raw.has(u.id)?'Abbinamento derivato: consultare i viaggi originali.':undefined),modifica:raw.has(u.id),originale:raw.has(u.id)});
  }
 }
 for(const t of open){
  if(t.data!==data)continue;
  if(!t.id||counts.get(t.id)>1){if(!vis.has(t.id)){vis.add(t.id);coda.push({id:t.id,tipo:'incoerente',trip:t,modifica:false,originale:false});anomalie.push('Richiesta senza identificativo univoco: '+(t.id??'n.d.'));}continue;}
  if((assigned.get(t.id)||0)>1){anomalie.push('Riferimento assegnato più volte: '+t.id);if(!vis.has(t.id))coda.push({id:t.id,tipo:'incoerente',trip:t,modifica:false,originale:true});continue;}
  if(assigned.has(t.id)||blocked.has(t.id)||vis.has(t.id))continue;
  coda.push({id:t.id,tipo:plan?'fuori_piano':'da_programmare',trip:t,modifica:false,originale:true});
 }
 coda.sort((a,b)=>String(a.trip?.ora||'99:99').localeCompare(String(b.trip?.ora||'99:99'))||String(a.id).localeCompare(String(b.id)));
 return {data,coda,anomalie:[...new Set(anomalie)],inizioAltraData:open.filter(t=>t.data===data&&counts.get(t.id)===1&&assigned.get(t.id)===1&&assignedStarts.has(t.id)&&assignedStarts.get(t.id)!==data&&!blocked.has(t.id)).length,richieste:open.filter(t=>t.data===data).length,haPiano:!!plan};
}
/** Clipped planned segments (not tachograph activity). Null for unavailable data. */
export function minutiPlancia18(seg,d0,k){
 if(!Array.isArray(seg)||!Number.isFinite(d0))return null;
 const L=seg.filter(s=>typeof s?.k==='string'&&k(s.k));if(L.some(s=>!Number.isFinite(s.from)||!Number.isFinite(s.to)||s.to<s.from))return null;
 const slices=L.map(s=>[Math.max(s.from,d0),Math.min(s.to,d0+1440)]).filter(([a,b])=>a<b).sort((a,b)=>a[0]-b[0]);if(slices.some((s,i)=>i>0&&s[0]<slices[i-1][1]))return null;return slices.reduce((n,[a,b])=>n+b-a,0);
}

/** Data civile esatta, per non collocare 31 febbraio nella data normalizzata. */
export function validaDataPlancia(d){
 return typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
}
/** Proiezione del compenso V7.1, nessuna correzione di tariffe o navetta.
 * n.d. se mancano valori originari, importi non finiti o navetta legacy.
 * Non è retribuzione effettiva né un valore per conducenti senza viaggi iniziati. */
export function stimaCompensoPlancia({per=[],navs=[],day,tripOf,originali=[]}){
 const started=per.filter(x=>Math.floor(x.begin/1440)===day);
 if(!started.length)return {stato:'senza_inizio',valore:null};
 const valido=x=>x!==null&&x!==undefined&&x!==''&&typeof x!=='boolean'&&Number.isFinite(Number(x));
 const orig=new Map(),cnt=new Map();
 for(const t of originali){orig.set(t.id,t);cnt.set(t.id,(cnt.get(t.id)||0)+1);}
 const ids=new Set();
 for(const x of started){
  if(ids.has(x.id))return {stato:'incerto',valore:null};ids.add(x.id);
  const t=tripOf(x.id);
  if(!t||x.porto38Incerto||navs.some(n=>n.trip===x.id&&n.credited))return {stato:'incerto',valore:null};
  const fas=porto38(t)&&!t.merged&&(t.valore==null||t.valore==='')&&[0,15].includes(x.porto38Euro)&&['M','P'].includes(x.porto38Fascia);
  if(!fas&&!valido(t.valore))return {stato:'incerto',valore:null};
  const members=Array.isArray(t.merged)?t.merged:[t.id];
  if(!members.length||new Set(members).size!==members.length||members.some(id=>cnt.get(id)!==1||(!fas&&!valido(orig.get(id)?.valore))||(fas&&!porto38(orig.get(id)))))return {stato:'incerto',valore:null};
 }
 const valore=dayEarn(started,id=>tripOf(id).valore,navs,day,0);
 return Number.isFinite(valore)?{stato:'stimato',valore}:{stato:'incerto',valore:null};
}
export function riepilogoEquitaPlancia(stime){
 const valori=stime.filter(s=>s.stato==='stimato'&&Number.isFinite(s.valore)).map(s=>s.valore);
 return {noti:valori.length,incerti:stime.filter(s=>s.stato==='incerto').length,senzaInizio:stime.filter(s=>s.stato==='senza_inizio').length,min:valori.length?Math.min(...valori):null,max:valori.length?Math.max(...valori):null,delta:valori.length>=2?Math.max(...valori)-Math.min(...valori):null};
}
