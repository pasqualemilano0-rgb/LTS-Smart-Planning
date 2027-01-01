/** Fase 7: solo proposte su alternative di appuntamento dichiarate,
 * senza inventare slot, accelerare il carico/scarico o togliere riposi.
 * Il tempo KPI "wait" del motore include intervalli usati come pausa:
 * controllare anche l'impegno/riposi nel replay completo. */
import {dayIndex,dayToDate,parseTime,normalizeTrip} from './engine.js';
import {guardiaPorto73} from './porto73.mjs';
import {metriVuoto73,rischioPosizionamenti73,saldoUguale73} from './posizionamenti73.mjs';
const validDate=d=>dayIndex(d)!=null&&dayToDate(dayIndex(d))===d;
const txt=v=>typeof v==='string'&&v.trim().length>0;
const meta=v=>v?.verificato===true&&txt(v.fonte)&&txt(v.rilevatoIl)&&Number.isFinite(Date.parse(v.rilevatoIl));
const m=v=>typeof v==='string'&&/^\d\d:\d\d$/.test(v)?parseTime(v):null;
const dow=d=>new Date(d+'T00:00:00Z').getUTCDay();
const get=(o,id)=>o instanceof Map?o.get(id):Object.hasOwn(o??{},id)?o[id]:undefined;
const known=r=>r&&!r.congelato&&!r.completato&&r.stato!=='da_verificare'&&Number.isSafeInteger(r.nettoCents);
export function configuraAttese73(x,dist){
 if(x==null||x.attivo===false)return null;
 if(x.attivo!==true||x.modalita!=='simulazione'||!meta(x)||!dist||!Number.isSafeInteger(x.maxSpostamentoMin)||x.maxSpostamentoMin<=0||x.maxSpostamentoMin>120||!Array.isArray(x.alternative))throw Error('Alternative di appuntamento esplicite e verificate richieste');
 const alternative=new Map();for(const a of x.alternative){
  if(!txt(a?.id)||alternative.has(a.id)||!txt(a.uid)||!validDate(a.data)||m(a.oraAttuale)==null||a.flessibile!==true||!meta(a)||!Array.isArray(a.orari)||!a.orari.length||a.orari.some(o=>m(o)==null)||new Set(a.orari).size!==a.orari.length)throw Error('Alternativa in conflitto o non verificata');
  alternative.set(a.id,{...a,orari:[...a.orari]});
 }
 return {dist,alternative,maxSpostamentoMin:x.maxSpostamentoMin};
}
export function protettoAttese73(t,locks,legati=new Set()){
 // Confirmed/approved/locked, booking, linked operations and weekends
 // stay opaque. An existing appointment without explicit flexibility
 // is never moved, even if its status is "programmato".
 return !t||dow(t.data)===6||dow(t.data)===0||get(locks,t.id)!=null||legati.has(t.id)||t.approvato===true||t.appuntamentoConfermato===true||t.orarioConfermato===true||t.orarioFisso===true||t.booking||t.dh||t.merged||t.via?.length||t.porto73?.viaggioSuccessivo||t.tipo!=='diretto'||t.recupero||t.esec&&!['da_ritirare','pronto','attesa_disp','da_verificare','programmato'].includes(t.esec);
}
export function alternativeAttese73({groups,righe,config,locks={},legati=new Set(),check=()=>{}}){
 if(!config)return [];
 const rows=new Map(righe.map(r=>[r.id,r])),out=[];
 const protetti=new Set(legati);for(const g of groups)for(const t of g.trips)if(t.porto73?.viaggioSuccessivo){protetti.add(t.id);protetti.add(t.porto73.viaggioSuccessivo);}
 for(const g of groups){
  check();if(!g.ev?.ok||g.ev.wait<=0)continue;
  const per=new Map(g.ev.per.map(p=>[p.id,p]));
  for(let i=0;i<g.trips.length;i++){
   const t=g.trips[i],r=rows.get(t.id),a=config.alternative.get(t.id),p=per.get(t.id);
   if(!a||!p||!known(r)||r.autista!==g.driver.id||a.uid!==t.uid||a.data!==t.data||a.oraAttuale!==t.ora||protettoAttese73(t,locks,protetti))continue;
   const prev=g.trips[i-1],next=g.trips[i+1],before=prev?.data===t.data?Math.max(0,p.begin-per.get(prev.id).end-p.empty):0,after=next?.data===t.data?Math.max(0,per.get(next.id).begin-p.end-per.get(next.id).empty):0;
   for(const ora of a.orari){const delta=m(ora)-m(t.ora);if(!delta||Math.abs(delta)>config.maxSpostamentoMin)continue;
    // Rank gap adjacent to this job; actual savings only after replay.
    const stima=Math.min(Math.abs(delta),delta<0?before:after);
    if(stima>0)out.push({id:t.id,autista:g.driver.id,da:t.ora,a:ora,delta,stima});
   }
  }
 }
 return out.sort((a,b)=>b.stima-a.stima||Math.abs(a.delta)-Math.abs(b.delta)||a.id.localeCompare(b.id)||a.a.localeCompare(b.a));
}
const sum=(groups,k)=>groups.reduce((n,g)=>n+g.ev[k],0);
const legalKeys=['maxDriveDay','maxSpan','ext','reduced','maxWeekDrive','maxWeekWork'];
/** A single explicit appointment change. Preserve same driver, all other
 * appointment and actual planned timings, and every route/time requirement. */
