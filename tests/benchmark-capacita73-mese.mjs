/** Fase 6: 400 mesi nuovi, confronto appaiato. Riutilizza il generatore
 * F5 e l'ottimizzazione F5 con la nuova contabilità (zero extra automatico
 * di riposizionamento, quote LP €15/fascia). Il recupero usa gli stessi
 * ranking/guard del pianificatore, replay mese intero di ogni autista.
 * Non è una misura dei tempi del piano72 completo né un replay reale. */
import fs from 'node:fs';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
import {DEFAULTS,makeEnv,evaluate,normalizeTrip,validateTrip,rng,dayIndex} from '../engine.js';
import {conCalendarioTerminal73} from '../calendarioTerminal73.mjs';
import {configuraPorto73,guardiaPorto73} from '../porto73.mjs';
import {configuraCapacita73,candidatiCapacita73,ordinaCapacita73,guardiaCapacita73} from '../capacita73.mjs';
import {M,meta,map,L,ids,km,week,sats,dow,bands,order,job,bandFault,pickDay,replayMonth,dist,rowsEconomia,dia,optimFleet,riepilogo} from './benchmark-posizionamenti73-mese.mjs';

export function recupera(base,lookup,env,cfg,config){
 const cap=configuraCapacita73({attivo:true,modalita:'simulazione',maxMetriAggiuntivi:10000,maxMinutiAggiuntivi:20},dist,config),groups=base.slice(),ix=new Map(groups.map((g,i)=>[g.driver.id,i]));
 const seen=new Set(groups.flatMap(g=>g.trips.map(t=>t.id))),initial=dia(groups,cfg,config,lookup);assert.ok(initial);
 const di={tentati:0,recuperati:0,scarti:{},example:null},reject=k=>di.scarti[k]=(di.scarti[k]??0)+1;
 const local=new Map(groups.map(g=>{const p=dia([g],cfg,config,lookup);assert.ok(p);return [g.driver.id,{p,righe:rowsEconomia([g],p,0)}];}));
 const pending=ordinaCapacita73({trips:[...lookup.values()].filter(j=>!seen.has(j.id)&&dow(j.t.data)!==6).map(j=>normalizeTrip(j.t)).filter(t=>!validateTrip(t,env).length),groups,righe:[...local.values()].flatMap(x=>x.righe),config:cap,ammesso:(d,t)=>!d.indisponibile?.includes(t.data)});
 for(const {t:request} of pending){const j=lookup.get(request.id);
  if(di.tentati>=100||di.recuperati>=40)break;
  // Saturday treatment LP is still unconfirmed, preserve all Saturday
  // incumbent pay and avoid new ambiguous extra, just like F5.
  if(dow(j.t.data)===6){reject('sabato_protetto');continue;}
  const t=normalizeTrip(j.t);if(validateTrip(t,env).length){reject('richiesta_non_compatibile');continue;}
  const candidates=candidatiCapacita73({trip:t,groups,righe:[...local.values()].flatMap(x=>x.righe),config:cap,ammesso:d=>!d.indisponibile?.includes(t.data)});
  for(const q of candidates.slice(0,3)){
   if(di.tentati>=100)break;di.tentati++;const g=groups[ix.get(q.autista)],ts=[...g.trips,t].sort(order),v=evaluate(g.driver,ts,env,cfg);
   if(!v.ok||bandFault(ts,v,lookup)){reject('sequenza_o_fascia');continue;}
   const next={...g,trips:ts,ev:v},before=local.get(g.driver.id),a=dia([next],cfg,config,lookup);
   if(!a||guardiaPorto73(a,before.p)){reject('porto_o_stress');continue;}
   const pay=rowsEconomia([next],a,0),e=guardiaCapacita73({groups:[next],righe:pay,rischio:a.rischio},{groups:[g],righe:before.righe,rischio:before.p.rischio},cap);
   if(e){reject(e);continue;}
   groups[ix.get(q.autista)]=next;local.set(q.autista,{p:a,righe:pay});seen.add(t.id);di.recuperati++;
   if(!di.example&&j.ordinary){const daily=rs=>rs.filter(x=>x.data===t.data).reduce((s,x)=>s+x.baseNotoCents,0);di.example={data:t.data,driver:q.autista,id:t.id,cliente:t.cliente,ora:t.ora,beforeCents:daily(before.righe),afterCents:daily(pay),beforeTrips:g.trips.filter(x=>x.data===t.data).length,afterTrips:next.trips.filter(x=>x.data===t.data).length};}
   break;
  }
 }
 const final=dia(groups,cfg,config,lookup);assert.ok(final);assert.equal(guardiaPorto73(final,initial),null);
 assert.equal(seen.size,base.reduce((s,g)=>s+g.trips.length,0)+di.recuperati);
 return {groups,di};
}
export function generaMese73(i,seedBase=84000){
 const seed=seedBase+i,rnd=rng(seed),tip=i%4,days=[...week,sats[i%2],sats[2+i%2]].sort(),drivers=Array.from({length:25},(_,j)=>({id:'D'+(j+1),nome:'Sintetico',base:M,formati:['40'],compagnie:['MSC'],indisponibile:tip>=2&&j%7===0?[days[(j*3+i)%days.length]]:[]}));
 const stress=tip===3?1.15:1,tt=Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,a===b?0:Math.ceil((8+km[a][b]*1.15)*stress)]))])),cfg={...DEFAULTS,portService:tip===3?20:15,portHours:{NA:null,SA:null},navettaValue:0};
 const env=conCalendarioTerminal73({...makeEnv(L,tt,{dwell:t=>({min:t.mag64?.tipo==='porto'?5:t.cliente==='C3'?240:tip===3?55:40})}),porto73Attivo:true},{associazioni:Object.entries(map).map(([id,calendario])=>({id,calendario})),magazzini:[M]});
 const lookup=new Map(),bundles=new Map();
 for(const d of days){const b=drivers.map((dr,j)=>{const a=[];for(const band of ['M','P']){const prob=[.70,.81,.9,.81][tip];if(rnd()>prob)continue;const kinds=['export','import','drop','pieno','vuoto'],kind=kinds[Math.floor(rnd()*kinds.length)],nom=(band==='M'?480:780)+Math.floor(rnd()*5)*30,id=d+'-'+j+'-'+band,rate=[20,25,30,35][Math.floor(rnd()*4)],job0=job(id,d,band,rnd,kind,nom,rate,rnd()<.7,tip>=2&&rnd()<.35);a.push(job0);lookup.set(id,job0);}return a;});bundles.set(d,b);}
 const base=drivers.map((d,i)=>replayMonth(d,days.flatMap(day=>pickDay(bundles.get(day)[i],d,env,cfg,lookup,true)),env,cfg,lookup));
 const config=configuraPorto73({attivo:true,modalita:'simulazione',regimeCompleto:true,navettaInclusaFascia:true,importoFasciaCents:1500,fasce:bands,attestazioni:[...lookup.values()].filter(j=>j.e).map(j=>({...j.e,terminalLoc:env.loc[j.e.terminal]})),scenariRischio:[{id:'synthetic',fonte:'ipotesi',guidaPct:15,servizioPct:20}],...meta});
 return {seed,tip,days,drivers,lookup,bundles,base,env,cfg,config};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
