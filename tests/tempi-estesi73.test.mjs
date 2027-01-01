import test from 'node:test';
import assert from 'node:assert/strict';
import {stimaPermanenza73,conTempiTerminal73,TEMPI_DICHIARATI73} from '../tempiTerminal73.mjs';
import {conCalendarioTerminal73,verificaCalendarioTerminal73} from '../calendarioTerminal73.mjs';
import {DEFAULTS,makeEnv,evaluate,normalizeTrip} from '../engine.js';
import {confrontoGiornoTempi73} from './benchmark-tempi73-giorni.mjs';
const date='2027-01-13',q=(terminal,operazione,extra={})=>stimaPermanenza73({terminal,operazione,data:date,...extra});
test('TFG, CT DRYPORT, TFG DRYPORT: sole operazioni dichiarate, attesa inclusa',()=>{
 for(const t of ['tfg','conateco-dryport','tfg-dryport'])assert.equal(q(t,'consegna_pieno').minuti,30,t);
 assert.equal(q('conateco-dryport','scarico_pieno').minuti,30);
 assert.equal(q('tfg-dryport','ritiro_vuoto').minuti,60);
 for(const t of ['tfg','conateco-dryport','tfg-dryport'])assert.equal(q(t,'ritiro_pieno').minuti,null);
 assert.equal(q('tfg','consegna_pieno',{profilo:'fase10'}).minuti,null);
 assert.equal(q('tfg-dryport','ritiro_vuoto').attesaInclusa,true);
});
test('4 depositi vuoti: intervallo 15–20, 20 prudenziale, 15 solo favorevole; direzioni confermate, singolo movimento da verificare',()=>{
 for(const terminal of TEMPI_DICHIARATI73.depositi_vuoti.terminali){
  for(const operazione of ['ritiro_vuoto','riconsegna_vuoto']){
   const a=q(terminal,operazione),b=q(terminal,operazione,{scenarioDepositi:'favorevole'});
   assert.equal(a.minuti,20);assert.equal(b.minuti,15);assert.deepEqual(a.intervalloMin,[15,20]);assert.equal(a.direzioneConfermata,true);assert.equal(a.autorizzazioneSingoloMovimentoDaVerificare,true);
   const v=verificaCalendarioTerminal73({id:terminal,operazione,data:date,ingresso:'09:00',uscita:'09:20'});assert.equal(v.stato,'compatibile_orario_ordinario');
  }
  assert.equal(q(terminal,'ritiro_pieno').minuti,null);assert.equal(q(terminal,'ritiro_vuoto',{profilo:'fase10'}).minuti,null);
 }
 assert.throws(()=>q('intercarrier','ritiro_vuoto',{scenarioDepositi:'90'}));
});
const L=[{id:'TD',nome:'TFG DRYPORT',tipo:'terminal_esterno'},{id:'CT',nome:'CONATECO',tipo:'terminal',porto:'NA'},{id:'CD',nome:'CONATECO DRYPORT',tipo:'terminal_esterno'},{id:'IC',nome:'Intercarrier',tipo:'terminal_esterno'},{id:'MAG',nome:'Piazzale',tipo:'deposito'},{id:'CL',nome:'Cliente',tipo:'cliente'}];
const map={associazioni:[{id:'TD',calendario:'tfg-dryport'},{id:'CT',calendario:'conateco'},{id:'CD',calendario:'conateco-dryport'},{id:'IC',calendario:'intercarrier'}],magazzini:['MAG']};
const tt=Object.fromEntries(L.map(a=>[a.id,Object.fromEntries(L.map(b=>[b.id,a.id===b.id?0:15]))])),env=conCalendarioTerminal73(makeEnv(L,tt,{dwell:()=>({min:30}),term:()=>999}),map),cfg={...DEFAULTS,portHours:{NA:null,SA:null}};
const d={id:'D',base:'MAG',formati:['40'],compagnie:['MSC']},T=(more={})=>normalizeTrip({id:'V',uid:'V',cliente:'Cliente',data:date,ora:'08:00',tipo:'diretto',operazione:'carico',ritiro:'TD',destinazione:'CL',riconsegna:'CD',compagnia:'MSC',formato:'40',valore:20,...more});
test('due dryport senza campo porto: ritiro 60, consegna 30, no doppia congestione',()=>{
 const r=evaluate(d,[T()],conTempiTerminal73(env,map),cfg);
 assert.ok(r.ok,r.reason);for(const [id,min] of [['TD',60],['CD',30],['CL',30]])assert.equal(r.seg.filter(s=>s.k==='servizio'&&s.a===id).reduce((n,s)=>n+s.to-s.from,0),min,id);
 const old=evaluate(d,[T()],conTempiTerminal73(env,map,{profilo:'fase10'}),cfg);assert.ok(old.ok);assert.equal(old.seg.filter(s=>s.a==='TD'&&s.k==='servizio').length,0);
});
test('deposito vuoto confermato: 20 minuti di ritiro, anche con congestione legacy',()=>{
 const r=evaluate(d,[T({ritiro:'IC'})],conTempiTerminal73(env,map),cfg);assert.ok(r.ok,r.reason);assert.equal(r.seg.filter(s=>s.k==='servizio'&&s.a==='IC').reduce((n,s)=>n+s.to-s.from,0),20);
});
test('due giornate fleet riproducibili, 25 autisti, richieste e regole economiche protette',()=>{
 for(const i of [0,21]){const r=confrontoGiornoTempi73(i,false);assert.equal(r.seed,90000+i);assert.ok(r.demand>=36);assert.ok(r.prudente.available<=25);assert.equal(r.prudente.unknownGate,0);assert.equal(r.prudente.depGate,0);assert.deepEqual(r.prudente,r.favorevole);assert.ok(r.sct.compatibili<=r.sct.richieste);}
});
test('depositi confermati: direzione nei feriali non modifica i sabati ignoti',()=>{
 const d=confrontoGiornoTempi73(0,true),s=confrontoGiornoTempi73(21,true);
 assert.equal(d.depositiConfermati,true);assert.ok(d.prudente.depGate>0);assert.equal(d.prudente.unknownGate,0);
 assert.equal(s.sab,true);assert.equal(s.prudente.depGate,0);assert.equal(s.favorevole.depGate,0);
});
test('quattro depositi: entrambe le direzioni solo dal 25/12, 08–17 nei feriali, sabato e festività non confermati',()=>{
 for(const id of TEMPI_DICHIARATI73.depositi_vuoti.terminali)for(const operazione of ['ritiro_vuoto','riconsegna_vuoto']){
  const v=(data,ingresso='08:00',uscita='08:20')=>verificaCalendarioTerminal73({id,operazione,data,ingresso,uscita});
  assert.equal(v(date).stato,'compatibile_orario_ordinario');assert.equal(v(date,'16:40','17:00').stato,'compatibile_orario_ordinario');
  assert.equal(v(date,'16:41','17:01').stato,'fuori_orario');assert.equal(v(date,'07:59','08:19').stato,'fuori_orario');
  for(const day of ['2026-11-18','2027-01-16','2027-01-17','2027-01-06'])assert.equal(v(day).stato,'da_verificare');
  assert.equal(verificaCalendarioTerminal73({id,operazione:'ritiro_pieno',data:date,ingresso:'09:00',uscita:'09:20'}).stato,'da_verificare');
 }
});
test('deposito locale: ritiro LP solo con identità mappata; no bypass di release, compagnia, formato o cutoff',()=>{
 const l=L.map(x=>x.id==='IC'?{...x,tipo:'deposito',nome:'Miele (MSC)',compagnie:['MSC']}:x),mp={...map,associazioni:map.associazioni.map(x=>x.id==='IC'?{id:'IC',calendario:'miele'}:x)};
 const mk=(loc=l,mp0=mp)=>({...conTempiTerminal73(conCalendarioTerminal73(makeEnv(loc,tt,{dwell:()=>({min:30})}),mp0),mp0),porto73Attivo:true});
 const t=T({ritiro:'IC',destinazione:'MAG',riconsegna:'MAG',servizio:'Lavorato Porto',container:'TEST',valore:null,porto73:{tipo:'ritiro_vuoto_magazzino',ciclo:'C',pienoVuoto:'vuoto',destinazione:'MAG',rifAutorizzazione:'R',apertura:date+'T08:00',cutoff:date+'T09:00',servizioMin:10}});
 const r=evaluate(d,[t],mk(),cfg);assert.ok(r.ok,r.reason);assert.equal(r.seg.filter(s=>s.k==='servizio'&&s.a==='IC').reduce((n,s)=>n+s.to-s.from,0),20);
 for(const bad of [{...t,porto73:{...t.porto73,rifAutorizzazione:''}},{...t,compagnia:'HAPAG'},{...t,porto73:{...t.porto73,cutoff:date+'T08:19'}}])assert.equal(evaluate({...d,compagnie:[]},[bad],mk(),cfg).ok,false);
 assert.equal(evaluate(d,[t],mk(l,{...mp,associazioni:mp.associazioni.filter(x=>x.id!=='IC')}),cfg).ok,false);
 assert.equal(evaluate(d,[t],mk(l.map(x=>x.id==='IC'?{...x,chiusure:[{data:date,da:480,a:510}]}:x)),cfg).ok,false);
 const ret=T({operazione:'scarico',ritiro:'CT',riconsegna:'IC'}),v=evaluate(d,[ret],mk(),cfg);assert.ok(v.ok,v.reason);assert.equal(v.seg.filter(s=>s.k==='servizio'&&s.a==='IC').reduce((n,s)=>n+s.to-s.from,0),20);
});
