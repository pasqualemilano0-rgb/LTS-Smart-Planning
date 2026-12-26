/** Entry point sperimentale, mai scrittura. Ripropone solamente alternative
 * esplicite; ricalcolo completo piano72 per ogni prova e finale. */
import {piano72} from './piano72.mjs';
import {configuraPosizionamenti73} from './posizionamenti73.mjs';
import {configuraAttese73,alternativeAttese73,guardiaAttese73} from './attese73.mjs';
import {normalizeTrip} from './engine.js';
const shape=r=>({groups:r.piano.byDriver,porto:r.porto73,righe:r.economia.righe});
const partners=r=>new Set(r.rotazioni.flatMap(p=>[p.sgancio,p.aggancio]));
const equalPartition=(a,b)=>JSON.stringify(a.assegnazioni)===JSON.stringify(b.assegnazioni)&&JSON.stringify(a.piano.unassigned.map(u=>u.id).sort())===JSON.stringify(b.piano.unassigned.map(u=>u.id).sort());
const sum=(r,k)=>r.piano.byDriver.reduce((s,g)=>s+g.ev[k],0);
export function propostaAttese73(input){
 const c=configuraAttese73(input.attese73,configuraPosizionamenti73(input.posizionamenti73)),base=piano72(input);
 if(!c||!base.ok)return base;
 if(!base.porto73?.navettaInclusaFascia)return {...base,attese73:{stato:'regime_da_verificare',mosse:[],tentativi:0}};
 const ms=input.attese73.tempoMs??5000,max=input.attese73.maxTentativi??20;
 if(!Number.isFinite(ms)||ms<0||!Number.isSafeInteger(max)||max<0||max>50)throw Error('Budget attese non valido');
 const start=performance.now(),initial=base;let best=base,all=input.trips.map(normalizeTrip),tentativi=0;
 const mosse=[],scarti={},provati=new Set(),diag=()=>({stato:mosse.length?'proposta':'invariato',tentativi,mosse:[...mosse],scarti:{...scarti},attesaPrimaMin:sum(initial,'wait'),attesaDopoMin:sum(best,'wait'),impegnoPrimaMin:sum(initial,'engaged'),impegnoDopoMin:sum(best,'engaged'),limite:performance.now()-start>=ms||tentativi>=max});
 const within=()=>performance.now()-start<ms&&tentativi<max;
 const expire=Symbol('budget');
 try{
  while(within()){
   const options=alternativeAttese73({...shape(best),config:c,locks:input.confermati,legati:partners(best),check:()=>{if(!within())throw expire;}});let moved=false;
   for(const q of options){
    if(!within())break;const sig=JSON.stringify([q.id,q.a,best.piano.byDriver.find(g=>g.driver.id===q.autista)?.trips.map(t=>[t.id,t.ora])]);if(provati.has(sig))continue;provati.add(sig);
    const trials=all.map(t=>t.id===q.id?normalizeTrip({...t,ora:q.a}):t);
    // Keep ownership and appointment protection: no repair of an invalid
    // candidate. Exact planner verifies every sequence and dependency.
    const trial=piano72({...input,trips:trials,pianoBase:best.piano,tempoMs:0,maxTentativi:0,maxTempoRiparazioneMs:0,capacita73:null,posizionamenti73:null,attese73:null});
    tentativi++;
    const why=!trial.ok||trial.baseRiparata||!equalPartition(trial,best)?'SEQUENZA_O_PARTIZIONE':JSON.stringify(trial.rotazioni)!==JSON.stringify(best.rotazioni)?'ROTAZIONI_PROTETTE':guardiaAttese73(shape(trial),shape(best),c,q);
    if(why){scarti[why]=(scarti[why]??0)+1;continue;}
    const v=sum(best,'wait')-sum(trial,'wait');all=trials;best=trial;mosse.push({...q,risparmioMin:v});moved=true;break;
   }
   if(!moved)break;
  }
 }catch(e){if(e!==expire)return {...base,attese73:{stato:'fallback',motivo:String(e.message),tentativi,mosse:[]}};}
 // Last validation is independent; no proposal from a partially checked state.
 if(mosse.length){
  const final=piano72({...input,trips:all,pianoBase:best.piano,tempoMs:0,maxTentativi:0,maxTempoRiparazioneMs:0,capacita73:null,posizionamenti73:null,attese73:null});
  if(!final.ok||final.baseRiparata||!equalPartition(final,best)||JSON.stringify(final.rotazioni)!==JSON.stringify(best.rotazioni)||JSON.stringify(final.piano.byDriver.map(g=>g.trips.map(t=>[t.id,t.ora])))!==JSON.stringify(best.piano.byDriver.map(g=>g.trips.map(t=>[t.id,t.ora])))||JSON.stringify(final.metriche)!==JSON.stringify(best.metriche)||JSON.stringify(final.economia)!==JSON.stringify(best.economia)||JSON.stringify(final.porto73)!==JSON.stringify(best.porto73))return {...base,attese73:{stato:'fallback',motivo:'RICONVALIDA_FALLITA',tentativi,mosse:[]}};
  best=final;
 }
 return {...best,...(mosse.length?{stato:'proposta',motivo:'ATTESA_RIDOTTA_CONVALIDATA73'}:{}),baseAttese73:initial,attese73:diag(),bozza:true,daVerificare:true};
}
