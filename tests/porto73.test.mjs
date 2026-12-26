import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULTS,makeEnv,evaluate,normalizeTrip,dayIndex,rng} from '../engine.js';
import {piano72} from '../piano72.mjs';
import {configuraPorto73,analizzaPorto73,guardiaPorto73} from '../porto73.mjs';
import {calcolaEconomia72,fabbisogno72} from '../economia72.mjs';
import {verify} from './verify.mjs';
const oggi='2027-01-11',data='2027-01-12';
const meta={verificato:true,fonte:'titolare sintetico',rilevatoIl:'2027-01-11T08:00:00Z'};
const cfg={...DEFAULTS,portService:10,navettaValue:0};
const ids=['B','N','S','C'];const env=makeEnv(ids.map(id=>({id,nome:id,tipo:id==='B'?'deposito':id==='C'?'cliente':'porto',porto:['N','S'].includes(id)?id:null,orari:{'*':[[0,1440]]}})),Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,a===b?0:15]))])),{dwell:t=>({min:t.mag64?10:60})});
const D=(n=3)=>Array.from({length:n},(_,i)=>({id:'D'+(i+1),nome:'Autista sintetico',base:'B',formati:['40'],compagnie:['MSC'],semirimorchio:false}));
const LP=(id,ora,alt={})=>({id,uid:'U'+id,cliente:'PIAZZALE',tipo:'diretto',recupero:true,operazione:'carico',ritiro:'B',destinazione:'N',riconsegna:'N',mag64:{tipo:'porto',ciclo:'CICLO'+id,magazzino:'B'},servizio:'Lavorato Porto',container:'TEST'+id,booking:'BOOK',accettazione:{apertura:data+'T06:00',cutoff:data+'T18:00'},data,ora,compagnia:'MSC',formato:'40',valore:null,...alt});
const V=(id,ora,alt={})=>({id,cliente:'UNO',tipo:'diretto',operazione:'scarico',ritiro:'N',destinazione:'C',riconsegna:'B',data,ora,compagnia:'MSC',formato:'40',valore:20,...alt});
const rate={id:'normale',cliente:'UNO',sede:'C',servizio:'diretto',trasfertaCents:2000,extraCents:0,...meta};
const proof=(t,e={})=>({viaggio:t.id,container:t.container,ciclo:t.mag64.ciclo,magazzino:t.ritiro,terminal:t.destinazione,booking:t.booking,data:t.data,fascia:t.ora<'12:00'?'M':'P',posizione:'POS1',presente:true,depositoCompletato:true,accettazione:'accettato',fonteAccettazione:'Porti LTS',cutoff:t.accettazione?.cutoff,apertura:t.accettazione?.apertura??null,...meta,...e});
const PC=(trips,alt={})=>({attivo:true,modalita:'simulazione',importoFasciaCents:1500,fasce:{M:{da:'06:00',a:'12:00'},P:{da:'12:00',a:'18:00'}},attestazioni:trips.filter(t=>t.mag64).map(t=>proof(t)),scenariRischio:[{id:'stress',fonte:'ipotesi',guidaPct:15,servizioPct:20}],...meta,...alt});
const base=(trips,asg,drivers=D())=>({cfg,byDriver:drivers.map(driver=>{const ts=trips.filter(t=>asg[t.id]===driver.id).map(normalizeTrip).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));return {driver,trips:ts,ev:evaluate(driver,ts,env,cfg)};}),unassigned:trips.filter(t=>!asg[t.id]).map(t=>({id:t.id,code:'CAPACITA',reason:'non assegnato'}))});
const args=(trips,asg,alt={})=>{const drivers=alt.drivers??D();return {trips,drivers,env,cfg,oggi,pianoBase:base(trips,asg,drivers),maxTentativi:0,economia:{tariffe:[rate],porto73:PC(trips)},...alt};};
const calc=(trips,asg,alt={})=>piano72(args(trips,asg,alt));
const valid=(r,T)=>{assert.equal(r.ok,true,r.motivo+':'+r.dettaglio);assert.deepEqual(verify(r.piano,T,env),[]);assert.equal(r.piano.kpi.assigned+r.piano.kpi.unassigned,T.length);};
const row=(r,id)=>r.economia.righe.find(x=>x.id===id);
const total=r=>r.economia.programmatoCents;

