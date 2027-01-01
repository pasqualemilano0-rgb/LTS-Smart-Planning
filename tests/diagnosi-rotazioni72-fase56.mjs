/** Diagnostic only: enumerate every eligible same-driver placement of the
 * isolated unmatched pairs on a frozen 5.5 witness. No global optimum claim,
 * no writes to the app. Each accepted witness is independently revalidated.
 * node tests/diagnosi-rotazioni72-fase56.mjs V70 PREV OUTPUT NET */
import {writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {makeEnv, normalizeTrip,dayIndex} from '../engine.js';
import {valutaDisponibilita72} from '../disponibilita72.mjs';
import {candidatiRotazioni,abbinaRotazioni} from '../rotazioni72.mjs';
import {verify} from './verify.mjs';
const [v70,previous,out,netRaw]=process.argv.slice(2),net=Number(netRaw);
const imp=p=>import(pathToFileURL(resolve(p)));
const {scenario,protocol}=await imp(previous+'/tests/benchmark72-fase55.mjs');
const {piano72}=await imp(previous+'/piano72.mjs'),{creaBase72}=await imp(previous+'/base72-54.mjs');
const {rete}=await imp(v70+'/tests/piani70.mjs'),{agganci}=await imp(v70+'/intelligenza70-piani.mjs');
protocol.devNetworkBase=74800;mkdirSync(out,{recursive:true});
const R=await rete(protocol.devNetworkBase+net);R.IA.addestra();
const k=r=>JSON.stringify([r.sgancio,r.aggancio]), order=(a,b)=>a.start-b.start||a.id.localeCompare(b.id);
const physical=p=>new Set(p.rotazioni.filter(r=>r.fisica!==false&&r.coerente!==false).map(k));
const linked=p=>new Set(p.rotazioni.filter(r=>r.legameEconomico&&r.coerente).map(k));
const same=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([i,d])=>b[i]===d);
const check=(candidate,W,B,requested)=>{const a=candidate.metriche,b=W.metriche,z=B.metriche;
  if(![...physical(W)].every(x=>physical(candidate).has(x))||![...linked(W)].every(x=>linked(candidate).has(x))||!physical(candidate).has(requested))return 'coppia_o_legame';
  if(a.assegnati<b.assegnati||a.ritardi>b.ritardi||a.minutiRitardo>b.minutiRitardo||a.vuotoMin>z.vuotoMin||a.rotazioniProposte<=b.rotazioniProposte)return 'logistica';
  if([a,b,z].some(m=>m.nettoCents==null||m.minimoGiornoCents==null||m.dispersioneCents==null))return 'contabilita_non_completa';
  if(a.nettoCents<b.nettoCents||a.nettoCents<z.nettoCents)return 'netto';
  if(a.minimoGiornoCents<z.minimoGiornoCents-1e-8||a.dispersioneCents>z.dispersioneCents+1e-8)return 'equita';
  return 'testimone';
};
for(const j of [2,7,10,13,16,19]){
 const S=scenario(R,net,j,true),env=makeEnv(S.loc,R.sc.env.tt,agganci(R.IA,{quando:dayIndex(S.oggi)*1440,servizio:S.cfg.serviceDiretto}));
 const args={trips:S.trips,drivers:S.drivers,env,cfg:S.cfg,oggi:S.oggi,esclusioniOperative:S.opEx,tuttiViaggi:[],disponibilita:S.disponibilita,storico:S.storico,statoNumero:S.numero,economia:{...S.economia,rotazioniNote:S.legami}};
 const base=creaBase72({...args,snapshotPuro:true}).piano,W=piano72({...args,pianoBase:base,ricercaSnapshotPuro:true});assert(W.ok);assert.deepEqual(verify(W.piano,S.trips,env),[]);
 const groups=new Map(W.piano.byDriver.map(g=>[g.driver.id,g])), T=new Map(S.trips.map(t=>[t.id,normalizeTrip(t)])), owner=W.assegnazioni, notes=new Set(S.legami.flatMap(n=>[n.sgancio,n.aggancio]));
 const C=candidatiRotazioni(S.trips.filter(t=>!S.opEx.some(x=>x.id===t.id)),S.drivers,args).filter(c=>c.stato==='da_programmare');
 const M=[...abbinaRotazioni(C.filter(c=>!notes.has(c.sgancio)&&!notes.has(c.aggancio))),...C.filter(c=>S.legami.some(n=>k(n)===k(c)))];
 const P=physical(W), result={network:S.network,j,seed:S.seed,strato:S.strato,autisti:S.drivers.length,isolated:M.length,existing:W.metriche.rotazioniProposte,unmatched:[],base:W.base.metriche,incumbent:W.metriche};
 for(const c of M.filter(c=>!P.has(k(c)))){
   const record={pair:[c.sgancio,c.aggancio],trials:[],witness:null};result.unmatched.push(record);
   for(const {id:d}of c.ammessi){
     const A={...owner,[c.sgancio]:d,[c.aggancio]:d},changed=new Set([d,owner[c.sgancio],owner[c.aggancio]].filter(Boolean));
     const gs=[];let valid=true;
     for(const [id,g]of groups){if(!changed.has(id)){gs.push(g);continue;}
       const ts=Object.keys(A).filter(t=>A[t]===id).map(t=>T.get(t)).sort(order);
       const ev=valutaDisponibilita72(g.driver,ts,args);
       if(!ev.fattibile){valid=false;break;}gs.push({driver:g.driver,trips:ts,ev:ev.ev});
     }
     if(!valid){record.trials.push({d,reason:'sequenza'});continue;}
     const unassigned=W.piano.unassigned.filter(u=>!Object.hasOwn(A,u.id));
     const B=piano72({...args,pianoBase:{cfg:S.cfg,byDriver:gs,unassigned},maxTentativi:0,tempoMs:0});
     if(!B.ok||!same(A,B.assegnazioni)){record.trials.push({d,reason:'riconvalida_o_dipendenza'});continue;}
     assert.deepEqual(verify(B.piano,S.trips,env),[]);
     const reason=check(B,W,W.base,k(c));record.trials.push({d,reason,metriche:B.metriche});
     if(reason==='testimone'&&!record.witness)record.witness={assignments:B.assegnazioni,metriche:B.metriche};
   }
 }
 writeFileSync(resolve(out,net+'-'+j+'.json'),JSON.stringify(result));console.log(JSON.stringify({network:S.network,j,isolated:M.length,unmatched:result.unmatched.length,trials:result.unmatched.reduce((n,x)=>n+x.trials.length,0),witnesses:result.unmatched.filter(x=>x.witness).length}));
}
