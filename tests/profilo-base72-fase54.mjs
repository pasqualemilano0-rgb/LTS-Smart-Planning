/** Diagnostic development cohort only. Same input/plan, alternate order. */
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {makeEnv,dayIndex} from '../engine.js';
import {scenario,protocol} from './benchmark72-fase53.mjs';
import {creaBase71,piano72} from '../piano72.mjs';
import {creaBase72} from '../base72-54.mjs';
const dir=resolve(process.argv[2]),out=resolve(process.argv[3]),networkStart=Number(process.argv[4]??0),networks=Number(process.argv[5]??4);
const {rete}=await import(pathToFileURL(resolve(dir,'tests/piani70.mjs'))),{agganci}=await import(pathToFileURL(resolve(dir,'intelligenza70-piani.mjs')));
protocol.devNetworkBase=73900; // profilo di sviluppo, not holdout/in the registered runner
const rows=[],hash=p=>createHash('sha256').update(JSON.stringify(p)).digest('hex'),now=()=>performance.now();
const q=(xs,f)=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*f)-1],mean=a=>a.reduce((n,x)=>n+x,0)/a.length;
for(let i=networkStart;i<networkStart+networks;i++){
 const R=await rete(protocol.devNetworkBase+i);R.IA.addestra();
 for(const j of [2,7,10,13,16,19]){
  const S=scenario(R,i,j,true);const env=makeEnv(S.loc,R.sc.env.tt,agganci(R.IA,{quando:dayIndex(S.oggi)*1440,servizio:S.cfg.serviceDiretto}));
  const args={trips:S.trips,drivers:S.drivers,env,cfg:S.cfg,oggi:S.oggi,esclusioniOperative:S.opEx,tuttiViaggi:[]};let old,newp,uncached,oldMs,newMs,uncachedMs;const legacy=()=>{const t=now();old=creaBase71(args);oldMs=now()-t;},opt=()=>{const t=now();newp=creaBase72({...args,snapshotPuro:true});newMs=now()-t;},profile=()=>{const t=now();uncached=creaBase72(args);uncachedMs=now()-t;};
  if((i+j)%2===0){legacy();opt();profile();}else{opt();legacy();profile();}assert.deepEqual(newp.piano,old,'cache changed base');assert.deepEqual(uncached.piano,old,'profile changed base');const h=hash(old);assert.equal(hash(newp.piano),h);const t=now();const p=piano72({...args,disponibilita:S.disponibilita,storico:S.storico,statoNumero:S.numero,economia:{...S.economia,rotazioniNote:S.legami},pianoBase:old});const optMs=now()-t;assert.ok(p.ok,p.motivo);const row={network:S.network,i,j,seed:S.seed,strato:S.strato,trips:S.trips.length,drivers:S.drivers.length,hash:h,oldMs,newMs,uncachedMs,oldPhases:uncached.tempi,newPhases:newp.tempi,cache:newp.cache,piano72Ms:optMs,prep72:p.tempoPreparazioneMs,search72:p.tempoRicercaMs,final72:p.tempoVerificaFinaleMs,proposte:p.metriche.rotazioniProposte};rows.push(row);console.log(JSON.stringify({i,j,oldMs:Math.round(oldMs),newMs:Math.round(newMs),hits:row.cache.hits,misses:row.cache.misses,hash:h.slice(0,8)}));
 }
}
const summary={n:rows.length,oldMean:mean(rows.map(x=>x.oldMs)),newMean:mean(rows.map(x=>x.newMs)),oldP95:q(rows.map(x=>x.oldMs),.95),newP95:q(rows.map(x=>x.newMs),.95),oldEndP95:q(rows.map(x=>x.oldMs+x.piano72Ms),.95),newEndP95:q(rows.map(x=>x.newMs+x.piano72Ms),.95),phaseOld:Object.fromEntries(Object.keys(rows[0].oldPhases).map(k=>[k,mean(rows.map(x=>x.oldPhases[k]))])),phaseNew:Object.fromEntries(Object.keys(rows[0].newPhases).map(k=>[k,mean(rows.map(x=>x.newPhases[k]))])),hits:rows.reduce((n,x)=>n+x.cache.hits,0),calls:rows.reduce((n,x)=>n+x.cache.calls,0),piano72:{preparationMean:mean(rows.map(x=>x.prep72)),searchMean:mean(rows.map(x=>x.search72)),finalMean:mean(rows.map(x=>x.final72))}};writeFileSync(out,JSON.stringify({summary,rows},null,2)+'\n');console.log(JSON.stringify(summary,null,2));
