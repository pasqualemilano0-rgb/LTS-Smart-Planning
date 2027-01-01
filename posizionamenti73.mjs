/** V7.3 Fase 5. Proposte di scambio di fasce intere e di pari compenso.
 * Solo ranking: nessuna proposta è valida finché il chiamante non usa
 * motore, disponibilità, posizioni, economia e stress effettivi. Le
 * distanze (metri) sono una fonte esplicita, mai dedotte dalle percorrenze. */
import {dayIndex} from './engine.js';
const order=(a,b)=>a.start-b.start||String(a.id).localeCompare(String(b.id));
const own=(o,k)=>Object.hasOwn(o??{},k)?o[k]:undefined;
const get=(o,k)=>o instanceof Map?o.get(k):own(o,k);
export function configuraPosizionamenti73(x){
 if(x==null||x.attivo===false)return null;
 if(x.attivo!==true||x.modalita!=='simulazione'||x.verificato!==true||typeof x.fonte!=='string'||!x.fonte.trim()||typeof x.rilevatoIl!=='string'||!Number.isFinite(Date.parse(x.rilevatoIl))||!x.matriceMetri||typeof x.matriceMetri!=='object'||Array.isArray(x.matriceMetri))throw Error('Distanze esplicite e verificate richieste');
 const m=x.matriceMetri,entries=Object.entries(m);if(!entries.length||entries.some(([a,row])=>!a||!row||Array.isArray(row)||typeof row!=='object'||Object.entries(row).some(([b,v])=>!b||!Number.isSafeInteger(v)||v<0||a===b&&v!==0)))throw Error('Matrice metri non valida');
 return {fonte:x.fonte,rilevatoIl:x.rilevatoIl,matriceMetri:m};
}
export function distanza73(d,a,b){if(typeof a!=='string'||typeof b!=='string'||!a||!b)return null;if(a===b)return 0;const v=own(own(d?.matriceMetri,a),b);return Number.isSafeInteger(v)&&v>=0?v:null;}
export function metriVuoto73(groups,d){let n=0;if(!d)return null;for(const g of groups??[]){if(!g.ev?.ok||!Array.isArray(g.ev.seg))return null;for(const s of g.ev.seg)if(s.k==='guida-vuoto'){const v=distanza73(d,s.a,s.b);if(v==null||!Number.isSafeInteger(n+v))return null;n+=v;}}return n;}
export function minutiRitardo73(groups){return groups.flatMap(g=>g.ev.per.map(p=>[p.id,Math.max(0,p.begin-p.start)]));}
const end=t=>t.tipo==='diretto'?t.riconsegna:t.via?.at(-1)?.sito??t.destinazione;
const range=(t,p,fasce)=>{const d=dayIndex(t.data);if(d==null||!Number.isSafeInteger(p?.begin)||!Number.isSafeInteger(p?.end))return null;const m=d*1440;for(const f of ['M','P'])if(p.begin>=m+fasce[f].da&&p.end<=m+fasce[f].a)return f;return null;};
const boundary=(d,prev,ts,next)=>{const a=distanza73(d,prev,ts[0].ritiro),b=next?distanza73(d,end(ts.at(-1)),next):0;return a==null||b==null?null:a+b;};
/** Both blocks are contiguous, same date/band, same verified cents and
 * same class (port or ordinary). A lock/wrong time/unknown row protects
 * the *entire* block. Whole declared slots and all linked trips are frozen
 * if not entirely covered by that block. No route or appointment changes. */