const N=Number(process.argv[2]??400),out=process.argv[3]??'/tmp/capacita73.json',offset=Number(process.argv[4]??0);assert.ok(Number.isInteger(N)&&N>0&&offset>=0&&N+offset<=400);
const results=[];
for(let i=offset;i<offset+N;i++){
 const {seed,tip,days,drivers,lookup,base,env,cfg,config}=generaMese73(i);
 const f5=optimFleet(base,env,cfg,config,lookup,0),f6=recupera(f5.groups,lookup,env,cfg,config),prima=riepilogo(f5.groups,drivers,lookup,env,cfg,config,0),dopo=riepilogo(f6.groups,drivers,lookup,env,cfg,config,0);
 assert.equal(dopo.assigned-prima.assigned,f6.di.recuperati);assert.ok(dopo.totalCents>=prima.totalCents&&dopo.minCents>=prima.minCents);assert.equal(dopo.unknownSaturdayPortDays,prima.unknownSaturdayPortDays);assert.ok(dopo.emptyKm/dopo.assigned<=prima.emptyKm/prima.assigned+1e-8);
 results.push({seed,tip,days:days.length,demand:lookup.size,base:prima,optimized:dopo,diag:f6.di,swaps:f5.diag.moves});if((i-offset+1)%5===0||i-offset+1===N){fs.writeFileSync(out,JSON.stringify(results));console.log('completed',i-offset+1,'/',N);}
}

}
