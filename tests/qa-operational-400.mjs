import {writeFileSync} from 'node:fs';
import {rng,makeEnv,planTrips,normalizeTrip,DEFAULTS,cfgRealDefaults} from '../engine.js';
import {suggerisci,economia,equita} from '../assign53.mjs';
import {applyCalibration} from '../calibration.js';
import {verify} from './verify.mjs';
import {isOpen} from '../terminals.js';
import {demoDrivers,COMPAGNIE} from './sim/demo.js';
const rep=(a,b,sat=null)=>({...Object.fromEntries([0,1,2,3,4].map(d=>[d,[[a,b]]])),...(sat?{5:[sat]}:{}),6:[]});
const L=[
 {id:'NA',nome:'CONATECO',tipo:'terminal',porto:'NA',orari:rep(390,1200,[420,720]),operazioni:['ritiro_pieno','consegna_pieno'],ingresso:0,uscita:0},
 {id:'TFG',nome:'TFG',tipo:'terminal',porto:'NA',orari:rep(420,720,[420,720]),operazioni:['consegna_pieno'],ingresso:0,uscita:0},
 {id:'SA',nome:'SCT',tipo:'terminal',porto:'SA',orari:rep(420,1080,[420,780]),operazioni:['ritiro_pieno','consegna_pieno','ritiro_vuoto','riconsegna_vuoto'],ingresso:0,uscita:0},
 {id:'DEP',nome:'Piazzale',tipo:'deposito',porto:null,orari:rep(420,1080,[420,780])},
 {id:'V',nome:'Deposito vuoti (simulato)',tipo:'deposito',orari:rep(480,1020),operazioni:['ritiro_vuoto','riconsegna_vuoto']},
 ...Array.from({length:6},(_,i)=>({id:'C'+i,nome:'Cliente simulato '+i,tipo:'cliente',orari:rep(420,1080,[420,780])}))
];
const geo={NA:[0,0],TFG:[2,0],SA:[60,0],DEP:[10,5],V:[12,5],C0:[20,8],C1:[35,5],C2:[48,8],C3:[65,15],C4:[145,20],C5:[180,15]};
const tt=Object.fromEntries(L.map(a=>[a.id,Object.fromEntries(L.filter(b=>b.id!==a.id).map(b=>[b.id,Math.max(5,Math.round(Math.hypot(geo[a.id][0]-geo[b.id][0],geo[a.id][1]-geo[b.id][1])))]))]));
const pick=(r,a)=>a[Math.floor(r()*a.length)], fmt=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const cfg=applyCalibration({...cfgRealDefaults(),svcOk:true,operativo38:true,navettaValue:0,serviceSgancio:60,portHours:{NA:null,SA:null}});
const env=makeEnv(L,tt,{dwell:t=>({min:['C4','C5'].includes(t.destinazione)?240:60,source:'scenario'}),term:(id,time,base,dir)=>id==='SA'?90:dir==='import'?60:30});
const results=[], defects={};const examples={};
const check=(k,s,t,detail)=>{defects[k]=(defects[k]??0)+1;examples[k]??={seed:s,trip:t,detail}};
for(let s=1;s<=400;s++){
 const r=rng(713013+s*7919), g=Math.floor((s-1)/100), date=g===1&&s%2===0?'2027-01-16':'2027-01-11';
 const D=demoDrivers(17).map((d,i)=>({...d,mtd:{earned:Math.round(250+r()*600)},indisponibile:g===3&&i<4?[date]:[]}));
 const T=Array.from({length:22+Math.floor(r()*9)},(_,i)=>{
 const imp=r()<.5, p=imp?pick(r,['NA','SA']):pick(r,['NA','TFG','SA']), c=pick(r,['C0','C1','C2','C3','C4','C5']);
 const slot=g===1?pick(r,[420,480,600,660,690,705,720,750,1020,1050,1140,1170]):pick(r,[420,450,480,540,600,660,720,780,840,900,960]);
 const exp=!imp&&g===2, cutoff=exp?fmt(Math.min(1200,slot+pick(r,[30,60,120,240,360]))):null;
 return {id:'S'+s+'-'+i,cliente:'Cliente simulato '+c,compagnia:pick(r,COMPAGNIE),formato:pick(r,['20','40','40HC']),tipo:r()<.18&&!exp?'sgancio':'diretto',operazione:imp?'scarico':'carico',ritiro:imp?p:pick(r,['V','SA']),destinazione:c,riconsegna:imp?pick(r,['V','SA']):p,data:date,ora:fmt(slot),valore:(i%13===0&&g===3)?null:pick(r,[15,20,25,30,35,45]),...(exp?{booking:'BK'+i,accettazione:{cutoff:date+'T'+cutoff}}:{})};
 });
 const before=JSON.stringify([T,D]); const baseline=planTrips(T,D,env,cfg), smart=suggerisci({trips:T,drivers:D,env,cfg,oggi:date,tuttiViaggi:[]}), P=smart.plan;
 const eco=economia({drivers:D,trips:[],assign:{},cfg,oggi:date}), baseEq=equita(eco,baseline.byDriver,cfg);
 let bad=0;
 for(const e of verify(P,T,env)){check('invariantiMotore',s,'',e);bad++}
 if(before!==JSON.stringify([T,D]))check('inputMutato',s,'','scenario modificato');
 const by=Object.fromEntries(T.map(t=>[t.id,normalizeTrip(t)]));
 let close=0,cut=0,work=0,unknown=0,pauses=0;
 for(const b of P.byDriver){
 let workSince=0,prevEnd=null;
 for(const x of b.ev.seg){
  if(prevEnd!==null&&x.from-prevEnd>=cfg.dailyRestReduced)workSince=0;
  prevEnd=x.to;
  if(x.k==='pausa'&&x.to-x.from>=30){workSince=0;pauses++}
  else if(x.k.startsWith('guida-')||x.k==='servizio'){
    const prev=workSince;workSince+=x.to-x.from;if(prev<=360&&workSince>360){work++;check('lavoroContinuoOltre6h',s,x.trip,{minuti:workSince,driver:b.driver.id})}
  }
  if(x.k==='servizio'&&env.loc[x.a]?.orari&&isOpen(env.loc[x.a],x.from).ok&&!isOpen(env.loc[x.a],x.to).ok){close++;check('servizioOltreChiusura',s,x.trip,{sede:x.a,da:x.from%1440,a:x.to%1440})}
  if(x.k==='servizio'&&by[x.trip]?.acc?.z!=null&&x.a===by[x.trip].riconsegna&&x.from<=by[x.trip].acc.z&&x.to>by[x.trip].acc.z){cut++;check('servizioOltreCutoff',s,x.trip,{sede:x.a,da:x.from%1440,a:x.to%1440,cutoff:by[x.trip].acc.z%1440})}
 }
 for(const t of b.trips){if(by[t.id]?.valore==null)unknown++}
 }
 const causes={};for(const u of P.unassigned)causes[u.code]=(causes[u.code]??0)+1;
 const m=p=>({assigned:p.kpi.assigned,unassigned:p.kpi.unassigned,empty:p.kpi.emptyMin,earn:p.kpi.earnTotal});
 results.push({s,g,total:T.length,base:{...m(baseline),dev:baseEq.dev},smart:{...m(P),dev:smart.equita.dev},bad,close,cut,work,unknown,pauses,causes});
 if(s%25===0||s===1)console.log('progress',s,'/',400);
}
const sum=(arr,fn)=>arr.reduce((a,x)=>a+fn(x),0);
function agg(rows){const r={scenarios:rows.length,trips:sum(rows,x=>x.total),base:{},smart:{},scenariosWithIssues:rows.filter(x=>x.bad||x.close||x.cut||x.work).length,close:sum(rows,x=>x.close),cut:sum(rows,x=>x.cut),work:sum(rows,x=>x.work),unknown:sum(rows,x=>x.unknown),pauses:sum(rows,x=>x.pauses),causes:{}};
for(const m of ['base','smart'])for(const k of ['assigned','unassigned','empty','earn','dev'])r[m][k]=sum(rows,x=>x[m][k]);for(const x of rows)for(const[k,v]of Object.entries(x.causes))r.causes[k]=(r.causes[k]??0)+v;
return r}
const summary={all:agg(results),groups:[0,1,2,3].map(g=>agg(results.filter(x=>x.g===g))),defects,examples,assumptions:'Synthetic 17 drivers, 22–30 requests per day. Dates Jan 11/16; actual operator terminal opening hours where known. Distances/time matrix artificial, 60 min NA↔SA, 90 min SCT single visit merely scenario hypothesis (3h combined). 4h long customer; tariffs fictional; zero legacy port bonus; no port-tagged trips in same 400 cohort; separate unit tests for fascia. Not legal certification.'};
writeFileSync(process.argv[2]||'/tmp/lts-op-400-result.json',JSON.stringify({summary,results},null,2));console.log(JSON.stringify(summary,null,2))
