/** Dati interamente sintetici; ripetibile, senza accessi alla produzione.
 * node tests/benchmark-porto73.mjs 100 /tmp/porto73-benchmark.json */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {DEFAULTS,makeEnv,evaluate,normalizeTrip,rng} from '../engine.js';
import {piano72} from '../piano72.mjs';
import {guardiaPorto73} from '../porto73.mjs';
import {verify} from './verify.mjs';
const N=Number(process.argv[2]??100),outFile=process.argv[3]??'/tmp/porto73-benchmark.json',seed0=Number(process.argv[4]??73100);
if(!Number.isSafeInteger(N)||N<1||N>1000||!Number.isSafeInteger(seed0))throw Error('Numero scenari non valido');
const oggi='2027-01-11',data='2027-01-12',meta={verificato:true,fonte:'fixture sintetica',rilevatoIl:'2027-01-11T08:00:00Z'},cfg={...DEFAULTS,portService:10,navettaValue:0};
const ids=['B','N','S','C1','C2','C3','C4'],positions={B:[0,0],N:[6,0],S:[32,0],C1:[9,10],C2:[24,12],C3:[-12,9],C4:[15,20]};
const env0=seed=>{const rnd=rng(seed),tt=Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,a===b?0:Math.round(10+Math.hypot(positions[a][0]-positions[b][0],positions[a][1]-positions[b][1])*(.9+.2*rnd()))]))]));return makeEnv(ids.map(id=>({id,nome:id,tipo:id==='B'?'deposito':id.startsWith('C')?'cliente':'porto',porto:['N','S'].includes(id)?id:null,orari:{'*':[[0,1440]]}})),tt,{dwell:t=>({min:t.mag64?10:t.destinazione==='C4'?240:40})});};
const T0=(id,ora,alt={})=>({id,cliente:'C1',tipo:'diretto',operazione:'scarico',ritiro:'N',destinazione:'C1',riconsegna:'B',data,ora,compagnia:'MSC',formato:'40',valore:20,...alt});
const makeLP=(id,ora,port,pos,b)=>({...T0(id,ora),cliente:'PIAZZALE',recupero:true,operazione:'carico',ritiro:'B',destinazione:port,riconsegna:port,mag64:{tipo:'porto',ciclo:'CICLO'+id,magazzino:'B'},servizio:'Lavorato Porto',container:'TEST'+id,booking:'BOOK'+pos,valore:null,accettazione:{apertura:data+'T06:00',cutoff:data+'T'+(b==='M'?'11:50':'17:50')},pos,band:b});
const proof=t=>({viaggio:t.id,container:t.container,ciclo:t.mag64.ciclo,magazzino:t.ritiro,terminal:t.destinazione,booking:t.booking,data,fascia:t.band,posizione:t.pos,presente:true,depositoCompletato:true,accettazione:'accettato',fonteAccettazione:'Porti LTS',cutoff:t.accettazione.cutoff,apertura:t.accettazione.apertura,...meta});
const rates=['C1','C2','C3','C4'].map((x,i)=>({id:x,cliente:x,sede:x,servizio:'diretto',trasfertaCents:[1000,2000,3000,2500][i],extraCents:0,...meta}));
const rows=[];
for(let i=0;i<N;i++){
 const seed=seed0+i,rnd=rng(seed),env=env0(seed),n=1+i%4,drivers=Array.from({length:25},(_,j)=>({id:'D'+String(j+1).padStart(2,'0'),nome:'Sintetico',base:'B',formati:['40'],compagnie:['MSC'],semirimorchio:false}));
 const lists=new Map(drivers.map(d=>[d.id,[]])),trips=[];
 const add=(d,ts)=>{const a=[...lists.get(d.id),...ts].map(normalizeTrip).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));if(!evaluate(d,a,env,cfg).ok)return false;lists.set(d.id,a);trips.push(...ts);return true;};
 for(let j=0;j<n;j++){const port=j%2?'S':'N',p='POS'+j,ts=[makeLP('L'+j+'a','07:00',port,p,'M'),makeLP('L'+j+'b','09:15',port,p,'M'),makeLP('L'+j+'c','13:00',port,p,'P'),makeLP('L'+j+'d','15:15',port,p,'P')];assert.ok(add(drivers[j],ts),'fixture porto');}
 for(let j=n;j<25;j++){if(rnd()<.10)continue;const port=rnd()<.5?'N':'S',c='C'+(1+Math.floor(rnd()*4)),band=rnd()<.5?'M':'P';const t=T0('V'+j,band==='M'?'07:00':'13:00',{cliente:c,destinazione:c,ritiro:port});assert.ok(add(drivers[j],[t]));
   if(rnd()<.35&&c!=='C4'){const z='C'+(1+Math.floor(rnd()*3));add(drivers[j],[T0('W'+j,band==='M'?'13:00':'07:00',{cliente:z,destinazione:z,ritiro:port})]);}
 }
 const pianoBase={cfg,byDriver:drivers.map(driver=>{const ts=lists.get(driver.id);return {driver,trips:ts,ev:evaluate(driver,ts,env,cfg)};}),unassigned:[]};
 const porto73={attivo:true,modalita:'simulazione',importoFasciaCents:1500,fasce:{M:{da:'06:00',a:'12:00'},P:{da:'12:00',a:'18:00'}},attestazioni:trips.filter(t=>t.mag64).map(proof),scenariRischio:[{id:'traffico',fonte:'ipotesi',guidaPct:15,servizioPct:10},{id:'scarico',fonte:'ipotesi',guidaPct:5,servizioPct:25}],...meta};
 const arg={trips,drivers,env,cfg,oggi,pianoBase,economia:{tariffe:rates,porto73},maxTentativi:40,tempoMs:1000};
 const start=performance.now(),p=piano72(arg),ms=performance.now()-start;
 assert.equal(p.ok,true,p.motivo+':'+p.dettaglio);assert.equal(p.errore,null);assert.ok(Number.isSafeInteger(p.metriche.nettoCents)&&Number.isSafeInteger(p.base.metriche.nettoCents));assert.deepEqual(verify(p.piano,trips,env),[]);assert.equal(p.piano.kpi.assigned,trips.length);assert.equal(p.porto73.posizioni.length,n*2);assert.equal(p.economia.righe.filter(r=>r.portoCents!=null).reduce((a,r)=>a+r.portoCents,0),n*3000);
 assert.equal(guardiaPorto73(p.porto73,p.base.porto73),null);assert.ok(p.metriche.vuotoMin<=p.base.metriche.vuotoMin);assert.ok(p.metriche.nettoCents>=p.base.metriche.nettoCents);
 rows.push({seed,posizioni:n,viaggi:trips.length,assegnati:p.piano.kpi.assigned,lp:4*n,ms,baseMiste:p.base.porto73.miste,miste:p.porto73.miste,primaVuoto:p.base.metriche.vuotoMin,vuoto:p.metriche.vuotoMin,primaCents:p.base.metriche.nettoCents,cents:p.metriche.nettoCents,primaMin:p.base.metriche.minimoGiornoCents,min:p.metriche.minimoGiornoCents,mossePorto73:p.mossePorto73,scarti:p.scartiPorto73,tentativi:p.tentativi});
}
fs.writeFileSync(outFile,JSON.stringify(rows,null,2));const sum=k=>rows.reduce((n,r)=>n+(r[k]??0),0),q=rows.map(r=>r.ms).sort((a,b)=>a-b);
console.log(JSON.stringify({scenari:N,autisti:25,verificati:sum('viaggi'),assegnati:sum('assegnati'),porto:sum('lp'),mistePrima:sum('baseMiste'),miste:sum('miste'),vuotoPrima:sum('primaVuoto'),vuoto:sum('vuoto'),centsPrima:sum('primaCents'),cents:sum('cents'),mossePorto:sum('mossePorto73'),scenariMisti:rows.filter(r=>r.miste>r.baseMiste).length,p95Ms:q[Math.ceil(.95*q.length)-1]},null,2));