test('regime spento: legacy identico, nessuna nuova chiave, tariffa ignota conservata',()=>{
 const t=[LP('a','07:00')],a=args(t,{a:'D1'},{economia:{tariffe:[]}});
 const x=piano72(a),y=piano72({...a,economia:{...a.economia,porto73:{attivo:false}}});valid(x,t);valid(y,t);assert.deepEqual(x.economia,y.economia);assert.equal(Object.hasOwn(y,'porto73'),false);assert.equal(total(y),null);
});
test('quattro consegne due fasce, 30 euro non 60, lordo trasferte zero',()=>{
 const t=[LP('a','07:00'),LP('b','09:00'),LP('c','13:00'),LP('d','15:00')],asg=Object.fromEntries(t.map(x=>[x.id,'D1']));
 const r=calc(t,asg);valid(r,t);assert.equal(total(r),3000);assert.deepEqual(r.economia.righe.map(x=>x.portoCents),[1500,0,1500,0]);assert.equal(r.economia.nettoTrasferteBozzeCents,0);assert.equal(r.porto73.giornate[0].modo,'giornata_intera');assert.equal(r.porto73.posizioni.length,2);
});
test('mattina porto e pomeriggio viaggio; mattina viaggio e pomeriggio porto €35 ciascuno',()=>{
 const t=[LP('a','07:00'),LP('b','09:00'),V('v','13:00'),V('w','07:00'),LP('c','14:00'),LP('d','16:00')];
 const r=calc(t,{a:'D1',b:'D1',v:'D1',w:'D2',c:'D2',d:'D2'});valid(r,t);assert.equal(total(r),7000);
 assert.equal(r.porto73.miste,2);assert.equal(row(r,'v').trasfertaCents,2000);assert.equal(row(r,'w').trasfertaCents,2000);assert.equal(row(r,'b').portoCents,0);assert.equal(row(r,'d').portoCents,0);assert.equal(r.economia.nettoTrasferteBozzeCents,4000);
 assert.equal(r.fabbisogni.find(x=>x.autista==='D1').programmatoCents,3500);
});
test('sabato non genera extra automaticamente, extra esplicito ordinario deduplicato',()=>{
 const sab='2027-01-16',t=[LP('a','07:00',{data:sab,accettazione:{apertura:sab+'T06:00',cutoff:sab+'T18:00'}}),V('v','13:00',{data:sab,extraDettaglio:{...meta,servizi:['sabatoTrasferta']}}),V('w','16:00',{data:sab,extraDettaglio:{...meta,servizi:['sabatoTrasferta']}})];
 const r=calc(t,{a:'D1',v:'D1',w:'D1'},{economia:{tariffe:[rate],porto73:PC(t),regoleExtra:[{...rate,id:'extra',codice:'sabatoTrasferta',extraCents:5400}]}});
 valid(r,t);assert.equal(total(r),10900);assert.equal(row(r,'a').extraCents,0);assert.equal(row(r,'v').extraCents+row(r,'w').extraCents,5400);assert.equal(r.fabbisogni.find(x=>x.autista==='D1').sabatiProgrammatoCents,10900);
});
test('nessuna doppia contabilizzazione su oggi; stato esplicito necessario',()=>{
 const t=[LP('a','07:00'),LP('b','09:00')],asg={a:'D1',b:'D1'};
 const r=calc(t,asg,{oggi:data});valid(r,t);assert.equal(total(r),null);assert.equal(row(r,'a').portoCents,null);
 for(const [stato,amount]of [['nessuna',1500],['contabilizzata',0]]){
   const o=calc(t,asg,{oggi:data,economia:{tariffe:[rate],porto73:PC(t,{statoFasce:[{...meta,autista:'D1',data,fascia:'M',stato}]})}});valid(o,t);assert.equal(total(o),amount);
 }
});
test('congelato opaco: 30 registrati non ricalcolati e altra fascia incerta',()=>{
 const t=[LP('a','07:00',{approvato:true,autista:'D1',valore:30}),LP('b','09:00')],r=calc(t,{a:'D1',b:'D1'});valid(r,t);assert.equal(row(r,'a').registratoCents,3000);assert.equal(row(r,'a').nettoCents,3000);assert.equal(row(r,'b').portoCents,null);assert.equal(total(r),null);
});
test('valore legacy e extra LP non selezionabili automaticamente',()=>{
 const t=[LP('a','07:00',{valore:20}),LP('b','13:00',{extraDettaglio:{...meta,servizi:['sabatoPorto']}})],r=calc(t,{a:'D1',b:'D1'});valid(r,t);assert.equal(total(r),null);assert.equal(row(r,'a').portoCents,null);assert.equal(row(r,'b').extraCents,null);assert.equal(t[0].valore,20);
});
test('solo etichetta, prova mancante o cutoff discordante non accreditano né pianificano',()=>{
 const t=[LP('a','07:00'),LP('b','09:00',{mag64:undefined}),LP('c','13:00')],c=PC(t,{attestazioni:[proof(t[0],{cutoff:data+'T17:00'})]});
 const r=calc(t,{a:'D1',b:'D1',c:'D1'},{economia:{tariffe:[rate],porto73:c}});valid(r,t);assert.equal(r.piano.kpi.assigned,0);assert.ok(r.piano.unassigned.every(u=>u.code==='PORTO_FONTE_O_CUTOFF_DA_VERIFICARE73'));
});
test('container duplicato: nessuna doppia consegna neppure con cicli diversi',()=>{
 const t=[LP('a','07:00'),LP('b','09:00',{container:'TESTa'})],r=calc(t,{a:'D1',b:'D1'});valid(r,t);assert.equal(r.piano.kpi.assigned,0);assert.ok(r.piano.unassigned.every(u=>u.code==='CONTAINER_PORTO_DUPLICATO73'));
});
test('slot inizialmente spezzato viene ricomposto per intero senza doppio compenso',()=>{
 const t=[LP('a','07:00'),LP('b','09:00')],r=calc(t,{a:'D1',b:'D2'});valid(r,t);assert.equal(r.baseRiparata,true);assert.equal(r.assegnazioni.a,r.assegnazioni.b);assert.equal(total(r),1500);
});
test('restrizioni di fascia: nessuna sovrapposizione con ordinario, né ritiri lunghi che attraversano mezzogiorno',()=>{
 const t=[LP('a','07:00'),V('v','10:00'),LP('p','13:00')],r=calc(t,{a:'D1',v:'D1',p:'D2'});valid(r,t);assert.ok(r.assegnazioni.a!==r.assegnazioni.v);
 if(r.assegnazioni.p===r.assegnazioni.v){const g=r.piano.byDriver.find(g=>g.driver.id===r.assegnazioni.v);assert.ok(g.ev.per.find(v=>v.id==='v').end<=dayIndex(data)*1440+720);}
});
test('assenza e blocchi rispettati, slot bloccato non aggirato',()=>{
 const t=[LP('a','07:00',{approvato:true,autista:'D1'})],drivers=D().map(d=>d.id==='D1'?{...d,indisponibile:[data]}:d),r=calc(t,{a:'D1'},{drivers});assert.equal(r.ok,false);assert.equal(r.piano,null);
});
test('configurazione senza soglia, sovrapposta o non sperimentale rifiutata',()=>{
 assert.throws(()=>configuraPorto73({...PC([]),fasce:{M:{da:'06:00',a:'13:00'},P:{da:'12:00',a:'18:00'}}}),/sovrapposte/);
 assert.throws(()=>configuraPorto73({...PC([]),modalita:'produzione'}),/non valida/);
 assert.throws(()=>configuraPorto73({...PC([]),scenariRischio:null}),/stress/);
});
test('guardia rifiuta riduzione copertura e rischio per il singolo viaggio anche con totale migliore',()=>{
 const t=[LP('a','07:00')],r=calc(t,{a:'D1'});valid(r,t);
 const b=r.porto73,a=structuredClone(b);a.posizioni=[];assert.equal(guardiaPorto73(a,b),'PORTO_COPERTURA_PEGGIORATA73');
 const x=structuredClone(b);x.rischio[0].righe[0].cutoff+=1;assert.equal(guardiaPorto73(x,b),'PORTO_RISCHIO_PEGGIORATO73');
 assert.equal(guardiaPorto73(b,b),null);
});
test('100 coorti deterministiche: importi 15/30 per fascia, ordine stabile e nessuna mutazione',()=>{
 const rnd=rng(7310);
 for(let i=0;i<100;i++){
   const t=[LP('a','07:00'),LP('b','09:00'),LP('c','13:00'),LP('d','15:00')].filter(()=>rnd()>.25);
   const asg=Object.fromEntries(t.map(x=>[x.id,'D1'])),arg=args(t,asg),before=JSON.stringify(arg);
   const r=piano72(arg);valid(r,t);assert.equal(total(r),new Set(t.map(x=>x.ora<'12:00'?'M':'P')).size*1500);
   assert.equal(JSON.stringify(arg),before);
 }
});
test('scelta automatica: su domanda e posizione identiche, giornata mista migliora equità e vuoto senza perdere viaggi',()=>{
 const t=[LP('a','07:00'),LP('b','09:00'),LP('c','13:00'),LP('d','15:00'),V('v','07:00')],drivers=D(2),r=calc(t,{a:'D1',b:'D1',c:'D1',d:'D1',v:'D2'},{drivers,maxTentativi:80,economia:{tariffe:[{...rate,trasfertaCents:1000}],porto73:PC(t)}});
 valid(r,t);assert.equal(r.base.porto73.miste,0);assert.equal(r.porto73.miste,1);assert.equal(r.assegnazioni.c,'D2');assert.equal(r.assegnazioni.d,'D2');assert.equal(total(r),4000);assert.equal(r.metriche.nettoCents,r.base.metriche.nettoCents);assert.ok(r.metriche.minimoGiornoCents>r.base.metriche.minimoGiornoCents);assert.ok(r.metriche.vuotoMin<r.base.metriche.vuotoMin);assert.ok(r.mossePorto73>0);
});
test('non accetta voci porto fabbricate o mutate fuori dal motore di proposta',()=>{
 const t=[LP('a','07:00')],r=calc(t,{a:'D1'});valid(r,t);
 assert.throws(()=>calcolaEconomia72({trips:t,assegnazioni:{a:'D1'},navette:[],oggi,porto73:structuredClone(r.porto73)}),/non convalidata/);
 assert.throws(()=>{r.porto73.voci[0].cents=3000},TypeError);
});
test('rischio cutoff reale della sequenza: ritardi in stress non nascosti dai compensi',()=>{
 const t=[LP('a','11:00',{accettazione:{apertura:data+'T06:00',cutoff:data+'T11:25'}}),V('v','09:30')],c=configuraPorto73(PC(t));
 const baseP=base(t,{a:'D1',v:'D2'},D(2)),b=analizzaPorto73(baseP,c,oggi);
 // Same slot, but the normal trip occupies the morning: the hard check
 // forbids it regardless of the compensation, even before stress ranking.
 const bad=analizzaPorto73(base(t,{a:'D1',v:'D1'},D(2)),c,oggi);
 assert.equal(b.ok,true);assert.equal(bad.ok,false);assert.ok(bad.errori.some(e=>['VIAGGIO_IN_FASCIA_PORTO73','SEQUENZA_NON_VALIDA'].includes(e.codice)));
 // A close cutoff can still be nominally feasible yet stressed.
 const close=[LP('x','11:00',{accettazione:{apertura:data+'T06:00',cutoff:data+'T11:25'}})],cc=configuraPorto73(PC(close)),q=analizzaPorto73(base(close,{x:'D1'},D(1)),cc,oggi);
 assert.equal(q.ok,true);assert.ok(q.rischio[0].righe[0].cutoff>0);
});
test('una posizione con fascia già contabilizzata non viene spostata per creare nuovo compenso',()=>{
 const t=[LP('a','07:00')],drivers=D(2),c=PC(t,{statoFasce:[{...meta,autista:'D1',data,fascia:'M',stato:'contabilizzata'},{...meta,autista:'D2',data,fascia:'M',stato:'nessuna'}]});
 const a=calc(t,{a:'D2'},{drivers,economia:{tariffe:[rate],porto73:c}}),b=calc(t,{a:'D1'},{drivers,economia:{tariffe:[rate],porto73:c}});valid(a,t);valid(b,t);
 assert.equal(guardiaPorto73(a.porto73,b.porto73),'PORTO_CONTABILIZZAZIONE_NON_SPOSTABILE73');
});
test('entry point Suggerisci V7.1 → riparazione e proposta V7.2 con fasce, senza snapshot costruito a mano',()=>{
 const t=[LP('a','07:00'),LP('b','09:00'),LP('c','13:00'),LP('d','15:00'),V('v','07:00')],arg=args(t,{}, {maxTentativi:40});
 delete arg.pianoBase;const r=piano72(arg);valid(r,t);assert.equal(r.piano.kpi.assigned,5);assert.equal(r.assegnazioni.a,r.assegnazioni.b);assert.equal(r.assegnazioni.c,r.assegnazioni.d);assert.equal(total(r),5000);
});
test('Fase 2: chiusura del terminal supera ingresso nominale e stress per singola consegna',()=>{
 const t=[LP('x','07:00')],e=proof(t[0],{terminalLoc:{...env.loc.N,chiusure:[{data,da:458,a:470}]}}),c=configuraPorto73(PC(t,{attestazioni:[e]}));
 const q=analizzaPorto73(base(t,{x:'D1'},D(1)),c,oggi);assert.equal(q.ok,true,JSON.stringify(q.errori));assert.ok(q.rischio[0].righe[0].terminal>0);
 const worse=structuredClone(q);worse.rischio[0].righe[0].terminal+=1;assert.equal(guardiaPorto73(worse,q),'PORTO_RISCHIO_PEGGIORATO73');
 const z=configuraPorto73(PC(t,{attestazioni:[proof(t[0],{terminalLoc:{...env.loc.N,chiusure:[{data,da:440,a:445}]}})]}));
 assert.equal(analizzaPorto73(base(t,{x:'D1'},D(1)),z,oggi).ok,false);
});
