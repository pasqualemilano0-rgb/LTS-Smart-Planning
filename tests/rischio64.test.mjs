import test from 'node:test';
import assert from 'node:assert/strict';
import {creaOrdinatore64,confrontaRischio64} from '../rischio64.mjs';
import {piano72} from '../piano72.mjs';
import {DEFAULTS,makeEnv,evaluate,normalizeTrip} from '../engine.js';
import {verify} from './verify.mjs';
const sites=['B1','B2','N1','N2','C'],cfg={...DEFAULTS,tolerance:10,portService:0};
const tt=Object.fromEntries(sites.map(a=>[a,Object.fromEntries(sites.map(b=>[b,a===b?0:20]))]));
Object.assign(tt.B1,{N1:100,N2:55});Object.assign(tt.B2,{N1:55,N2:10});
const env=makeEnv(sites.map(id=>({id,nome:id,tipo:id==='C'?'cliente':id.startsWith('N')?'porto':'deposito',orari:{'*':[[0,1440]]}})),tt);
const drivers=[1,2].map(n=>({id:'D'+n,base:'B'+n,formati:['40'],compagnie:['MSC'],semirimorchio:false}));
const trips=[1,2].map(n=>({id:'t'+n,cliente:'UNO',tipo:'diretto',operazione:'scarico',destinazione:'C',ritiro:'N'+n,riconsegna:'N'+n,data:'2027-01-12',ora:'08:00',formato:'40',compagnia:'MSC',valore:20}));
const pianoBase={cfg,byDriver:drivers.map((driver,i)=>{const ts=[normalizeTrip(trips[i])];return {driver,trips:ts,ev:evaluate(driver,ts,env,cfg)};}),unassigned:[]};
const scenari=[{id:'traffico',fonte:'stress sintetico',guidaPct:15,servizioPct:10}];
const meta={verificato:true,fonte:'prova',rilevatoIl:'2027-01-10T00:00:00Z'};
const args={trips,drivers,env,cfg,pianoBase,oggi:'2027-01-11',economia:{tariffe:[{id:'t',cliente:'UNO',sede:'C',servizio:'diretto',trasfertaCents:2000,extraCents:0,...meta}]},maxTentativi:100,scenariRischio63:scenari};
const swap={from:'D1',to:'D2',u:['t1'],v:['t2'],conflicts:0,rank:5},move={...swap,v:[]};
const saldi=new Map(drivers.map(d=>[d.id,{id:d.id,giorni:1,media:2000}]));
const rows=trips.map(t=>({id:t.id,nettoCents:2000}));
test('ranking: lo scambio a parità di importi precede lo spostamento che squilibra',()=>{
 const rank=creaOrdinatore64({piano:pianoBase,righe:rows,saldi,tt,scenari});
 const a=rank(swap),b=rank(move);
 assert.equal(a.economiaStimata,0);assert.equal(b.economiaStimata,1);assert.equal(a.eliminatiStimati,1);assert.equal(a.vuotoStimato,0);assert(confrontaRischio64(a,b)<0);
 assert.deepEqual(rank(swap),a);
});
test('incognito: non trasforma importo mancante o percorrenza mancante in vantaggio',()=>{
 const rank=creaOrdinatore64({piano:pianoBase,righe:[{id:'t1',nettoCents:null},rows[1]],saldi,tt:{},scenari});
 const a=rank(swap);assert.equal(a.economiaStimata,2);assert.equal(a.stimaNota,false);assert.equal(a.vuotoStimato,Infinity);
});
test('integrazione: ranking selettivo ristima il rischio e conserva totale, vuoto, vincoli e compensi',()=>{
 const plain=piano72({...args,scenariRischio63:undefined}),r=piano72({...args,strategiaRischio64:true,diagnosticaRischio64:true});
 assert(plain.ok&&r.ok);assert.deepEqual(verify(r.piano,trips,env),[]);assert.equal(r.assegnazioni.t1,'D2');assert.equal(r.metriche.vuotoMin,plain.metriche.vuotoMin);assert.equal(r.metriche.nettoCents,plain.metriche.nettoCents);assert.equal(r.rischio63.scenari[0].ritiriARischio,0);
 assert.equal(r.diagnostica64.mosse,1);assert(r.diagnostica64.trials<=30);assert(r.tentativi<=100);
});
test('incarico confermato, budget zero e modalità predefinita preservati',()=>{
 const a=piano72({...args,confermati:{t1:'D1'},strategiaRischio64:true,diagnosticaRischio64:true});assert(a.ok);assert.equal(a.assegnazioni.t1,'D1');
 const b=piano72({...args,maxTentativi:0,strategiaRischio64:true,diagnosticaRischio64:true});assert(b.ok);assert.equal(b.assegnazioni.t1,'D1');assert.equal(b.diagnostica64.trials,0);
 const old=piano72({...args,scenariRischio63:undefined});assert.equal(old.rischio63,undefined);assert.equal(old.diagnostica64,undefined);
});
