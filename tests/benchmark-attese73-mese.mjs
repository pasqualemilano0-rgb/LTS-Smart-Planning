/** Fase 7: 400 mesi nuovi appaiati. Base F6 (stessa contabilita e recupero),
 * F7 opzioni alternative esplicite a giorno/fascia invariati, no booking,
 * no confermati. Replay intero di ciascun mese, stessi ranking e guard
 * del modulo di proposta, non piano72 end-to-end su tutti i mesi. */
import fs from 'node:fs';import assert from 'node:assert/strict';
import {normalizeTrip,evaluate} from '../engine.js';
import {configuraAttese73,alternativeAttese73,guardiaAttese73} from '../attese73.mjs';
import {guardiaPorto73} from '../porto73.mjs';
import {saldoUguale73,rischioPosizionamenti73} from '../posizionamenti73.mjs';
import {generaMese73,recupera} from './benchmark-capacita73-mese.mjs';
import {meta,dow,hour,order,bandFault,dist,dia,rowsEconomia,optimFleet,riepilogo} from './benchmark-posizionamenti73-mese.mjs';
const N=Number(process.argv[2]??400),out=process.argv[3]??'/tmp/attese73.json',offset=Number(process.argv[4]??0);assert.ok(Number.isInteger(N)&&N>0&&offset>=0&&N+offset<=400);
function ottimizzaAttese(base,lookup,env,cfg,porto){
 const config=configuraAttese73({attivo:true,modalita:'simulazione',maxSpostamentoMin:120,alternative:base.flatMap(g=>g.trips.flatMap(t=>{const j=lookup.get(t.id);return j.times.length>1&&dow(t.data)!==6?[{id:t.id,uid:t.uid,data:t.data,oraAttuale:t.ora,flessibile:true,orari:[...new Set([t.ora,...j.times.map(hour)])],...meta}]:[];})),...meta},dist);
 const groups=base.slice(),ix=new Map(groups.map((g,i)=>[g.driver.id,i])),initial=dia(groups,cfg,porto,lookup);assert.ok(initial);
 const local=new Map(groups.map(g=>{const p=dia([g],cfg,porto,lookup);assert.ok(p);return [g.driver.id,{p,righe:rowsEconomia([g],p,0)}];}));
 const options=alternativeAttese73({groups,righe:[...local.values()].flatMap(x=>x.righe),config}),di={ranked:options.length,tentativi:0,mosse:0,minSaved:0,scarti:{},example:null},reject=k=>di.scarti[k]=(di.scarti[k]??0)+1;
 const moved=new Set();
 for(const q of options){
  if(di.tentativi>=100||di.mosse>=40)break;if(moved.has(q.id))continue;
  const g=groups[ix.get(q.autista)],t=g.trips.find(t=>t.id===q.id);if(!t||t.ora!==q.da)continue;
  const ts=g.trips.map(t=>t.id===q.id?normalizeTrip({...t,ora:q.a}):t).sort(order);di.tentativi++;const v=evaluate(g.driver,ts,env,cfg);
  if(!v.ok||bandFault(ts,v,lookup)){reject('sequenza_o_fascia');continue;}
  const next={...g,trips:ts,ev:v},before=local.get(g.driver.id),a=dia([next],cfg,porto,lookup);
  if(!a){reject('porto');continue;}const pay=rowsEconomia([next],a,0),e=guardiaAttese73({groups:[next],righe:pay,porto:a},{groups:[g],righe:before.righe,porto:before.p},config,q);
  if(e){reject(e);continue;}
  groups[ix.get(q.autista)]=next;local.set(q.autista,{p:a,righe:pay});moved.add(q.id);di.mosse++;di.minSaved+=g.ev.wait-v.wait;
  if(!di.example||g.ev.wait-v.wait>di.example.saved){di.example={data:t.data,driver:g.driver.id,id:t.id,cliente:t.cliente,from:env.loc[t.ritiro].nome,to:env.loc[t.riconsegna].nome,before:q.da,after:q.a,saved:g.ev.wait-v.wait,dayCents:pay.filter(r=>r.data===t.data).reduce((s,r)=>s+r.baseNotoCents,0),day:next.trips.filter(t=>t.data===q.id.slice(0,10)).map(x=>({id:x.id,ora:x.ora,kind:lookup.get(x.id).e?'Lavorato porto':'Viaggio cliente',cliente:x.cliente}))};}
 }
 const final=dia(groups,cfg,porto,lookup);assert.ok(final);assert.equal(guardiaPorto73(final,initial),null);
 assert.ok(rischioPosizionamenti73({groups,rischio:final.rischio},{groups:base,rischio:initial.rischio}));assert.ok(saldoUguale73(rowsEconomia(groups,final,0),rowsEconomia(base,initial,0)));assert.equal(base.reduce((n,g)=>n+g.ev.wait,0)-groups.reduce((n,g)=>n+g.ev.wait,0),di.minSaved);
 return {groups,di};
}
const results=[];
for(let i=offset;i<offset+N;i++){
 const {seed,tip,days,drivers,lookup,base,env,cfg,config}=generaMese73(i,86000);
 const f5=optimFleet(base,env,cfg,config,lookup,0),f6=recupera(f5.groups,lookup,env,cfg,config),f7=ottimizzaAttese(f6.groups,lookup,env,cfg,config),b=riepilogo(f6.groups,drivers,lookup,env,cfg,config,0),a=riepilogo(f7.groups,drivers,lookup,env,cfg,config,0);
 assert.equal(a.assigned,b.assigned);assert.equal(a.totalCents,b.totalCents);assert.equal(a.minCents,b.minCents);assert.equal(a.unknownSaturdayPortDays,b.unknownSaturdayPortDays);assert.ok(a.emptyKm<=b.emptyKm&&a.emptyMin<=b.emptyMin&&a.waitMin<=b.waitMin);assert.equal(b.waitMin-a.waitMin,f7.di.minSaved);
 results.push({seed,tip,days:days.length,demand:lookup.size,base:{...b,engagedMin:f6.groups.reduce((n,g)=>n+g.ev.engaged,0)},optimized:{...a,engagedMin:f7.groups.reduce((n,g)=>n+g.ev.engaged,0)},diag:f7.di,swaps:f5.diag.moves,recovered:f6.di.recuperati});if((i-offset+1)%5===0||i-offset+1===N){fs.writeFileSync(out,JSON.stringify(results));console.log('completed',i-offset+1,'/',N);}
}
