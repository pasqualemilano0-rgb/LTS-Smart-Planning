/** F13.2 — planning board in shadow mode; no real bookings or allocations.
 * The De Matteis pattern is indicative, never availability. Each slot needs
 * a date/site-specific declaration including existing reservations. **/
import {verificaRiposiIntermedi73} from './conformitaLavoro73.mjs';
import {opzioniFlotta73} from './alternativeOperative73.mjs';
export const DE_MATTEIS_TIPICO73=Object.freeze([480,600,720,960].map(ora=>Object.freeze({ora,container:2,confermato:false})));
const textId=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$/.test(s);
const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
const proof=p=>p?.fonte==='fixture sintetica'&&p.verificato===true&&p.confermato===true&&textId(p.riferimento);
const flags={assegna:false,includeNelPiano:false,aggiornaMotore:false,misurato:false};
const key=(data,sede,ora)=>JSON.stringify([data,sede,ora]);
export function pianificaFlotta73({data,candidati,slot}={}){
 const fail=motivo=>({...flags,motivo,proposte:[],esclusi:[],slot:[]});
 if(typeof data!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(data)||!Array.isArray(candidati)||!Array.isArray(slot))return fail('DATI_DA_VERIFICARE');
 const ledger=new Map(),claimedRefs=new Set();
 for(const s of slot){
  if(!proof(s)||s.data!==data||s.cliente!=='De Matteis'||!textId(s.sede)||!int(s.ora,0,1439)||!int(s.capienza,0,100)||!int(s.occupati,0,s.capienza)||claimedRefs.has(s.riferimento))return fail('SLOT_DA_VERIFICARE');
  const k=key(data,s.sede,s.ora);if(ledger.has(k))return fail('DUPLICATO_SLOT');
  claimedRefs.add(s.riferimento);ledger.set(k,{...s,proposti:0});
 }
 const ids=new Set(),esclusi=[],pool=[];
 for(const p of candidati){
  const x=p?.x;
  if(x?.data!==data||!textId(x?.id)||!textId(x?.driver?.id)||ids.has(x.id))return fail('CANDIDATO_DUPLICATO_O_AMBITO');
  ids.add(x.id);
  const opts=opzioniFlotta73(x,p.offerte);
  if(!opts.length){esclusi.push({id:x.id,autista:x.driver.id,motivo:'NON_ROBUSTO_O_ASSENTE'});continue;}
  let slotMissing=false,legalBlocked=false;
  const options=[];
  for(const opt of opts){
   if(!verificaRiposiIntermedi73(opt.z.corretto.timeline).ok||!verificaRiposiIntermedi73(opt.z.stress.timeline).ok){legalBlocked=true;continue;}
   const y=opt.x,c=y.cliente,resources=[y.mezzo.risorsa,...y.porto.flatMap(t=>t.risorse.map(r=>r.risorsa)),...(c?.risorse??[]).map(r=>r.risorsa)];
   // Entire candidate-day exclusion for shared assets: no unverified handoff.
   const refs=y.porto.flatMap(t=>t.movimenti.map(e=>e.prova.riferimento)).concat(c?.movimenti?.map(e=>e.prova.riferimento)??[],c?.eventi?.map(e=>e.prova.riferimento)??[]);
   let k=null,position=null;
   if(c?.nome==='De Matteis'){
    // The slot refers to the incoming delivery/position only. The existing
    // evaluator independently requires a confirmed pickup appointment.
    const sg=c.eventi?.find(e=>e.operazione==='sgancio');
    if(!sg){slotMissing=true;continue;}
    k=key(data,sg.sede,sg.ora);const s=ledger.get(k);
    const claims=Array.isArray(p.posizioni)?p.posizioni.filter(q=>proof(q)&&q.data===data&&q.candidato===x.id&&q.autista===x.driver.id&&q.cliente===c.nome&&q.sede===sg.sede&&q.ora===sg.ora&&q.evento===sg.id&&q.container===sg.risorsa&&q.operazione==='sgancio'&&q.offerta===opt.offerta):[];
    if(!s||claims.length!==1){slotMissing=true;continue;}position=claims[0].riferimento;
   }
   options.push({...opt,resources,refs,k,position,deadline:c?.appuntamento?.ora??1440});
  }
  if(!options.length){esclusi.push({id:x.id,autista:x.driver.id,motivo:slotMissing?'SLOT_NON_CONFERMATO':legalBlocked?'RIPOSI_INTERMEDI_NON_COMPATIBILI':'NESSUNA_OPZIONE'});continue;}
  // Keep the original confirmation ahead of any moved appointment if viable.
  options.sort((a,b)=>Number(!!a.offerta)-Number(!!b.offerta)||a.deadline-b.deadline||a.z.stress.vuotoMin-b.z.stress.vuotoMin||String(a.offerta).localeCompare(String(b.offerta)));
  const h=p.storico;const saldo=proof(h)&&h.candidato===x.id&&h.data===data&&h.autista===x.driver.id&&h.completo===true&&typeof h.finoAl==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(h.finoAl)&&h.finoAl<data&&int(h.cents,0,100000000)?h.cents:null;
  pool.push({x,options,priorita:Math.min(...options.map(o=>o.deadline)),saldo});
 }
 const equita=pool.length>0&&pool.every(p=>p.saldo!==null);
 function select(useEquity){
  const proposals=[],excluded=esclusi.slice(),slots=new Map([...ledger].map(([k,s])=>[k,{...s}]));
  const seenDrivers=new Set(),seenResources=new Set(),seenRefs=new Set();
  const ordered=pool.slice().sort((a,b)=>a.priorita-b.priorita||(useEquity?a.saldo-b.saldo:0)||a.x.id.localeCompare(b.x.id));
  for(const {x,options} of ordered){
   let reason='NESSUNA_OPZIONE_LIBERA',chosen=null;
   for(const o of options){
    if(seenDrivers.has(x.driver.id)){reason='AUTISTA_GIA_IMPEGNATO';break;}
    if(o.resources.some(k=>seenResources.has(k))){reason='RISORSA_GIA_IMPEGNATA';continue;}
    if(o.refs.some(k=>seenRefs.has(k))||o.position&&seenRefs.has(o.position)){reason='PRENOTAZIONE_GIA_IMPEGNATA';continue;}
    if(o.k){const s=slots.get(o.k);if(s.occupati+s.proposti>=s.capienza){reason='SLOT_SATURO';continue;}}
    chosen=o;break;
   }
   if(!chosen){excluded.push({id:x.id,autista:x.driver.id,motivo:reason});continue;}
   seenDrivers.add(x.driver.id);chosen.resources.forEach(r=>seenResources.add(r));chosen.refs.forEach(r=>seenRefs.add(r));if(chosen.position)seenRefs.add(chosen.position);
   if(chosen.k)slots.get(chosen.k).proposti++;
   const z=chosen.z.corretto;
   proposals.push({id:x.id,autista:x.driver.id,cliente:chosen.x.cliente?.nome??'Solo porto',offerta:chosen.offerta,slot:chosen.k?{sede:slots.get(chosen.k).sede,ora:slots.get(chosen.k).ora,container:1}:null,
    risorse:chosen.resources,compensoCents:z.compensoCents,notiCents:z.componentiNotiCents,extraSabatoDaVerificare:z.extraSabatoDaVerificare,inizio:z.inizio,fine:z.fine,vuotoMin:z.vuotoMin,stressVuotoMin:chosen.z.stress.vuotoMin,orePregresseDaVerificare:true,assegna:false});
  }
  return {proposte:proposals,esclusi:excluded,slot:[...slots.values()].sort((a,b)=>a.ora-b.ora)};
 }
 const base=select(false),fair=equita?select(true):base;
 const known=r=>r.proposte.reduce((a,p)=>a+p.notiCents,0),unknown=r=>r.proposte.filter(p=>p.compensoCents===null).length;
 // Better coverage first; never trade away known compensation or increase
 // unknown quotes for a tie-break based on synthetic cumulative earnings.
 const useEquity=equita&&fair.proposte.length>=base.proposte.length&&known(fair)>=known(base)&&unknown(fair)<=unknown(base);
 return {...flags,motivo:null,equitaDisponibile:equita,equitaUsata:useEquity,baselineProposte:base.proposte.length,...(useEquity?fair:base)};
}
