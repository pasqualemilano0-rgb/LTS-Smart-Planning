/** Frozen preregistered synthetic final comparison on an external aggregate profile.
 * Both optimizers see structured extras. Candidate uses an explicit synthetic risk stress profile and residual search. Both final plans are rescored
 * independently using the same new exact EXTRA ledger; no claim that
 * the older estimated base-only compensation is a full amount. */
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,renameSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
import {makeEnv,dayIndex,rng} from '../engine.js';
import {creaBase72} from '../base72-54.mjs';
import {piano72} from '../piano72.mjs';
import {configuraRischio63,valutaRischio63} from '../rischio63.mjs';
const profilo=configuraRischio63([{id:'traffico',fonte:'stress sintetico',guidaPct:15,servizioPct:10},{id:'scarico',fonte:'stress sintetico',guidaPct:5,servizioPct:25}]);
import {calcolaEconomia72,navetteDaPiano72} from '../economia72.mjs';
import {giornateUtili72} from '../disponibilita72.mjs';
import {candidatiRotazioni,abbinaRotazioni} from '../rotazioni72.mjs';
import {configuraProfilo61,scenario,freezeTruth,planChecks,replay,protocol} from './scenari-calibrati61.mjs';
const a=process.argv.slice(2),read=k=>a[a.indexOf(k)+1];for(const k of ['--v70','--previous','--network','--fleet','--profile','--extra','--out'])if(!a.includes(k))throw Error('Argomento mancante: '+k);
if(!a.includes('--holdout-final'))throw Error('Solo protocollo finale preregistrato');
const n=Number(read('--network')),fleet=Number(read('--fleet'));assert([11,25].includes(fleet)&&Number.isInteger(n)&&n>=0&&n<(fleet===25?40:8));
const readJson=p=>JSON.parse(readFileSync(p,'utf8')),profile=readJson(read('--profile')),extra=readJson(read('--extra'));
configuraProfilo61(profile,fleet);
protocol.holdoutNetworkBase=fleet===25?78000:78100;
const SHA=s=>createHash('sha256').update(s).digest('hex'),meta={verificato:true,fonte:'regola sintetica configurata per il collaudo',rilevatoIl:'2027-01-10T12:00:00Z'};
assert(Object.values(extra.tariffe).every(x=>Number.isSafeInteger(x)&&x>=0));assert(Object.values(extra.frequenze).every(x=>Number.isFinite(x)&&x>=0&&x<=1));
const imp=p=>import(pathToFileURL(resolve(p)));
const v70=read('--v70'),previous=read('--previous');
const {rete}=await imp(v70+'/tests/piani70.mjs'),{agganci}=await imp(v70+'/intelligenza70-piani.mjs'),{piano72:old}=await imp(previous+'/piano72.mjs'),{creaBase72:oldBase}=await imp(previous+'/base72-54.mjs');
assert.equal(SHA(readFileSync(resolve(previous,'piano72.mjs'))),'3356624ded967f46be3a8efe59c3e0bd9592258782947f317f9feb1014db8dd3');
assert.equal(SHA(readFileSync(resolve(previous,'economia72.mjs'))),'cae8a0749b9404b035381e681acd4a09beed129617b623254e6edf468ff325aa');
const R=await rete(protocol.holdoutNetworkBase+n);freezeTruth(R);R.IA.addestra();
const keys=Object.keys(extra.tariffe).sort(),sum=arr=>arr.reduce((x,y)=>x+y,0);
const regels=keys.map(codice=>({id:'extra-'+codice,codice,cliente:'*',sede:'*',servizio:'*',extraCents:extra.tariffe[codice],...meta}));
function select(S){
 const r=rng(S.seed^0x61e77),T=S.trips.map(t=>({...t,extraDettaglio:{servizi:keys.filter(c=>{
   const sab=c==='sabatoPorto'||c==='sabatoTrasferta';return (!sab||new Date(t.data+'T00:00:00Z').getUTCDay()===6)&&r()<extra.frequenze[c];
 }),...meta}}));
 const states=S.drivers.flatMap(d=>S.days.map(data=>({autista:d.id,data,codice:'sabatoTrasferta',stato:'nessuna',...meta})));
 // Existing offer upper bounds cover only the earlier base fare model.
 // Incomplete bounds must not influence the new economic tie-break.
 return {...S,trips:T,economia:{...S.economia,regoleExtra:regels,statoExtraGiornaliero:states,offerteComplete:false}};
}
function ledger(p,S,args){
 const z=calcolaEconomia72({trips:S.trips,assegnazioni:p.assegnazioni,tariffe:S.economia.tariffe,regoleRotazione:args.economia.regoleRotazione,regoleExtra:regels,statoExtraGiornaliero:S.economia.statoExtraGiornaliero,rotazioni:p.rotazioni,navette:navetteDaPiano72(p.piano),statoNavetta:S.economia.statoNavetta,oggi:S.oggi});
 const daily=new Map();let suppressed=0,unknown=0,knownExtras=0,naive=0;
 const T=new Map(S.trips.map(t=>[t.id,t]));
 for(const r of z.righe){
   if(r.extraCents==null)unknown++;else knownExtras+=r.extraCents;
   for(const v of r.extraVoci??[]){
    if(v.codice==='sabatoTrasferta'){
      const k=JSON.stringify([r.autista,r.data]),q=daily.get(k)??{paid:0,duplicated:0,unknown:0};
      if(v.stato==='programmato'){q.paid++;assert.equal(v.cents,extra.tariffe[v.codice]);}
      if(v.stato==='incluso_giornaliero'){q.duplicated++;assert.equal(v.cents,0);assert(T.get(v.viaggioAccreditato));}
      if(v.cents==null)q.unknown++;daily.set(k,q);
    }
    if(v.stato==='incluso_giornaliero'){suppressed++;naive+=extra.tariffe[v.codice];}
   }
 }
 for(const q of daily.values()){assert(q.paid<=1);if(q.duplicated)assert.equal(q.paid,1);}
 const available=S.drivers.map(d=>({d:d.id,g:giornateUtili72(d,S.days,{disponibilita:S.disponibilita}).utiliPotenziali})).filter(d=>d.g>0);
 const per=new Map(available.map(d=>[d.d,0]));
 for(const r of z.righe){if(per.has(r.autista)){const v=per.get(r.autista);per.set(r.autista,v==null||r.nettoCents==null?null:v+r.nettoCents);}}
 const values=available.map(d=>per.get(d.d)==null?null:per.get(d.d)/d.g),complete=values.every(x=>x!=null);
 const mean=complete?sum(values)/values.length:null;
 return {ledger:z,stats:{total:z.programmatoCents,knownSubtotal:z.programmatoNotoCents,knownExtras,unknownExtraRows:unknown,suppressed,naiveOvercount:naive,paidDays:[...daily.values()].filter(q=>q.paid===1).length,unknownDays:[...daily.values()].filter(q=>q.unknown).length,minimum:complete?Math.min(...values):null,dispersion:complete?Math.sqrt(sum(values.map(v=>(v-mean)**2))/values.length):null}};
}
function run(S,alt=false){
 const flip=m=>m==='unica_stesso_autista'?'unica_anche_autisti_diversi':m==='unica_anche_autisti_diversi'?'unica_stesso_autista':m;
 if(alt)S={...S,modeByClient:Object.fromEntries(Object.entries(S.modeByClient).map(([k,v])=>[k,flip(v)])),economia:{...S.economia,regoleRotazione:S.economia.regoleRotazione.map(r=>({...r,modo:flip(r.modo)}))}};
 const env=makeEnv(S.loc,R.sc.env.tt,agganci(R.IA,{quando:dayIndex(S.oggi)*1440,servizio:S.cfg.serviceDiretto}));
 const args={trips:S.trips,drivers:S.drivers,env,cfg:S.cfg,oggi:S.oggi,esclusioniOperative:S.opEx,tuttiViaggi:[],disponibilita:S.disponibilita,storico:S.storico,statoNumero:S.numero,economia:{...S.economia,rotazioniNote:S.legami},tempoMs:5000,maxTentativi:250,maxVuotoAggiuntivoMin:0,ricercaSnapshotPuro:true};
 let t=performance.now();const B=creaBase72({...args,snapshotPuro:true}).piano,msBase=performance.now()-t,B0=oldBase({...args,snapshotPuro:true}).piano;assert.deepEqual(B,B0);
 t=performance.now();const A=old({...args,pianoBase:B0}),msA=performance.now()-t;t=performance.now();const C=piano72({...args,pianoBase:B,scenariRischio63:profilo,diagnosticaRischio64:true,strategiaRischio64:true,proteggiExtra62:true}),msC=performance.now()-t;t=performance.now();const RISK=piano72({...args,pianoBase:B,scenariRischio63:profilo,diagnosticaRischio64:true,strategiaRischio64:true}),msRisk=performance.now()-t;
 assert(A.ok,A.motivo);assert(C.ok,C.motivo);assert(RISK.ok,RISK.motivo);
 const result={baseParity:true};
 for(const [name,p,ms]of [['control',A,msA],['combined',C,msC],['riskOnly',RISK,msRisk]]){
  const checks=planChecks(p.piano,S,env);assert.equal(checks.hard+checks.engineErrors+checks.partition+checks.container,0);
  const x=ledger(p,S,args);assert.deepEqual(x.ledger,p.economia);
  const o=replay(p.piano,S,R); // replay pay fields excluded: these are base-only.
  const replayStress=profilo.map(q=>{
    const f=1+q.guidaPct/100,g=1+q.servizioPct/100;
    const vero={...R.vero,viaggio:(...a)=>R.vero.viaggio(...a)*f,sosta:(...a)=>R.vero.sosta(...a)*g,porto:(...a)=>R.vero.porto(...a)*g};
    const o=replay(p.piano,S,{...R,vero});
    return {id:q.id,assegnati:o.assegnati,riusciti:o.riusciti,ritardi:o.ritardi,vuotoMin:o.vuotoMin,rotazioniEffettive:o.rotazioniEffettive};
  });
  const risk=valutaRischio63(p.piano,profilo);assert(risk,'stress metric not available');if(name!=='control')assert.deepEqual(p.rischio63,risk);
  const operational={assegnati:o.assegnati,riusciti:o.riusciti,ritardi:o.ritardi,vuotoMin:o.vuotoMin,rotazioniProposte:o.rotazioniProposte,rotazioniEffettive:o.rotazioniEffettive};
  result[name]={...operational,...checks,...x.stats,ms:ms+msBase,attempts:p.tentativi,stress:risk,replayStress,mosseRischio:p.mosseRischio63??0,diagnostica:p.diagnostica64??null,primaRischio:p.primaRischio63??null,plannedEmpty:p.metriche.vuotoMin,plannedLate:p.metriche.ritardi,plannedLateMin:p.metriche.minutiRitardo,plannedPairs:p.metriche.rotazioniProposte,scartiExtra:p.scartiExtra??{},owners:p.assegnazioni,paid:p.economia.righe.flatMap(r=>(r.extraVoci??[]).filter(v=>v.codice==='sabatoTrasferta'&&v.stato==='programmato').map(v=>({id:r.id,driver:r.autista,day:r.data,cents:v.cents})))};
 }
 return result;
}
const rows=[];for(const j of [2,7,10,13,16,19]){
 const S=select(scenario(R,n,j,false));const out={fleet,network:S.network,j,strato:S.strato,requests:S.trips.length,profileInputHash:SHA(JSON.stringify({trips:S.trips,drivers:S.drivers,tariffe:S.economia.tariffe,stato:S.economia.statoExtraGiornaliero,regoleExtra:regels,seed:S.seed})),primary:run(S),alternate:run(S,true)};rows.push(out);
 console.log(JSON.stringify({n,j,strato:S.strato,fleet,requests:out.requests,control:out.primary.control.total,combined:out.primary.combined.total,riskOnly:out.primary.riskOnly.total,suppressed:out.primary.combined.suppressed}));
}
const out=resolve(read('--out'));writeFileSync(out+'.tmp',JSON.stringify({fleet,n,networkBase:protocol.holdoutNetworkBase,profileHash:SHA(readFileSync(read('--profile'))),extraHash:SHA(readFileSync(read('--extra'))),riskProfile:profilo,riskModuleHash:SHA(readFileSync(new URL('../rischio63.mjs',import.meta.url))),rankModuleHash:SHA(readFileSync(new URL('../rischio64.mjs',import.meta.url))),candidateSourceHash:SHA(readFileSync(new URL('../piano72.mjs',import.meta.url))),economiaHash:SHA(readFileSync(new URL('../economia72.mjs',import.meta.url))),extraModuleHash:SHA(readFileSync(new URL('../extra72.mjs',import.meta.url))),rows}));renameSync(out+'.tmp',out);