export function guardiaAttese73(after,before,config,q){
 if(!config||!q)return 'ALTERNATIVA_NON_VERIFICATA';
 const a=config.alternative.get(q.id);
 const map=gs=>new Map(gs.flatMap(g=>g.trips.map(t=>[t.id,{t,g,p:g.ev.per.find(p=>p.id===t.id)}]))),A=map(after.groups),B=map(before.groups),b=B.get(q.id),c=A.get(q.id);
 if(!a||!b||!c||protettoAttese73(b.t,{})||a.uid!==b.t.uid||a.data!==b.t.data||a.oraAttuale!==q.da||b.t.ora!==q.da||c.t.ora!==q.a||!a.orari.includes(q.a)||q.da===q.a||Math.abs(m(q.a)-m(q.da))>config.maxSpostamentoMin)return 'ALTERNATIVA_NON_VERIFICATA';
 if(A.size!==B.size||A.size!==after.groups.reduce((n,g)=>n+g.trips.length,0)||B.size!==before.groups.reduce((n,g)=>n+g.trips.length,0))return 'PARTIZIONE';
 for(const [id,x] of B){const y=A.get(id);if(!y||!x.p||!y.p||x.g.driver.id!==y.g.driver.id)return 'PARTIZIONE';
  const expected=id===q.id?normalizeTrip({...x.t,ora:q.a}):x.t;
  if(JSON.stringify(expected)!==JSON.stringify(y.t)||id!==q.id&&(x.p.begin!==y.p.begin||x.p.end!==y.p.end)||id===q.id&&y.p.begin!==y.p.start)return 'ORARI_PROTETTI';
 }
 const v0=metriVuoto73(before.groups,config.dist),v1=metriVuoto73(after.groups,config.dist);
 if(v0==null||v1==null||v1>v0||sum(after.groups,'empty')>sum(before.groups,'empty')||sum(after.groups,'drive')>sum(before.groups,'drive')||sum(after.groups,'work')>sum(before.groups,'work'))return 'PERCORRENZE_O_LAVORO';
 if(!(sum(after.groups,'wait')<sum(before.groups,'wait')&&sum(after.groups,'engaged')<sum(before.groups,'engaged')))return 'NESSUN_RISPARMIO_REALE_IMPEGNO';
 const oldG=new Map(before.groups.map(g=>[g.driver.id,g]));if(after.groups.some(g=>!g.ev.ok||!oldG.has(g.driver.id)||legalKeys.some(k=>!Number.isFinite(g.ev.legal?.[k])||g.ev.legal[k]>oldG.get(g.driver.id).ev.legal[k])))return 'GUIDA_O_RIPOSI';
 if(guardiaPorto73(after.porto,before.porto)||!rischioPosizionamenti73({groups:after.groups,rischio:after.porto?.rischio},{groups:before.groups,rischio:before.porto?.rischio}))return 'RISCHIO_O_PORTO';
 if(!saldoUguale73(after.righe,before.righe))return 'COMPENSO';
 return null;
}