export function candidatiPosizionamento73({groups,righe,fasce,dist,protetti=new Set(),posizioni=[],massimo=250,check=()=>{}}){
 if(!dist||!fasce?.M||!fasce?.P||!Number.isSafeInteger(massimo)||massimo<1||!groups||!Array.isArray(groups))return [];
 const frozen=new Set(protetti);for(const g of groups)for(const t of g.trips)if(t.porto73?.viaggioSuccessivo){frozen.add(t.id);frozen.add(t.porto73.viaggioSuccessivo);}
 const rows=righe instanceof Map?righe:new Map((righe??[]).map(r=>[r.id,r])),slots=new Map();for(const s of posizioni)for(const id of s.viaggi??[])slots.set(id,s);
 const byKey=new Map();
 for(const g of groups){check();if(!g.ev?.ok)continue;const ts=[...g.trips].sort(order),per=new Map(g.ev.per.map(p=>[p.id,p])),blocks=new Map();
  for(let i=0;i<ts.length;i++){const t=ts[i],f=range(t,per.get(t.id),fasce),key=JSON.stringify([t.data,f]);const block=blocks.get(key)??[];block.push(i);blocks.set(key,block);}
  for(const [key,I]of blocks){check();const [data,f]=JSON.parse(key);if(!f||I.some((v,i)=>v!==I[0]+i))continue;const block=I.map(i=>ts[i]),ids=new Set(block.map(t=>t.id)),pay=block.map(t=>get(rows,t.id));if(block.some(t=>frozen.has(t.id)||t.approvato||t.esec&&!['da_ritirare','pronto','attesa_disp','da_verificare','programmato'].includes(t.esec)||t.porto73?.viaggioSuccessivo||t.dh||t.merged||t.via?.length||((t.recupero||t.tipo==='sgancio')&&!slots.has(t.id)))||pay.some(r=>!r||!Number.isSafeInteger(r.nettoCents)||r.nettoCents<0||r.autista!==g.driver.id||r.completato||r.congelato||r.stato==='da_verificare'))continue;
   if(block.some(t=>slots.has(t.id)&&(slots.get(t.id).autista!==g.driver.id||slots.get(t.id).viaggi.some(id=>!ids.has(id)))))continue;
   const types=new Set(block.map(t=>slots.has(t.id)?'porto':'ordinario'));if(types.size!==1)continue;
   // A service marked LP without a verified position never becomes an
   // ordinary exchange unit.
   if(block.some(t=>(t.porto73||t.mag64?.tipo==='porto'||t.servizio==='Lavorato Porto')&&!slots.has(t.id)))continue;
   const cents=pay.reduce((n,r)=>n+r.nettoCents,0),prev=I[0]>0?end(ts[I[0]-1]):g.driver.base,next=ts[I.at(-1)+1]?.ritiro,k=JSON.stringify([data,f,cents,[...types][0]]),v=boundary(dist,prev,block,next);if(v==null)continue;const a=byKey.get(k)??[];a.push({owner:g.driver.id,ts:block,ids:[...ids],prev,next,cost:v,data,fascia:f,cents});byKey.set(k,a);
  }
 }
 const candidates=[];for(const A of byKey.values())for(let i=0;i<A.length;i++){check();for(let j=i+1;j<A.length;j++){const a=A[i],b=A[j];if(a.owner===b.owner)continue;const x=boundary(dist,a.prev,b.ts,a.next),y=boundary(dist,b.prev,a.ts,b.next);if(x==null||y==null)continue;const gain=a.cost+b.cost-x-y;if(gain>0)candidates.push({a:a.owner,b:b.owner,u:a.ids,v:b.ids,metriStimati:gain,data:a.data,fascia:a.fascia,cents:a.cents});}}
 return candidates.sort((a,b)=>b.metriStimati-a.metriStimati||a.data.localeCompare(b.data)||a.fascia.localeCompare(b.fascia)||a.u[0].localeCompare(b.u[0])||a.v[0].localeCompare(b.v[0])).slice(0,massimo);
}
/** Strict incremental guard: no new individual nominal delay, and no
 * degradation in any of the explicit stress scenarios. */
export function rischioPosizionamenti73(after,before){
 const old=new Map(minutiRitardo73(before.groups)),n=new Map(minutiRitardo73(after.groups));if(n.size!==after.groups.reduce((s,g)=>s+g.ev.per.length,0)||old.size!==before.groups.reduce((s,g)=>s+g.ev.per.length,0)||n.size!==old.size||[...old].some(([id,v])=>!n.has(id)||n.get(id)>v))return false;
 const A=after.rischio,B=before.rischio;if(!Array.isArray(A)||!Array.isArray(B)||A.length!==B.length)return false;
 return B.every((s,i)=>{const a=A[i];if(a?.id!==s.id||a.righe.length!==s.righe.length)return false;const rows=new Map(s.righe.map(r=>[r.id,r]));return rows.size===s.righe.length&&new Set(a.righe.map(r=>r.id)).size===a.righe.length&&a.righe.every(r=>rows.has(r.id)&&['ritiro','cutoff','fascia','terminal','passaggio'].every(k=>(r[k]??0)<=(rows.get(r.id)[k]??0)));});
}
export function saldoUguale73(after,before){
 const saldo=rows=>{const sums=new Map(),unknown=[];for(const r of rows){if(r.completato)continue;const k=JSON.stringify([r.autista,r.data]);if(!Number.isSafeInteger(r.nettoCents)){unknown.push([r.id,r.autista,r.data,JSON.stringify(r)]);continue;}sums.set(k,(sums.get(k)??0)+r.nettoCents);}return JSON.stringify([[...sums].sort((a,b)=>a[0].localeCompare(b[0])),unknown.sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);};return saldo(after)===saldo(before);
}
