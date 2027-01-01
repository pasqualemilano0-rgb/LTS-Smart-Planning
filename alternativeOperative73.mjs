/** F13.1 — compare ONLY offered, separately attested synthetic alternatives.
 * No fleet assignment, no runtime integration, no inference of availability. */
import {confrontaOperativo73} from './operativo73.mjs';
const ok=z=>z.stato==='compatibile_stima';
const rank=z=>z.robusta?2:ok(z.corretto)?1:0;
const scope=(p,x)=>p?.fonte==='fixture sintetica'&&p.verificato===true&&typeof p.riferimento==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$/.test(p.riferimento)&&p.candidato===x.id&&p.data===x.data&&p.autista===x.driver.id;
const validTime=n=>Number.isSafeInteger(n)&&n>=0&&n<=1440;
const consent=(o,x,kind)=>scope(o,x)&&o.tipo===kind&&o.confermato===true&&o.riferimento!==x.liberta?.riferimento;
function variant(x,o){
 const y=structuredClone(x);
 if(consent(o,x,'partenza_porto')){
  const p=y.porto.find(p=>p.id===o.task);
  if(!p||o.fascia!==p.fascia||o.terminale!==p.terminal||!validTime(o.partenza)||o.partenza===p.partenza||!scope(p.incargo,x)||p.incargo.lavoratoPorto!==true||p.incargo.disponibilitaOperativaPiazzale!==true||o.fineImpegno!==p.incargo.fineImpegno)return null;
  p.partenza=o.partenza;p.incargo={...p.incargo,partenza:o.partenza,riferimento:o.riferimento};
 }else if(consent(o,x,'pausa')){
  if(!validTime(o.da)||!validTime(o.a)||o.a-o.da<45||!['soloGapPiazzale','liberoDaCompiti','noGuida','noAttesaServizio','noObblighi'].every(k=>o[k]===true))return null;
  y.liberta={...o};
 }else if(consent(o,x,'appuntamento')){
  const c=y.cliente;if(!c||!scope(c.appuntamento,x)||c.appuntamento.fisso!==true||o.task!==c.id||o.sede!==c.sede||o.cliente!==c.nome||o.servizio!==c.servizio||!validTime(o.ora)||o.ora===c.appuntamento.ora)return null;
  if(c.servizio==='sgancio_aggancio'){
   if(!Array.isArray(o.eventi)||o.eventi.length!==2||o.eventi[0].ora!==o.ora||o.idCoppia!==c.idCoppia||!c.eventi.every((e,i)=>scope(e.prova,x)&&scope(o.eventi[i],x)&&o.eventi[i].confermato===true&&o.eventi[i].fisso===true&&o.eventi[i].evento===e.id&&o.eventi[i].sede===e.sede&&o.eventi[i].operazione===e.operazione&&o.eventi[i].risorsa===e.risorsa&&validTime(o.eventi[i].ora)))return null;
   c.eventi=c.eventi.map((e,i)=>({...e,ora:o.eventi[i].ora,prova:{...e.prova,ora:o.eventi[i].ora,riferimento:o.eventi[i].riferimento}}));
  }else if(o.eventi!==undefined)return null;
  c.appuntamento={...c.appuntamento,ora:o.ora,riferimento:o.riferimento};
 }else return null;
 return y;
}
const economics=(a,b)=>!ok(a)||(ok(b)&&(
 (a.portoCents===null||a.portoCents===b.portoCents)&&
 (a.trasfertaCents===null||a.trasfertaCents===b.trasfertaCents)&&
 b.componentiNotiCents>=a.componentiNotiCents&&b.componentiIgnote<=a.componentiIgnote&&a.extraSabatoDaVerificare===b.extraSabatoDaVerificare));
export function riesaminaAlternative73(x,offerte=[]){
 const prima=confrontaOperativo73(x),tentativi=[];let dopo=prima,scelta=null;
 if(prima.robusta||prima.corretto.motivo==='ASSENZA')return {prima,dopo,scelta,tentativi,assegna:false,misurato:false};
 const ids=new Set();
 for(const o of Array.isArray(offerte)?offerte:[]){
  if(!scope(o,x)||ids.has(o.riferimento)){tentativi.push({id:o?.riferimento??null,motivo:'OFFERTA_NON_VALIDA'});continue;}
  ids.add(o.riferimento);
  const y=variant(x,o);if(!y){tentativi.push({id:o.riferimento,motivo:'OFFERTA_NON_VALIDA'});continue;}
  const z=confrontaOperativo73(y),economica=economics(prima.corretto,z.corretto)&&economics(prima.stress,z.stress);
  tentativi.push({id:o.riferimento,tipo:o.tipo,nominale:z.corretto.motivo,stress:z.stress.motivo,rango:rank(z),economica});
  if(economica&&rank(z)>rank(dopo)){dopo=z;scelta=o.riferimento;}
 }
 return {prima,dopo,scelta,tentativi,assegna:false,misurato:false};
}

/** F13.2: include equal-rank robust alternatives for shared capacity.
 * Never combine alternatives, or move an appointment without explicit evidence. */
export function opzioniFlotta73(x,offerte=[]){
 const prima=confrontaOperativo73(x),options=[];
 if(prima.corretto.motivo==='ASSENZA')return options;
 if(prima.robusta)options.push({x,z:prima,offerta:null});
 const ids=new Set();
 for(const o of Array.isArray(offerte)?offerte:[]){
  if(!scope(o,x)||ids.has(o.riferimento))continue;
  ids.add(o.riferimento);
  const y=variant(x,o);if(!y)continue;
  const z=confrontaOperativo73(y);
  if(z.robusta&&economics(prima.corretto,z.corretto)&&economics(prima.stress,z.stress))options.push({x:y,z,offerta:o.riferimento});
 }
 return options;
}
