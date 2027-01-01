import test from 'node:test';
import assert from 'node:assert/strict';
import {calcolaEconomia72,creaValutatoreEconomia72,fabbisogno72} from '../economia72.mjs';
import {rng,DEFAULTS,makeEnv,normalizeTrip,evaluate} from '../engine.js';
import {piano72} from '../piano72.mjs';
import {verify} from './verify.mjs';
const oggi='2027-01-11',sabato='2027-01-16',meta={verificato:true,fonte:'configurazione di prova',rilevatoIl:'2027-01-10T00:00:00Z'};
const trip=(id,servizi=[],extra={})=>({id,cliente:'UNO',tipo:'diretto',operazione:'scarico',destinazione:'C',ritiro:'N',riconsegna:'N',data:sabato,ora:'08:00',extraDettaglio:{servizi,...meta},...extra});
const rule=(codice,extraCents,extra={})=>({id:codice,cliente:'UNO',sede:'C',servizio:'diretto',codice,extraCents,...meta,...extra});
const rules=[rule('sabatoPorto',5000),rule('sabatoTrasferta',5400),rule('preOrario',1000),rule('adr',1000),rule('pernotto',3000)];
const tarif={id:'t',cliente:'UNO',sede:'C',servizio:'diretto',trasfertaCents:2000,extraCents:0,...meta};
const state=(stato,extra={})=>({codice:'sabatoTrasferta',autista:'D1',data:sabato,stato,...meta,...extra});
const calc=(trips,extra={})=>calcolaEconomia72({trips,assegnazioni:Object.fromEntries(trips.map(t=>[t.id,t.autista??'D1'])),tariffe:[tarif],regoleExtra:rules,navette:[],oggi,...extra});
const row=(p,id)=>p.righe.find(r=>r.id===id);
const voce=(p,id,codice)=>row(p,id).extraVoci.find(v=>v.codice===codice);
const freeze=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.freeze(o);Object.values(o).forEach(freeze);}return o;};

