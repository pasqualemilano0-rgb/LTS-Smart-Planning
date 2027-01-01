import test from 'node:test';
import assert from 'node:assert/strict';
import {configuraRischio63,valutaRischio63,miglioraRischio63} from '../rischio63.mjs';
import {piano72} from '../piano72.mjs';
import {DEFAULTS,makeEnv,evaluate,normalizeTrip} from '../engine.js';
import {verify} from './verify.mjs';
const profilo=configuraRischio63([{id:'stress',fonte:'ipotesi sintetica',guidaPct:20,servizioPct:10}]);
const cfg={...DEFAULTS,tolerance:10,breakMin:45,dailyRest:660};
const seg=(k,from,to)=>({k,from,to});
const pickup=(id,start,end)=>({id,start,begin:start,end});
const fake=(seg,per)=>({cfg,byDriver:[{driver:{id:'D1'},ev:{seg,per}}]});
test('ipotesi esplicite: assenti, non valide, duplicate e fuori scala',()=>{
 assert.equal(configuraRischio63(null),null);
 for(const x of [[],[{}],[{...profilo[0],guidaPct:-1}],[{...profilo[0],servizioPct:NaN}],[profilo[0],profilo[0]]])assert.throws(()=>configuraRischio63(x));
 assert(Object.isFrozen(profilo));assert(Object.isFrozen(profilo[0]));
});
test('attesa recuperabile assorbe il ritardo, nessun minuto inventato',()=>{
 const p=fake([seg('guida-vuoto',430,480),seg('servizio',480,580),seg('attesa',580,610),seg('servizio',610,640)],[pickup('a',480,580),pickup('b',610,640)]);
 const x=valutaRischio63(p,profilo);assert.equal(x.scenari[0].ritiriARischio,0);assert.equal(x.scenari[0].minutiEccedenza,0);
 const q=fake([seg('guida-vuoto',430,480),seg('servizio',480,580),seg('attesa',580,585),seg('servizio',585,640)],[pickup('a',480,580),pickup('b',585,640)]);
 const y=valutaRischio63(q,profilo);assert.deepEqual(y.scenari[0].righe,[{id:'b',autista:'D1',minuti:5}]);assert(miglioraRischio63(x,y));assert(!miglioraRischio63(y,x));
});
test('pausa obbligatoria e riposo obbligatorio non sono margine disponibile',()=>{
 const p=fake([seg('guida-vuoto',430,480),seg('servizio',480,680),seg('pausa',680,725),seg('servizio',725,825)],[pickup('a',480,680),pickup('b',725,825)]);
 assert.equal(valutaRischio63(p,profilo).scenari[0].minutiEccedenza,20);
 const q=fake([seg('guida-vuoto',430,480),seg('servizio',480,680),seg('servizio',1340,1400)],[pickup('a',480,680),pickup('b',1340,1400)]);
 assert.equal(valutaRischio63(q,profilo).scenari[0].minutiEccedenza,20);
 const z=fake([seg('guida-vuoto',430,480),seg('servizio',480,680),seg('servizio',1380,1400)],[pickup('a',480,680),pickup('b',1380,1400)]);
 assert.equal(valutaRischio63(z,profilo).scenari[0].minutiEccedenza,0);
});
test('timeline non verificabile: non equivale a zero rischio',()=>{
 const p=fake([seg('guida-vuoto',430,500)],[pickup('a',480,580)]);
 assert.equal(valutaRischio63(p,profilo),null);assert.equal(miglioraRischio63(null,null),false);
});
test('nessun trasferimento di rischio tra scenari, né compensazione con un massimo peggiore',()=>{
 const b={scenari:[{id:'x',ritiriARischio:2,minutiEccedenza:16,massimoMin:8,righe:[{id:'a',minuti:8},{id:'b',minuti:8}]},{id:'y',ritiriARischio:1,minutiEccedenza:2,massimoMin:2,righe:[{id:'a',minuti:2}]}]};
 const a=structuredClone(b);a.scenari[0].ritiriARischio=1;a.scenari[0].minutiEccedenza=9;a.scenari[0].massimoMin=9;assert(!miglioraRischio63(a,b));
 a.scenari[0].minutiEccedenza=8;a.scenari[0].massimoMin=8;a.scenari[0].righe=[{id:'a',minuti:8}];a.scenari[1].minutiEccedenza=3;assert(!miglioraRischio63(a,b));a.scenari[1].minutiEccedenza=2;assert(miglioraRischio63(a,b));assert(!miglioraRischio63(b,b));const transfer=structuredClone(a);transfer.scenari[0].righe=[{id:'c',minuti:8}];assert(!miglioraRischio63(transfer,b));
});
test('integrazione: stessi viaggi, compensi e vuoto; scambio elimina il rischio di un ritiro',()=>{
 const sites=['B1','B2','N1','N2','C'],c={...cfg,portService:0};
 const tt=Object.fromEntries(sites.map(a=>[a,Object.fromEntries(sites.map(b=>[b,a===b?0:20]))]));
 Object.assign(tt.B1,{N1:100,N2:55});Object.assign(tt.B2,{N1:55,N2:10});
 const env=makeEnv(sites.map(id=>({id,nome:id,tipo:id==='C'?'cliente':id.startsWith('N')?'porto':'deposito',orari:{'*':[[0,1440]]}})),tt);
 const drivers=[1,2].map(n=>({id:'D'+n,base:'B'+n,formati:['40'],compagnie:['MSC'],semirimorchio:false}));
 const meta={verificato:true,fonte:'prova',rilevatoIl:'2027-01-10T00:00:00Z'};
 const trips=[1,2].map(n=>({id:'t'+n,cliente:'UNO',tipo:'diretto',operazione:'scarico',destinazione:'C',ritiro:'N'+n,riconsegna:'N'+n,data:'2027-01-12',ora:'08:00',formato:'40',compagnia:'MSC',valore:20}));
 const pianoBase={cfg:c,byDriver:drivers.map((driver,i)=>{const ts=[normalizeTrip(trips[i])];return {driver,trips:ts,ev:evaluate(driver,ts,env,c)};}),unassigned:[]};
 const args={trips,drivers,env,cfg:c,pianoBase,oggi:'2027-01-11',economia:{tariffe:[{id:'t',cliente:'UNO',sede:'C',servizio:'diretto',trasfertaCents:2000,extraCents:0,...meta}]},maxTentativi:100};
 const stress=[{id:'traffico',fonte:'stress sintetico',guidaPct:15,servizioPct:10}];
 const a=piano72(args),b=piano72({...args,scenariRischio63:stress});
 assert(a.ok&&b.ok);assert.deepEqual(verify(b.piano,trips,env),[]);assert.equal(a.metriche.vuotoMin,b.metriche.vuotoMin);assert.equal(a.metriche.nettoCents,b.metriche.nettoCents);assert.equal(b.metriche.assegnati,2);
 assert.equal(a.assegnazioni.t1,'D1');assert.equal(b.assegnazioni.t1,'D2');assert.equal(b.mosseRischio63,1);
 assert.equal(b.primaRischio63.scenari[0].ritiriARischio,1);assert.equal(b.rischio63.scenari[0].ritiriARischio,0);
 const lock=piano72({...args,confermati:{t1:'D1'},scenariRischio63:stress});assert(lock.ok);assert.equal(lock.assegnazioni.t1,'D1');
 const zero=piano72({...args,maxTentativi:0,scenariRischio63:stress});assert(zero.ok);assert.equal(zero.assegnazioni.t1,'D1');assert.equal(zero.mosseRischio63,0);
});
