/** New 400 paired synthetic months, seed 82000–82399. Same Phase 4 generation
 * and calendar, exact monthly replay with the Fase 5 candidate generator.
 * Zero/10 EUR navetta used only as explicit synthetic sensitivity, never
 * assumed operational tariff. Saturdays frozen, unconfirmed extras retained. */
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {DEFAULTS,makeEnv,evaluate,normalizeTrip,validateTrip,rng,dayIndex} from '../engine.js';
import {conCalendarioTerminal73,CALENDARIO_TERMINAL73} from '../calendarioTerminal73.mjs';
import {analizzaPorto73,configuraPorto73,guardiaPorto73} from '../porto73.mjs';
import {verify} from './verify.mjs';
import {configuraPosizionamenti73,candidatiPosizionamento73,metriVuoto73,rischioPosizionamenti73,saldoUguale73} from '../posizionamenti73.mjs';

const M='MAG',meta={verificato:true,fonte:'fixture sintetica',rilevatoIl:'2026-10-31T12:00:00Z'};
const pos={MAG:[0,0],CT:[7,1],TF:[8,2],TD:[12,3],CD:[15,5],SC:[54,4],IC:[10,5],MI:[12,7],TR:[17,6],NC:[20,8],C1:[16,10],C2:[24,18],C3:[35,17]};
const map={CT:'conateco',TF:'tfg',TD:'tfg-dryport',CD:'conateco-dryport',SC:'sct',IC:'intercarrier',MI:'miele',TR:'trasco',NC:'nct'};
const L=Object.entries(map).map(([id,k])=>{const c=CALENDARIO_TERMINAL73.find(t=>t.id===k);return {id,nome:c.nome,tipo:c.tipo==='porto'?'terminal':'terminal_esterno',porto:c.porto??'NA',compagnie:c.compagnia?[c.compagnia]:[],orari:{'*':[[0,1440]]}};}).concat([{id:M,nome:'Magazzino sintetico',tipo:'deposito',orari:{'*':[[0,1440]]}},...['C1','C2','C3'].map(id=>({id,nome:id,tipo:'cliente',orari:{'*':[[0,1440]]}}))]);
const ids=Object.keys(pos),km=Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,a===b?0:Math.ceil(Math.hypot(pos[a][0]-pos[b][0],pos[a][1]-pos[b][1])*1.15)]))]));
const dates=Array.from({length:30},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0')),dow=s=>new Date(s+'T00:00:00Z').getUTCDay(),week=dates.filter(s=>dow(s)>=1&&dow(s)<=5),sats=dates.filter(s=>dow(s)===6);
assert.equal(week.length,21);assert.equal(sats.length,4);
const hour=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const bands={M:{da:'06:00',a:'12:00'},P:{da:'12:00',a:'18:00'}};
const order=(a,b)=>a.start-b.start||a.id.localeCompare(b.id);
function job(id,data,band,rnd,kind,nom,rate,flex,unknown){
 const ordinary=kind==='export'||kind==='import';let t={id,uid:'U'+id,cliente:'C1',tipo:'diretto',operazione:'carico',ritiro:'TD',destinazione:'C1',riconsegna:'CT',data,ora:hour(nom),compagnia:'MSC',formato:'40',valore:ordinary?rate:null},e=null;
 const choose=a=>a[Math.floor(rnd()*a.length)],terminal=kind==='pieno'?choose(unknown?['CT','SC','TF']:['CT','SC']):kind==='vuoto'?choose(unknown?['TD','SC','IC','MI','TR','NC']:['TD','SC']):choose(['CT','TF','SC','TD','CD']);
 const cutoff=data+'T'+(band==='M'?'11:55':'18:00'),apertura=data+'T06:00',ciclo='C-'+id,container='TEST-'+id,posizione='P-'+id;
 if(ordinary){const c=choose(['C1','C2','C3']);t={...t,cliente:c,destinazione:c,scaricoPienoTerminal73:undefined};if(kind==='export'){t.ritiro=choose(unknown?['TD','SC','IC','MI','TR','NC']:['TD','SC']);t.riconsegna=terminal;if(terminal==='SC')t.scaricoPienoTerminal73='SC';}else{t.operazione='scarico';t.ritiro=choose(unknown?['CT','SC','TF']:['CT','SC']);t.riconsegna=choose(unknown?['SC','IC','MI','TR','NC']:['SC']);if(t.riconsegna==='SC')t.scaricoVuotoTerminal73='SC';}}
 else if(kind==='drop'){t={...t,cliente:'Piazzale',ritiro:M,destinazione:terminal,riconsegna:terminal,recupero:true,container,booking:'BOOK-'+id,servizio:'Lavorato Porto',mag64:{tipo:'porto',ciclo,magazzino:M},accettazione:{apertura,cutoff},...(terminal==='SC'?{scaricoPienoTerminal73:'SC'}:{})};e={viaggio:id,container,ciclo,magazzino:M,terminal,booking:t.booking,data,fascia:band,posizione,presente:true,depositoCompletato:true,accettazione:'accettato',fonteAccettazione:'Porti LTS',apertura,cutoff,...meta};}
 else {const pieno=kind==='pieno',tipo='ritiro_'+kind+'_magazzino',x={tipo,ciclo,pienoVuoto:kind,destinazione:M,rifAutorizzazione:'REL-'+id,apertura,cutoff,servizioMin:10};t={...t,cliente:'Piazzale',operazione:pieno?'scarico':'carico',ritiro:terminal,destinazione:M,riconsegna:M,container,servizio:'Lavorato Porto',porto73:x};e={viaggio:id,container,ciclo,terminal,destinazione:M,data,fascia:band,posizione,tipoMovimento:tipo,pienoVuoto:kind,ritiroAutorizzato:true,rifAutorizzazione:x.rifAutorizzazione,osservazioneContainer:'OBS-'+id,apertura,cutoff,servizioMin:10,viaggioSuccessivo:null,uidSuccessivo:null,...meta};}
 const alternatives=band==='M'?[420,450,480,510,540,570,600,630]:[725,750,780,810,840,870,900,930];
 const times=flex?[nom,...alternatives.filter(x=>x!==nom&&Math.abs(x-nom)<=120).sort((a,b)=>Math.abs(a-nom)-Math.abs(b-nom)).slice(0,3)]:[nom];
 return {id,t,e,band,ordinary,rate,times};
}
function bandFault(ts,ev,lookup){
 const pMap=new Map(ev.per.map(p=>[p.id,p])),byDay=new Map();for(const t of ts){const a=byDay.get(t.data)??[];a.push(t);byDay.set(t.data,a);}
 for(const [data,group] of byDay){const base=dayIndex(data)*1440,LP=group.filter(t=>lookup.get(t.id).e),m=LP.some(t=>lookup.get(t.id).band==='M'),p=LP.some(t=>lookup.get(t.id).band==='P');for(const t of group){const j=lookup.get(t.id),v=pMap.get(t.id);if(j.e){const a=j.band==='M'?360:720,b=j.band==='M'?720:1080;if(v.begin<base+a||v.end>base+b)return t.id;}else{const first=ev.seg.find(s=>s.trip===t.id);if(m&&(first?.from??v.begin)<base+720||p&&v.end>base+720)return t.id;}}}return null;
}
function dailyScore(ts,ev,lookup){const b=new Set(ts.filter(t=>lookup.get(t.id).e).map(t=>lookup.get(t.id).band)),ordinary=ts.filter(t=>!lookup.get(t.id).e);return [ts.length,b.size*15+ordinary.reduce((a,t)=>a+t.valore,0),-ev.empty,-ev.wait];}
const better=(a,b)=>!b||a.some((x,i)=>x>b[i]&&a.slice(0,i).every((v,k)=>v===b[k]));
function pickDay(jobs,d,env,cfg,lookup,flex){
 let best=null,score=null;const options=jobs.map(j=>[...(flex?j.times:j.times.slice(0,1)).map(m=>normalizeTrip({...j.t,ora:hour(m)})).filter(t=>!validateTrip(t,env).length),null]);
 function walk(i,ts){if(i<options.length){for(const x of options[i])walk(i+1,x?[...ts,x]:ts);return;}if(best&&ts.length<best.length)return;ts.sort(order);const ev=evaluate(d,ts,env,cfg);if(!ev.ok||bandFault(ts,ev,lookup))return;const s=dailyScore(ts,ev,lookup);if(better(s,score)){best=ts.slice();score=s;}}
 walk(0,[]);return best??[];
}
function replayMonth(d,ts,env,cfg,lookup){let removed=0;ts.sort(order);for(;;){const ev=evaluate(d,ts,env,cfg);const fail=ev.ok?bandFault(ts,ev,lookup):ev.tripId;if(!fail){assert.ok(ev.ok,ev.reason);return {driver:d,trips:ts,ev,removed};}const next=ts.filter(t=>t.id!==fail);assert.equal(next.length,ts.length-1,'replay must remove exactly identified request');removed++;ts=next;}}
const matrix=Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,1000*km[a][b]]))]));
const dist=configuraPosizionamenti73({attivo:true,modalita:'simulazione',matriceMetri:matrix,...meta});
function rowsEconomia(groups,lp,navetta){
 const fees=new Map(lp.voci.map(v=>[v.id,v])),out=[];for(const g of groups){const daily=new Set(),nav=new Map();for(const n of g.ev.navs.filter(n=>n.credited)){const t=g.trips.find(t=>t.id===n.trip);assert.ok(t);assert.equal(dayIndex(t.data),n.day);nav.set(n.trip,(nav.get(n.trip)??0)+navetta);}
 for(const t of g.trips){const port=fees.get(t.id),sab=dow(t.data)===6;let cents=port?port.cents:t.valore*100;if(!port&&sab&&!daily.has(t.data)){daily.add(t.data);cents+=5400;}cents+=nav.get(t.id)??0;out.push({id:t.id,autista:g.driver.id,data:t.data,nettoCents:port&&sab?null:cents,baseNotoCents:cents,completato:false});}}
 return out;
}
const dia=(groups,cfg,config,lookup)=>{const a=analizzaPorto73({cfg,byDriver:groups},config,'2026-10-31',{});return a.ok?a:null;};
function pairsMetrics(gs,env){let empty=0,wait=0,cross=0;for(const g of gs){empty+=g.ev.empty;wait+=g.ev.wait;for(const s of g.ev.seg)if(s.k==='guida-vuoto'&&env.loc[s.a]?.porto&&env.loc[s.b]?.porto&&env.loc[s.a].porto!==env.loc[s.b].porto)cross+=km[s.a][s.b];}return {metri:metriVuoto73(gs,dist),empty,wait,cross};}
function optimFleet(base,env,cfg,config,lookup,navetta){
 let groups=base.map(g=>g),lp=dia(groups,cfg,config,lookup);assert.ok(lp,'baseline LP');const init=lp,rows=rowsEconomia(groups,lp,navetta),protectedIds=new Set(groups.flatMap(g=>g.trips.filter(t=>dow(t.data)===6).map(t=>t.id)));const candidates=candidatiPosizionamento73({groups,righe:rows,fasce:config.fasce,dist,protetti:protectedIds,posizioni:lp.posizioni,massimo:180});
 const ix=new Map(groups.map((g,i)=>[g.driver.id,i])),diag={ranked:candidates.length,trials:0,moves:0,metriSaved:0,reasons:{},example:null};const reject=k=>diag.reasons[k]=(diag.reasons[k]??0)+1;
 const analysisCache=new Map();const analyze=(g,h)=>{const k=JSON.stringify([g.driver.id,g.trips.map(t=>t.id),h.driver.id,h.trips.map(t=>t.id)]);if(!analysisCache.has(k))analysisCache.set(k,dia([g,h],cfg,config,lookup));return analysisCache.get(k);};
 for(const q of candidates){if(diag.trials>=80||diag.moves>=35)break;const a=groups[ix.get(q.a)],b=groups[ix.get(q.b)],u=new Set(q.u),v=new Set(q.v);if(!q.u.every(id=>a.trips.some(t=>t.id===id))||!q.v.every(id=>b.trips.some(t=>t.id===id))){reject('proprietario_cambiato');continue;}
  // Recheck the whole current band membership; stale or expanded blocks
  // never accidentally detach part of a position from another owner.
  const block=(g,ids)=>g.trips.filter(t=>t.data===q.data&&lookup.get(t.id).band===q.fascia).every(t=>ids.has(t.id));if(!block(a,u)||!block(b,v)){reject('fascia_cambiata');continue;}
  diag.trials++;const at=[...a.trips.filter(t=>!u.has(t.id)),...b.trips.filter(t=>v.has(t.id))].sort(order),bt=[...b.trips.filter(t=>!v.has(t.id)),...a.trips.filter(t=>u.has(t.id))].sort(order),ae=evaluate(a.driver,at,env,cfg),be=evaluate(b.driver,bt,env,cfg);
  if(!ae.ok||!be.ok||bandFault(at,ae,lookup)||bandFault(bt,be,lookup)){reject('sequenza');continue;}
  const aa={...a,trips:at,ev:ae},bb={...b,trips:bt,ev:be},before=pairsMetrics([a,b],env),after=pairsMetrics([aa,bb],env);
  if(after.metri==null||before.metri==null||after.metri>=before.metri||after.empty>before.empty||after.empty+after.wait>before.empty+before.wait){reject('distanza_o_tempo');continue;}
  const l0=analyze(a,b),l1=analyze(aa,bb);if(!l0||!l1||guardiaPorto73(l1,l0)||!rischioPosizionamenti73({groups:[aa,bb],rischio:l1.rischio},{groups:[a,b],rischio:l0.rischio})){reject('rischio_o_porto');continue;}
  if(!saldoUguale73(rowsEconomia([aa,bb],l1,navetta),rowsEconomia([a,b],l0,navetta))){reject('compenso_o_navetta');continue;}
  groups[ix.get(q.a)]=aa;groups[ix.get(q.b)]=bb;diag.moves++;diag.metriSaved+=before.metri-after.metri;
  if(!diag.example||before.cross-after.cross>diag.example.crossSaved){const example=(g)=>({autista:g.driver.id,trips:g.trips.filter(t=>t.data===q.data).map(t=>({inizio:t.ora,da:env.loc[t.ritiro].nome,a:env.loc[t.riconsegna].nome,tipo:lookup.get(t.id).e?'Lavorato porto':'Viaggio',id:t.id,cents:rowsEconomia([g],dia([g],cfg,config,lookup),navetta).find(r=>r.id===t.id).baseNotoCents}))});diag.example={data:q.data,fascia:q.fascia,metriSaved:before.metri-after.metri,crossSaved:before.cross-after.cross,before:[example(a),example(b)],after:[example(aa),example(bb)]};}
 }
 const final=dia(groups,cfg,config,lookup),oldMet=pairsMetrics(base,env),newMet=pairsMetrics(groups,env);assert.ok(final,'final LP');assert.equal(guardiaPorto73(final,init),null);assert.ok(rischioPosizionamenti73({groups,rischio:final.rischio},{groups:base,rischio:init.rischio}));assert.ok(saldoUguale73(rowsEconomia(groups,final,navetta),rows));assert.equal(oldMet.metri-newMet.metri,diag.metriSaved);return {groups,diag};
}
function runMonth(days,drivers,bundles,lookup,env,cfg,navetta){
 const base=drivers.map((d,i)=>replayMonth(d,days.flatMap(day=>pickDay(bundles.get(day)[i],d,env,cfg,lookup,true)),env,cfg,lookup));
 const all=[...lookup.values()],config=configuraPorto73({attivo:true,modalita:'simulazione',regimeCompleto:true,importoFasciaCents:1500,fasce:bands,attestazioni:all.filter(j=>j.e).map(j=>({...j.e,terminalLoc:env.loc[j.e.terminal]})),scenariRischio:[{id:'synthetic',fonte:'ipotesi',guidaPct:15,servizioPct:20}],...meta});
 const {groups,diag}=optimFleet(base,env,cfg,config,lookup,navetta);
 return {base:riepilogo(base,drivers,lookup,env,cfg,config,navetta),optimized:riepilogo(groups,drivers,lookup,env,cfg,config,navetta),diag};
}
function riepilogo(byDriver,drivers,lookup,env,cfg,config,navetta){
 const seen=new Set(byDriver.flatMap(g=>g.trips.map(t=>t.id))),all=[...lookup.values()];assert.equal(seen.size,byDriver.reduce((s,g)=>s+g.trips.length,0));const pa={cfg,byDriver,unassigned:all.filter(j=>!seen.has(j.id)).map(j=>({id:j.id,code:'NON_ASSEGNATO',reason:'non collocato nel modello'}))};
 const lp=analizzaPorto73(pa,config,'2026-10-31',{},true);assert.ok(lp.ok,JSON.stringify(lp.errori.slice(0,4)));const selected=new Map(byDriver.flatMap(g=>g.trips.map(t=>[t.id,t])));assert.deepEqual(verify(pa,all.map(j=>selected.get(j.id)??j.t),env),[]);
 const terminalCounts={};const byDate=new Map(),money=new Map(drivers.map(d=>[d.id,0])),extra=new Set(),daysPortoSabato=new Set();let ordinary=0,dist=0,empty=0,wait=0,shifted=0;
 const gain=(driver,data,cents)=>{money.set(driver,money.get(driver)+cents);byDate.set(data,(byDate.get(data)??0)+cents);};
 for(const g of byDriver){for(const s of g.ev.seg)if(s.k==='guida-vuoto')dist+=km[s.a][s.b];empty+=g.ev.empty;wait+=g.ev.wait;for(const t of g.trips){const j=lookup.get(t.id);for(const id of new Set([t.ritiro,t.riconsegna]))if(map[id])terminalCounts[id]=(terminalCounts[id]??0)+1;if(t.ora!==j.t.ora)shifted++;if(!j.ordinary)continue;ordinary++;gain(g.driver.id,t.data,t.valore*100);const k=g.driver.id+'|'+t.data;if(dow(t.data)===6&&!extra.has(k)){extra.add(k);gain(g.driver.id,t.data,5400);}}}
 for(const g of byDriver)for(const n of g.ev.navs.filter(n=>n.credited))gain(g.driver.id,g.trips.find(t=>t.id===n.trip).data,navetta);
 for(const v of lp.voci){assert.ok(Number.isInteger(v.cents));gain(v.autista,v.data,v.cents);if(dow(v.data)===6)daysPortoSabato.add(v.autista+'|'+v.data);}
 const example=lp.giornate.find(x=>x.modo==='mista'&&dow(x.data)!==6);let preview=null;if(example){const g=byDriver.find(y=>y.driver.id===example.autista),base=dayIndex(example.data)*1440;preview={data:example.data,driver:example.autista,rows:g.trips.filter(t=>t.data===example.data).map(t=>{const p=g.ev.per.find(v=>v.id===t.id),j=lookup.get(t.id);return {id:t.id,kind:j.e?'Lavorato porto':'Viaggio',type:j.e?.tipoMovimento??(j.e?'consegna_pieno':t.operazione),start:hour(p.begin-base),end:hour(p.end-base),from:env.loc[t.ritiro].nome,to:env.loc[t.riconsegna].nome,cents:j.e?lp.voci.find(v=>v.id===t.id).cents:t.valore*100};})};}
 const total=[...money.values()].reduce((s,v)=>s+v,0),sat=[...byDate].filter(([d])=>dow(d)===6).reduce((s,[,v])=>s+v,0),codes={};
 for(const j of all)if(!seen.has(j.id)){const d=drivers[0],t=normalizeTrip(j.t),p=validateTrip(t,env),r=p.length?{ok:false,code:p[0][0]}:evaluate(d,[t],env,cfg);const k=r.ok?'CAPACITA_O_FASCIA':r.code;codes[k]=(codes[k]??0)+1;}
 return {assigned:seen.size,ordinary,lp:seen.size-ordinary,mixed:lp.miste,totalCents:total,weekCents:total-sat,satCents:sat,emptyKm:dist,emptyMin:empty,waitMin:wait,extraOrdinaryDays:extra.size,unknownSaturdayPortDays:daysPortoSabato.size,shifted,monthlyRemoved:byDriver.reduce((s,g)=>s+g.removed,0),minCents:Math.min(...money.values()),codes,preview,terminalCounts,crossKm:pairsMetrics(byDriver,env).cross,navette:byDriver.reduce((n,g)=>n+g.ev.navs.filter(n=>n.credited).length,0)};
}
export {M,meta,pos,map,L,ids,km,week,sats,dow,hour,bands,order,job,bandFault,pickDay,replayMonth,dist,matrix,rowsEconomia,dia,pairsMetrics,optimFleet,riepilogo};
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
const N=Number(process.argv[2]??400),out=process.argv[3]??'/tmp/posizionamenti73-mese.json';
const offset=Number(process.argv[4]??0);assert.ok(Number.isInteger(N)&&N>0&&N<=1000&&Number.isInteger(offset)&&offset>=0&&offset+N<=1000);
const results=[];
for(let i=offset;i<offset+N;i++){
 const seed=82000+i,rnd=rng(seed),tip=i%4,days=[...week,sats[i%2],sats[2+i%2]].sort(),drivers=Array.from({length:25},(_,j)=>({id:'D'+(j+1),nome:'Sintetico',base:M,formati:['40'],compagnie:['MSC']}));
 const stress=tip===3?1.15:1,tt=Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,a===b?0:Math.ceil((8+km[a][b]*1.15)*stress)]))]));
 const navetta=tip%2?1000:0,cfg={...DEFAULTS,portService:tip===3?20:15,portHours:{NA:null,SA:null},navettaValue:navetta/100};
 const env={...makeEnv(L,tt,{dwell:t=>({min:t.mag64?.tipo==='porto'?5:t.cliente==='C3'?240:tip===3?55:40})}),porto73Attivo:true};
 const strict=conCalendarioTerminal73(env,{associazioni:Object.entries(map).map(([id,calendario])=>({id,calendario})),magazzini:[M]});
 const lookup=new Map(),bundles=new Map();
 for(const d of days){const b=drivers.map((dr,j)=>{const a=[];for(const band of ['M','P']){const prob=[.70,.81,.9,.81][tip];if(rnd()>prob)continue;const kinds=['export','import','drop','pieno','vuoto'],kind=kinds[Math.floor(rnd()*kinds.length)],nom=(band==='M'?480:780)+Math.floor(rnd()*5)*30,id=d+'-'+j+'-'+band,rate=[20,25,30,35][Math.floor(rnd()*4)],job0=job(id,d,band,rnd,kind,nom,rate,rnd()<.7,tip>=2&&rnd()<.35);a.push(job0);lookup.set(id,job0);}return a;});bundles.set(d,b);}
 const {base,optimized,diag}=runMonth(days,drivers,bundles,lookup,strict,cfg,navetta);assert.equal(base.assigned,optimized.assigned);assert.equal(base.totalCents,optimized.totalCents);assert.equal(base.minCents,optimized.minCents);assert.equal(base.emptyKm-optimized.emptyKm,diag.metriSaved/1000);assert.ok(optimized.emptyMin<=base.emptyMin);assert.ok(optimized.emptyMin+optimized.waitMin<=base.emptyMin+base.waitMin);
 results.push({seed,tip,navettaCents:navetta,days:days.length,demand:lookup.size,base,optimized,diag});if((i-offset+1)%5===0||i-offset+1===N){fs.writeFileSync(out,JSON.stringify(results));console.log('completed',i-offset+1,'/',N);}
}
const sum=(a,k)=>results.reduce((n,r)=>n+r[a][k],0),metrics=['assigned','ordinary','lp','mixed','totalCents','weekCents','satCents','emptyKm','emptyMin','waitMin','extraOrdinaryDays','unknownSaturdayPortDays','shifted','monthlyRemoved','minCents','crossKm','navette'];
const result={months:N,drivers:25,days:23,demand:results.reduce((n,r)=>n+r.demand,0),...Object.fromEntries(['base','optimized'].map(a=>[a,Object.fromEntries(metrics.map(k=>[k,sum(a,k)]))]))};console.log(JSON.stringify(result,null,2));

}
