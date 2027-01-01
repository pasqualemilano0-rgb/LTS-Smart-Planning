/** Diagnostic relaxation for 25-driver synthetic cases, separate from holdout.
 * Exports exact integer inequalities and an independently checked feasible
 * planner witness. A separate LP dual verifier produces certified upper bounds.
 * No claim the relaxation itself is a feasible truck schedule.
 */
import {writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {makeEnv,normalizeTrip,validateTrip,legs,dayIndex,travel} from '../engine.js';
import {alla,haSemirimorchio,sganciaAggancia} from '../autisti.js';
import {giornataDisponibile,giornateUtili72} from '../disponibilita72.mjs';
import {candidatiRotazioni,abbinaRotazioni} from '../rotazioni72.mjs';
import {regolaEconomica72} from '../economia72.mjs';
import {verify} from './verify.mjs';
const v70=resolve(process.argv[2]),prev=resolve(process.argv[3]),out=resolve(process.argv[4]),net=Number(process.argv[5]);mkdirSync(out,{recursive:true});
const {scenario,protocol}=await import(pathToFileURL(resolve(prev,'tests/benchmark72-fase54.mjs'))),{creaBase71,piano72}=await import(pathToFileURL(resolve(prev,'piano72.mjs'))),{rete}=await import(pathToFileURL(resolve(v70,'tests/piani70.mjs'))),{agganci}=await import(pathToFileURL(resolve(v70,'intelligenza70-piani.mjs')));
protocol.devNetworkBase=74200; // different diagnostic development cohort, not holdout
const norm=s=>String(s??'').normalize('NFC').trim().replace(/\s+/gu,' ').toUpperCase(), key=(...x)=>JSON.stringify(x), meta=r=>r?.verificato===true&&typeof r.fonte==='string'&&Number.isFinite(Date.parse(r.rilevatoIl));
function model(S,R,j){
  const env=makeEnv(S.loc,R.sc.env.tt,agganci(R.IA,{quando:dayIndex(S.oggi)*1440,servizio:S.cfg.serviceDiretto}));
  const args={trips:S.trips,drivers:S.drivers,env,cfg:S.cfg,oggi:S.oggi,esclusioniOperative:S.opEx,tuttiViaggi:[]};const B=creaBase71(args),p=piano72({...args,pianoBase:B,disponibilita:S.disponibilita,storico:S.storico,statoNumero:S.numero,economia:{...S.economia,rotazioniNote:S.legami}});assert.ok(p.ok,p.motivo);assert.deepEqual(verify(p.piano,S.trips,env),[]);
  const T=S.trips.map(normalizeTrip),D=S.drivers,blocked=new Set(S.opEx.map(x=>x.id)),noted=new Map(S.legami.flatMap(n=>[[n.sgancio,n],[n.aggancio,n]])),required=new Set(Object.keys(p.base.assegnazioni));
  const valid=T.filter(t=>!blocked.has(t.id)&&validateTrip(t,env).length===0),by=new Map(valid.map(t=>[t.id,t]));
  const C=candidatiRotazioni(T.filter(t=>!blocked.has(t.id)),D,{...args,disponibilita:S.disponibilita,storico:S.storico,statoNumero:S.numero}).filter(r=>r.stato==='da_programmare'),N=new Set(S.legami.flatMap(r=>[r.sgancio,r.aggancio])),eligibleIso=C.filter(c=>!N.has(c.sgancio)&&!N.has(c.aggancio)||S.legami.some(n=>n.sgancio===c.sgancio&&n.aggancio===c.aggancio)),isolatedKeys=new Set(eligibleIso.map(c=>key(c.sgancio,c.aggancio))),isolated=abbinaRotazioni(C.filter(c=>!N.has(c.sgancio)&&!N.has(c.aggancio))).length+S.legami.filter(n=>C.some(c=>c.sgancio===n.sgancio&&c.aggancio===n.aggancio)).length;
  const allowed=(d,t)=>{const a=alla(d,t.data);return giornataDisponibile(d,t.data,{disponibilita:S.disponibilita}).stato!=='non_disponibile'&&(!a.formati?.length||a.formati.includes(t.formato))&&(!a.compagnie?.length||a.compagnie.includes(t.compagnia))&&(!sganciaAggancia(t)||!haSemirimorchio(a));};
  const vars=[],rows=[],y=new Map(),x=new Map(),yByTrip=new Map(),xByTrip=new Map(),dv=new Map(D.map(d=>[d.id,{trips:[],pairs:[]}])) ,correction=[];
  const addVar=(v)=>{vars.push(v);return vars.length-1;}, addRow=(name,entries,b=1)=>{assert(Number.isSafeInteger(b)&&entries.every(([i,a])=>i>=0&&i<vars.length&&Number.isSafeInteger(a)));rows.push({name,b,entries});return rows.length-1;};
  // Pure service time (nonnegative only) is a lower bound independent of
  // travel adjustments and port waits. All actual appointments start in
  // [start,start+tolerance], hence their mandatory occupied interval is a
  // subset of every feasible realization. Use only its positive part.
  const mandatory=new Map(),duration=new Map(),minTravel=new Map();
  // In this *pinned synthetic V7.0 hook only*, agganci.adj uses the block
  // floor(at/120)*120+60 and no other time component. An accepted trip
  // begins >= appointment and finishes within maxSpanReduced+tolerance.
  // Enumerate EVERY intersecting block in that interval, not a few samples.
  // The minimum loaded travel in each leg plus service is a lower bound.
  for(const t of valid){const L=legs(t,env,S.cfg);let span=0;if(!L.err)for(const l of L.L){span+=Number.isFinite(l.svc)&&l.svc>0?l.svc:0;const first=Math.floor(t.start/120)*120,last=Math.floor((t.start+S.cfg.tolerance+S.cfg.maxSpanReduced)/120)*120,k=key(l.from,l.to,first,last,t.operazione,l.pv);if(!minTravel.has(k)){let mn=Infinity;for(let at=first;at<=last;at+=120){const v=travel(env,l.from,l.to,{at,dir:t.operazione==='carico'?'export':'import',pv:l.pv});if(Number.isFinite(v)&&v>=0)mn=Math.min(mn,v);else{mn=0;break;}}minTravel.set(k,Number.isFinite(mn)?mn:0);}span+=minTravel.get(k);}duration.set(t.id,span);mandatory.set(t.id,[t.start+S.cfg.tolerance,t.start+span]);}
  for(const t of valid){const ys=[];for(const d of D){if(!allowed(d,t))continue;const ix=addVar({type:'trip',trip:t.id,driver:d.id,c:0});y.set(key(t.id,d.id),ix);ys.push(ix);dv.get(d.id).trips.push({ix,trip:t.id,range:mandatory.get(t.id)});}yByTrip.set(t.id,ys);if(required.has(t.id))assert(ys.length>0,'required trip has no relaxed owner');}
  for(const [id,ys] of yByTrip){if(!ys.length)continue;const row=addRow('trip '+id,ys.map(i=>[i,1]));for(const i of ys)correction[i]=row;if(required.has(id))addRow('required '+id,ys.map(i=>[i,-1]),-1);}
  const pairs=[];
  for(const a of valid.filter(t=>t.tipo==='sgancio'&&!t.recupero&&!t.dh&&!t.merged))for(const b of valid.filter(t=>t.recupero&&t.tipo==='diretto'&&!t.dh&&!t.merged&&S.numero[t.id]==='comunicato')){
    if(norm(a.cliente)!==norm(b.cliente)||a.destinazione!==b.ritiro||a.data!==b.data||!(a.start<b.start)||(a.via?.length&&a.via.at(-1).sito!==a.destinazione))continue;
    if((noted.has(a.id)||noted.has(b.id))&&!(noted.get(a.id)?.sgancio===a.id&&noted.get(a.id)?.aggancio===b.id))continue;
    const pair={a:a.id,b:b.id,range:[a.start+S.cfg.tolerance,b.start+duration.get(b.id)]},xs=[];
    for(const d of D){const A=y.get(key(a.id,d.id)),B=y.get(key(b.id,d.id));if(A==null||B==null)continue;const ix=addVar({type:'pair',a:a.id,b:b.id,driver:d.id,c:1,isolated:isolatedKeys.has(key(a.id,b.id))});x.set(key(a.id,b.id,d.id),ix);xs.push(ix);dv.get(d.id).pairs.push({...pair,ix});addRow('pair=>sgancio',[ [ix,1],[A,-1] ],0);addRow('pair=>aggancio',[ [ix,1],[B,-1] ],0);for(const id of [a.id,b.id]){if(!xByTrip.has(id))xByTrip.set(id,[]);xByTrip.get(id).push(ix);}}
    if(xs.length)pairs.push({...pair,vars:xs});
  }
  for(const [id,xs]of xByTrip){const row=addRow('pair endpoint '+id,xs.map(i=>[i,1]));for(const i of xs)correction[i]=row;}
  // Mandatory service and pair-gap occupancy form a necessary simultaneous
  // capacity constraint, with no double count at either pair endpoint.
  const inside=(range,t)=>range[0]<range[1]&&range[0]<=t&&t<range[1];
  for(const [d,group]of dv){const endpoints=[...new Set([...group.trips,...group.pairs].flatMap(x=>x.range))].sort((a,b)=>a-b),seen=new Set();for(let i=1;i<endpoints.length;i++){const t=(endpoints[i]+endpoints[i-1])/2,active=[];for(const v of group.trips)if(inside(v.range,t))active.push(v.ix);for(const v of group.pairs)if(inside(v.range,t)&&!inside(mandatory.get(v.a),t)&&!inside(mandatory.get(v.b),t))active.push(v.ix);if(active.length>1){const k=active.join(',');if(!seen.has(k)){seen.add(k);addRow('time '+d+' '+t,active.map(x=>[x,1]));}}}}
  const operationalRows=rows.length;
  // Known-pay class only: gross stand-alone pay bounds the real ledger from
  // above, subtract known charged-once discounts for physical pairs; ignore
  // reductions from other economic links (relaxation). A generous bound on
  // navetta is one maximum known allowance per driver/day, plus two margin
  // days. When any input is unknown, no economic bound is inferred.
  const rate=t=>regolaEconomica72(S.economia.tariffe,{cliente:t.cliente,sede:t.recupero?t.ritiro:t.destinazione,servizio:t.dh?'drop_hook':t.recupero?'aggancio':t.tipo==='sgancio'?'sgancio':'diretto',data:t.data});
  const tariffs=new Map(valid.map(t=>[t.id,rate(t)])),gross=new Map();let known=Number.isSafeInteger(p.base.metriche.nettoCents);for(const [id,r]of tariffs){if(r.stato!=='ok'||!Number.isSafeInteger(r.regola.trasfertaCents)||!Number.isSafeInteger(r.regola.extraCents)||r.regola.trasfertaCents<0||r.regola.extraCents<0){known=false;continue;}gross.set(id,r.regola.trasfertaCents+r.regola.extraCents);}
  const loss=new Map();for(const pair of pairs){const a=by.get(pair.a),r=regolaEconomica72(S.economia.regoleRotazione,{cliente:a.cliente,sede:a.destinazione,servizio:'rotazione',data:a.data});if(r.stato!=='ok'||!['singole','unica_stesso_autista','unica_anche_autisti_diversi'].includes(r.regola.modo)||r.regola.importoUnicoCents!=null){known=false;continue;}if(r.regola.modo==='singole'){loss.set(key(pair.a,pair.b),0);continue;}const A=tariffs.get(pair.a),B=tariffs.get(pair.b);if(A?.stato!=='ok'||B?.stato!=='ok'||A.regola.trasfertaCents!==B.regola.trasfertaCents){known=false;continue;}loss.set(key(pair.a,pair.b),A.regola.trasfertaCents);}
  // Explicit unique amounts could create a bonus on nonphysical links too;
  // this controlled model refuses such a tariff book rather than estimating.
  if(S.economia.regoleRotazione.some(r=>r.importoUnicoCents!=null||!meta(r)))known=false;
  let economic=null;if(known){const maxNav=Math.max(0,...S.economia.tariffe.map(r=>Number.isSafeInteger(r.navettaCents)&&r.navettaCents>=0?r.navettaCents:0)),days=Math.max(...S.days.map(dayIndex))-Math.min(...S.days.map(dayIndex))+3,navUpper=maxNav*D.length*days;
    const entries=vars.flatMap((v,i)=>{const c=v.type==='trip'?-gross.get(v.trip):loss.get(key(v.a,v.b));assert(Number.isSafeInteger(c));return c?[[i,c]]:[];});economic={row:addRow('known-net reservation',entries,navUpper-p.base.metriche.nettoCents),navUpper,netBase:p.base.metriche.nettoCents};
    const floor=p.base.metriche.minimoGiornoCents;if(Number.isFinite(floor))for(const d of D){const giornate=giornateUtili72(d,S.days,{disponibilita:S.disponibilita}).utiliPotenziali;if(!giornate)continue;const minPay=Math.ceil(floor*giornate-1e-8),dentries=vars.flatMap((v,i)=>{if(v.driver!==d.id)return [];const c=v.type==='trip'?-gross.get(v.trip):loss.get(key(v.a,v.b));return c?[[i,c]]:[];});addRow('known floor '+d.id,dentries,maxNav*days-minPay);}}
  const economicRows=rows.length;const isolateRows=[];const excluded=vars.flatMap((v,i)=>v.type==='pair'&&!v.isolated?[i]:[]);if(excluded.length)isolateRows.push({name:'only isolated opportunities',b:0,entries:excluded.map(i=>[i,1])});
  const witness=new Set();for(const [id,d]of Object.entries(p.assegnazioni)){const i=y.get(key(id,d));assert(i!=null,'assignment absent in relaxation: '+id);witness.add(i);}
  for(const rot of p.rotazioni.filter(r=>r.fisica!==false&&['confermata','da_programmare'].includes(r.stato)&&p.assegnazioni[r.sgancio]===p.assegnazioni[r.aggancio])){const i=x.get(key(rot.sgancio,rot.aggancio,p.assegnazioni[rot.sgancio]));assert(i!=null,'pair absent in relaxation');witness.add(i);}
  const lower=[...witness].reduce((n,i)=>n+vars[i].c,0);assert.equal(lower,p.metriche.rotazioniProposte);for(const row of rows.slice(0,operationalRows)){const z=row.entries.reduce((n,[i,a])=>n+(witness.has(i)?a:0),0);assert(z<=row.b,row.name+' witness '+z+' > '+row.b);}
  const knownWitness=!!economic&&p.metriche.nettoCents!=null&&p.metriche.nettoCents>=p.base.metriche.nettoCents;if(knownWitness){for(const row of rows.slice(operationalRows,economicRows))assert(row.entries.reduce((n,[i,a])=>n+(witness.has(i)?a:0),0)<=row.b,'economic witness not feasible: '+row.name);}

  assert(correction.length===vars.length&&correction.every((r,i)=>rows[r].entries.some(([j,a])=>i===j&&a===1)&&rows[r].entries.every(([,a])=>a>=0)));
  return {network:S.network,i:net,j,seed:S.seed,strato:S.strato,trips:T.length,drivers:D.length,isolated,lower,lowerIsolated:[...witness].filter(i=>vars[i].type==='pair'&&vars[i].isolated).length,knownWitness,economic,operationalRows,economicRows,isolateRows,variables:vars,rows,correction,witness:[...witness]};
}
const R=await rete(protocol.devNetworkBase+net);R.IA.addestra();for(const j of [2,7,10,13,16,19]){const S=scenario(R,net,j,true),m=model(S,R,j);writeFileSync(resolve(out,`${net}-${j}.json`),JSON.stringify(m));console.log(JSON.stringify({network:S.network,j,lower:m.lower,isolated:m.isolated,n:m.variables.length,rows:m.rows.length,known:m.knownWitness}));}
