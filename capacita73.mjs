/** Fase 6: recupero conservativo di richieste esistenti. Solo ranking;
 * accettazione: ricalcolo completo, stessa partizione e compensi protetti. */
import {distanza73,metriVuoto73} from './posizionamenti73.mjs';
import {dayIndex} from './engine.js';
export function configuraCapacita73(x,dist,porto){
 if(x==null||x.attivo===false)return null;
 if(x.attivo!==true||x.modalita!=='simulazione'||!dist||porto?.navettaInclusaFascia!==true||!Number.isSafeInteger(x.maxMetriAggiuntivi)||x.maxMetriAggiuntivi<0||!Number.isSafeInteger(x.maxMinutiAggiuntivi)||x.maxMinutiAggiuntivi<0)throw Error('Capacità residua: servono regola navetta e limiti espliciti');
 return {dist,maxMetriAggiuntivi:x.maxMetriAggiuntivi,maxMinutiAggiuntivi:x.maxMinutiAggiuntivi};
}
const order=(a,b)=>a.start-b.start||a.id.localeCompare(b.id);
const fine=t=>t.tipo==='diretto'?t.riconsegna:t.via?.at(-1)?.sito??t.destinazione;
const known=r=>Number.isSafeInteger(r?.nettoCents)&&r.nettoCents>=0&&!r.completato&&!r.congelato&&r.stato!=='da_verificare';
/** Never change the supplied appointment; distances are only a rank. */
export function candidatiCapacita73({trip,groups,righe,config,ammesso=()=>true}){
 if(!config||!Number.isSafeInteger(trip?.start)||dayIndex(trip.data)==null)return [];
 const saldo=new Map();for(const r of righe){if(r.data!==trip.data)continue;const a=saldo.get(r.autista)??0;saldo.set(r.autista,a==null||!known(r)?null:a+r.nettoCents);}
 const out=[];
 for(const g of groups){
  if(!g.ev?.ok||!ammesso(g.driver,trip))continue;
  const ts=[...g.trips].sort(order),i=ts.findIndex(t=>order(trip,t)<0),at=i<0?ts.length:i,prev=at?ts[at-1]:null,next=ts[at]??null;
  if(ts.some(t=>t.id===trip.id)||prev&&g.ev.per.find(p=>p.id===prev.id)?.end>trip.start||next&&next.start===trip.start)continue;
  const p=prev?fine(prev):g.driver.base,a=distanza73(config.dist,p,trip.ritiro),b=next?distanza73(config.dist,fine(trip),next.ritiro):0,c=next?distanza73(config.dist,p,next.ritiro):0;
  if(a==null||b==null||c==null)continue;
  const pay=saldo.has(g.driver.id)?saldo.get(g.driver.id):0;if(pay==null)continue;
  out.push({autista:g.driver.id,metriStimati:a+b-c,saldoCents:pay});
 }
 return out.sort((a,b)=>a.metriStimati-b.metriStimati||a.saldoCents-b.saldoCents||a.autista.localeCompare(b.autista));
}
/** Global residual ranking; only a preliminary ordering, never a feasibility claim. */
export function ordinaCapacita73({trips,groups,righe,config,ammesso=()=>true,priorita=()=>1,check=()=>{}}){
 return trips.flatMap(t=>{check();const rank=candidatiCapacita73({trip:t,groups,righe,config,ammesso})[0];return rank?[{t,rank}]:[];})
 .sort((a,b)=>priorita(a.t)-priorita(b.t)||a.rank.metriStimati-b.rank.metriStimati||a.rank.saldoCents-b.rank.saldoCents||Number(!!a.t.porto73||a.t.mag64?.tipo==='porto')-Number(!!b.t.porto73||b.t.mag64?.tipo==='porto')||a.t.id.localeCompare(b.t.id));
}
const stressKeys=['ritiro','cutoff','fascia','terminal','passaggio'];
export function guardiaCapacita73(after,before,config){
 const map=gs=>new Map(gs.flatMap(g=>g.ev.per.map(p=>[p.id,{owner:g.driver.id,p}]))),A=map(after.groups),B=map(before.groups);
 if(A.size!==B.size+1||[...B].some(([id,{owner,p}])=>!A.has(id)||A.get(id).owner!==owner||A.get(id).p.begin!==p.begin||A.get(id).p.end!==p.end))return 'ORARI_O_ASSEGNAZIONI';
 const id=[...A.keys()].find(id=>!B.has(id));if(!id||A.get(id).p.begin!==A.get(id).p.start)return 'RITARDO_NUOVO';
 const m0=metriVuoto73(before.groups,config.dist),m1=metriVuoto73(after.groups,config.dist),v0=before.groups.reduce((n,g)=>n+g.ev.empty,0),v1=after.groups.reduce((n,g)=>n+g.ev.empty,0);
 if(m0==null||m1==null||m1-m0>config.maxMetriAggiuntivi||v1-v0>config.maxMinutiAggiuntivi||B.size&&m1/A.size>m0/B.size+1e-8||B.size&&v1/A.size>v0/B.size+1e-8)return 'VUOTO_INCREMENTALE';
 if(!Array.isArray(after.rischio)||!Array.isArray(before.rischio)||after.rischio.length!==before.rischio.length)return 'STRESS_NON_VERIFICATO';
 for(let i=0;i<before.rischio.length;i++){
  const a=after.rischio[i],b=before.rischio[i],prev=new Map(b.righe.map(r=>[r.id,r]));
  if(a.id!==b.id||prev.size!==B.size||a.righe.length!==A.size||new Set(a.righe.map(r=>r.id)).size!==A.size||a.righe.some(r=>!A.has(r.id)||stressKeys.some(k=>(r[k]??0)>(prev.get(r.id)?.[k]??0))))return 'STRESS_PEGGIORATO';
 }
 const rows=new Map(after.righe.map(r=>[r.id,r])),newRow=rows.get(id);
 if(!known(newRow)||newRow.autista!==A.get(id).owner)return 'COMPENSO_NUOVO_IGNOTO';
 // Existing known rows can move a €15 credit between movements of one
 // band, but never lower a driver's known daily balance. Unknown/frozen
 // rows are byte-for-byte unchanged. No new unknown row.
 const tot=(rs)=>{const s=new Map();for(const r of rs)if(known(r)){const k=JSON.stringify([r.autista,r.data]);s.set(k,(s.get(k)??0)+r.nettoCents);}return s;};
 if(after.righe.length!==before.righe.length+1||rows.size!==after.righe.length||before.righe.some(r=>!rows.has(r.id)||rows.get(r.id).autista!==r.autista||rows.get(r.id).data!==r.data||(!known(r)?JSON.stringify(rows.get(r.id))!==JSON.stringify(r):!known(rows.get(r.id)))))return 'COMPENSI_PROTETTI';
 const x=tot(after.righe),y=tot(before.righe);
 if([...y].some(([k,c])=>(x.get(k)??0)<c))return 'COMPENSO_RIDOTTO';
 return null;
}