test('sabato: Porto per viaggio, Trasferta una sola volta per autista/giorno',()=>{
  const ts=freeze([trip('b',['sabatoTrasferta','sabatoPorto'],{ora:'12:00'}),trip('a',['sabatoPorto','sabatoTrasferta'],{ora:'07:00'})]);
  const p=calc(ts);assert.equal(p.programmatoCents,19400);assert.equal(row(p,'a').extraCents,10400);assert.equal(row(p,'b').extraCents,5000);
  assert.deepEqual(voce(p,'b','sabatoTrasferta'),{codice:'sabatoTrasferta',stato:'incluso_giornaliero',cents:0,viaggioAccreditato:'a'});
  assert.deepEqual(calc([...ts].reverse()),p);
});
test('2 autisti e 2 date: una indennità per coppia autista/data, non per cliente',()=>{
 const ts=[trip('a',['sabatoTrasferta']),trip('b',['sabatoTrasferta'],{autista:'D2'}),trip('c',['sabatoTrasferta'],{data:'2027-01-23'}),trip('d',['sabatoTrasferta'],{cliente:'DUE',ora:'12:00'})];
 const p=calc(ts,{tariffe:[tarif,{...tarif,id:'t2',cliente:'DUE'}],regoleExtra:[...rules,rule('sabatoTrasferta',5400,{id:'t2',cliente:'DUE'})]});
 assert.equal(p.programmatoCents,24200);assert.equal(p.righe.filter(r=>r.extraCents===5400).length,3);assert.equal(row(p,'d').extraCents,0);
});
test('sabato da solo non genera alcun extra; zero esplicito, duplicati di selezione e giorni feriali',()=>{
 const p=calc([trip('a'),trip('b',['preOrario','preOrario'],{data:'2027-01-12'}),trip('c',['adr'])],{regoleExtra:[rule('preOrario',1000),rule('adr',0)]});
 assert.equal(p.programmatoCents,7000);assert.equal(row(p,'a').extraCents,0);assert.equal(row(p,'b').extraCents,1000);assert.equal(row(p,'c').extraCents,0);
});
test('servizi extra nuovi fuori dal sabato o ritirati non diventano zero',()=>{
 const p=calc([trip('a',['sabatoPorto'],{data:'2027-01-12'}),trip('b',['sabatoTrasferta'],{data:'2027-01-13'}),trip('c',['reefer'])]);
 for(const id of ['a','b','c'])assert.equal(row(p,id).nettoCents,null);
 assert.equal(p.programmatoCents,null);
});
test('tariffe extra specifiche, conflitti, assenza e data di validità non inventano importi',()=>{
 const broad=rule('preOrario',1000,{id:'wild',cliente:'*',sede:'*',servizio:'*'}),precise=rule('preOrario',2000,{id:'p'});
 const ts=[trip('a',['preOrario'])];
 assert.equal(row(calc(ts,{regoleExtra:[broad,precise]}),'a').extraCents,2000);
 assert.equal(row(calc(ts,{regoleExtra:[broad,{...precise,verificato:false}]}),'a').extraCents,null);
 assert.equal(row(calc(ts,{regoleExtra:[precise,{...precise,id:'p2',extraCents:3000}]}),'a').extraCents,null);
 assert.equal(row(calc(ts,{regoleExtra:[{...precise,dal:'2027-02-01'}]}),'a').extraCents,null);
});
test('extra giornaliero con importi diversi o mancanti non sceglie un importo arbitrario',()=>{
 const ts=[trip('a',['sabatoTrasferta']),trip('b',['sabatoTrasferta'],{cliente:'DUE'})];
 const e={tariffe:[tarif,{...tarif,id:'t2',cliente:'DUE'}]};
 for(const extra of [[],[rule('sabatoTrasferta',6000,{id:'d',cliente:'DUE'})]]){
  const p=calc(ts,{...e,regoleExtra:[...rules,...extra]});assert.equal(p.programmatoCents,null);
  assert.equal(row(p,'a').extraCents,null);assert.equal(row(p,'b').extraCents,null);
 }
});
test('congelati immutabili; indennità già contabilizzata o stato ignoto oggi/passato',()=>{
 const frozen=trip('a',['sabatoTrasferta'],{approvato:true,autista:'D1',compensoConfermatoCents:7400}),future=trip('b',['sabatoTrasferta']);
 const p=calc([frozen,future]);assert.equal(row(p,'a').nettoCents,7400);assert.equal(row(p,'b').extraCents,null);
 assert.equal(calc([frozen,future],{statoExtraGiornaliero:[state('contabilizzata')]}).programmatoCents,9400);
 assert.equal(calc([frozen,future],{statoExtraGiornaliero:[state('nessuna')]}).programmatoCents,14800);
 assert.equal(calc([frozen,future],{statoExtraGiornaliero:[state('nessuna'),state('contabilizzata')]}).programmatoCents,null);
 assert.equal(calc([future],{oggi:sabato}).programmatoCents,null);
 assert.equal(calc([future],{oggi:sabato,statoExtraGiornaliero:[state('nessuna')]}).programmatoCents,7400);
 assert.equal(calc([future],{statoExtraGiornaliero:[state('contabilizzata',{verificato:false})]}).programmatoCents,null);
 const recorded=calc([trip('c',['sabatoTrasferta'],{esec:'completato',autista:'D1',compensoConfermatoCents:9876})],{tariffe:[],regoleExtra:[]});
 assert.equal(row(recorded,'c').nettoCents,9876);assert.equal(row(recorded,'c').extraVoci,undefined);assert.equal(recorded.programmatoCents,0);
});
test('aggregato legacy non si somma al dettaglio, neppure sulla stessa giornata; selezione ignota',()=>{
 const a=trip('a',['sabatoTrasferta']),b=trip('b',[],{cliente:'DUE'});delete b.extraDettaglio;
 let p=calc([a],{tariffe:[{...tarif,extraCents:1000}]});assert.equal(p.programmatoCents,null);
 p=calc([a,b],{tariffe:[tarif,{...tarif,id:'b',cliente:'DUE',extraCents:5400}]});assert.equal(row(p,'b').extraCents,5400);assert.equal(row(p,'a').extraCents,null);
 p=calc([a,trip('b',[],{extraDettaglio:{servizi:[],verificato:false}})]);assert.equal(p.programmatoCents,null);assert.equal(row(p,'a').extraCents,null);
 const legacy=calc([b],{tariffe:[{...tarif,id:'b',cliente:'DUE',extraCents:300}]});assert.equal(legacy.programmatoCents,2300);assert.equal(row(legacy,'b').extraVoci,undefined);
});
test('regola giornaliera già pagata non dipende dalla tariffa odierna',()=>{
 const p=calc([trip('a',['sabatoTrasferta'])],{regoleExtra:[],statoExtraGiornaliero:[state('contabilizzata')]});
 assert.equal(p.programmatoCents,2000);assert.equal(voce(p,'a','sabatoTrasferta').stato,'gia_contabilizzato');
});
test('riepilogo mensile e giornaliero usano il totale extra deduplicato',()=>{
 const p=calc([trip('a',['sabatoTrasferta','sabatoPorto']),trip('b',['sabatoTrasferta'],{ora:'10:00'})]);
 const f=fabbisogno72({driver:{id:'D1'},oggi,righe:p.righe,calendario:[sabato],calendarioCompleto:true});
 assert.equal(f.programmatoCents,14400);assert.equal(f.sabatiProgrammatoCents,14400);assert.equal(f.giornaliere[0].programmatoCents,14400);
});
test('calcolo diretto e memoizzato: 200 casi sintetici con oracle giornaliero indipendente',()=>{
 const r=rng(76101),cached=creaValutatoreEconomia72([tarif],[]);
 for(let n=0;n<200;n++){
  const ts=Array.from({length:3+Math.floor(r()*22)},(_,i)=>trip('t'+i,Object.keys({sabatoPorto:1,sabatoTrasferta:1,adr:1,preOrario:1,pernotto:1}).filter(()=>r()<.4),{data:r()<.5?sabato:'2027-01-23',autista:'D'+(1+Math.floor(r()*4)),ora:String(7+i%12).padStart(2,'0')+':00'}));
  const args={trips:ts,assegnazioni:Object.fromEntries(ts.map(t=>[t.id,t.autista])),tariffe:[tarif],regoleExtra:rules,navette:[],oggi};
  const p=calcolaEconomia72(args);assert.deepEqual(cached(args),p);
  const daily=new Set(),per={sabatoPorto:5000,adr:1000,preOrario:1000,pernotto:3000};let expected=0;
  for(const t of ts){expected+=2000;for(const c of new Set(t.extraDettaglio.servizi)){if(c==='sabatoTrasferta')daily.add(t.autista+'|'+t.data);else expected+=per[c];}}
  expected+=daily.size*5400;assert.equal(p.programmatoCents,expected);
  assert.equal(p.righe.filter(x=>x.extraVoci.some(v=>v.codice==='sabatoTrasferta'&&v.stato==='programmato')).length,daily.size);
 }
});
test('motore integrato: ricalcolo dopo assegnazioni, stesso risultato finale non memoizzato',()=>{
 const cfg={...DEFAULTS,portService:0},ids=['N','C','B'],env=makeEnv(ids.map(id=>({id,nome:id,tipo:id==='C'?'cliente':id==='N'?'porto':'deposito',orari:{'*':[[0,1440]]}})),Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,a===b?0:20]))])));
 const drivers=[1,2].map(n=>({id:'D'+n,base:'B',formati:['40'],compagnie:['MSC'],semirimorchio:false}));
 const ts=[trip('a',['sabatoTrasferta','sabatoPorto'],{ora:'07:00'}),trip('b',['sabatoTrasferta'],{ora:'13:00'})].map(t=>({...t,formato:'40',compagnia:'MSC',valore:20}));
 const args={trips:ts,drivers,env,cfg,oggi,economia:{tariffe:[tarif],regoleExtra:rules,statoExtraGiornaliero:[]},maxTentativi:80};
 const o=piano72(args);assert.equal(o.ok,true,o.motivo);assert.deepEqual(verify(o.piano,ts,env),[]);assert.equal(o.metriche.assegnati,2);
 const map=new Map(o.economia.righe.map(r=>[r.autista,0]));for(const r of o.economia.righe){const v=r.extraVoci.find(v=>v.codice==='sabatoTrasferta');if(v?.stato==='programmato')map.set(r.autista,map.get(r.autista)+1);}
 assert.ok([...map.values()].every(n=>n<=1));assert.equal(o.metriche.nettoCents,4000+5000+map.size*5400);
 assert.equal(o.economia.programmatoCents,o.metriche.nettoCents);
});
