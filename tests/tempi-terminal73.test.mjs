import test from 'node:test';
import assert from 'node:assert/strict';
import {TEMPI_DICHIARATI73,stimaPermanenza73,conTempiTerminal73,stimaVisitaSct73} from '../tempiTerminal73.mjs';
import {conCalendarioTerminal73} from '../calendarioTerminal73.mjs';
import {makeEnv,DEFAULTS,evaluate,normalizeTrip,dayIndex} from '../engine.js';
import {propostaIntegrata73} from '../integrata73.mjs';
import {fixtureIntegrata73} from '../prototipi/integrata73/fixture.mjs';
const date='2027-01-13',loc=[{id:'CT',nome:'CONATECO',tipo:'terminal',porto:'NA'},{id:'SC',nome:'SCT',tipo:'terminal',porto:'SA'},{id:'TD',nome:'TFG DRYPORT',tipo:'terminal_esterno'},{id:'M',nome:'Piazzale',tipo:'deposito'},{id:'CL',nome:'Cliente',tipo:'cliente'}];
const tt=Object.fromEntries(loc.map(a=>[a.id,Object.fromEntries(loc.map(b=>[b.id,a.id===b.id?0:15]))])),mapping={associazioni:[{id:'CT',calendario:'conateco'},{id:'SC',calendario:'sct'},{id:'TD',calendario:'tfg-dryport'}],magazzini:['M']};
const make=(hooks={})=>conCalendarioTerminal73(makeEnv(loc,tt,{dwell:()=>({min:15}),...hooks}),mapping),cfg={...DEFAULTS,portService:15,portCongestion:{NA:40,SA:20},portHours:{NA:null,SA:null}};
const d={id:'D',base:'M',formati:['40'],compagnie:['MSC']},T=(extra={})=>normalizeTrip({id:'V',uid:'V',cliente:'Cliente',compagnia:'MSC',formato:'40',tipo:'diretto',operazione:'carico',ritiro:'TD',destinazione:'CL',riconsegna:'CT',data:date,ora:'08:00',valore:20,...extra});
const seg=(ev,id)=>ev.seg.filter(s=>s.k==='servizio'&&s.a===id).reduce((s,x)=>s+x.to-x.from,0);
test('medie dichiarate con attesa inclusa, non storiche, zero osservazioni misurate',()=>{
 assert.equal(TEMPI_DICHIARATI73.osservazioniMisurate,0);
 assert.equal(stimaPermanenza73({terminal:'conateco',operazione:'consegna_pieno',data:date}).minuti,30);
 assert.equal(stimaPermanenza73({terminal:'conateco',operazione:'ritiro_pieno',data:date}).minuti,60);
 for(const [terminal,operazione] of [['sct','ritiro_pieno'],['sct','scarico_pieno'],['conateco-dryport','scarico_pieno'],['conateco','ritiro_vuoto'],['TFG','consegna_pieno']])assert.equal(stimaPermanenza73({terminal,operazione,data:date,profilo:'fase10'}).minuti,null);
 assert.equal(stimaPermanenza73({terminal:'conateco',operazione:'ritiro_pieno',data:'2026-11-02'}).minuti,null);
});
test('motore: ritiro pieno CONATECO =60, consegna pieno =30, niente somma del base o congestione',()=>{
 const env=make({term:id=>id==='CT'?999:0}),e=conTempiTerminal73(env,mapping);
 const a=evaluate(d,[T()],e,cfg);assert.ok(a.ok,a.reason);assert.equal(seg(a,'CT'),30);
 const imp=T({operazione:'scarico',ritiro:'CT',riconsegna:'SC'}),b=evaluate(d,[imp],e,cfg);assert.ok(b.ok,b.reason);assert.equal(seg(b,'CT'),60);
 assert.equal(seg(a,'CL'),15);assert.equal(seg(b,'CL'),15);
 const old=evaluate(d,[T()],make(),cfg);assert.ok(old.ok);assert.equal(seg(old,'CT'),55);
});
test('LP ritiro: 60 al terminal, 10 al piazzale separati; finestra e cutoff non superati',()=>{
 const t=T({servizio:'Lavorato Porto',operazione:'scarico',ritiro:'CT',destinazione:'M',riconsegna:'M',container:'TEST',porto73:{tipo:'ritiro_pieno_magazzino',ciclo:'C',pienoVuoto:'pieno',destinazione:'M',rifAutorizzazione:'R',apertura:date+'T06:30',cutoff:date+'T09:00',servizioMin:10}}),env={...conTempiTerminal73(make(),mapping),porto73Attivo:true};
 const r=evaluate(d,[t],env,cfg);assert.ok(r.ok,r.reason);assert.equal(seg(r,'CT'),60);assert.equal(seg(r,'M'),10);assert.equal(r.per[0].fineRitiroPorto,dayIndex(date)*1440+540);
 const late=T({...t,porto73:{...t.porto73,cutoff:date+'T08:59'}});assert.equal(evaluate(d,[late],env,cfg).code,'RITIRO_PORTO_CUTOFF73');
});
test('consegna pieno: chiusura e cutoff verificati anche dopo la permanenza',()=>{
 const e=conTempiTerminal73(make(),mapping);
 const a=evaluate(d,[T({ora:'19:00'})],e,cfg);assert.equal(a.code,'PORTO_CHIUSO'); // pickup TFG Dryport chiuso
 const x=T({ora:'08:00',riconsegna:'CT',accettazione:{apertura:date+'T06:30',cutoff:date+'T09:00'}});assert.equal(evaluate(d,[x],e,cfg).code,'ACCETTAZIONE_CUTOFF');
 const y=T({ora:'17:20',ritiro:'M',destinazione:'CL',riconsegna:'CT',accettazione:{apertura:date+'T06:30',cutoff:date+'T18:35'}});assert.ok(evaluate(d,[y],e,cfg).ok);
});
test('SCT due operazioni 180 minuti una volta, nessun minuto attribuito singolarmente',()=>{
 const input={data:date,ingresso:'07:00',consegna:'scarico_pieno',ritiro:'ritiro_vuoto',stessaVisita:true},r=stimaVisitaSct73(input);
 assert.equal(r.stato,'compatibile_orario_ordinario');assert.equal(r.uscitaStimata,'10:00');assert.equal(r.minuti,180);assert.equal(r.intermedio,null);assert.equal(r.assegna,false);assert.equal(r.booking,'da_verificare');
 assert.equal(stimaVisitaSct73({...input,stessaVisita:false}).minuti,null);
 assert.equal(stimaVisitaSct73({...input,ritiro:null}).minuti,null);
 assert.equal(stimaVisitaSct73({...input,data:'2027-01-16',ingresso:'10:00'}).stato,'compatibile_orario_ordinario');
 assert.equal(stimaVisitaSct73({...input,data:'2027-01-16',ingresso:'10:01'}).stato,'fuori_orario');
 assert.equal(stimaVisitaSct73({...input,data:'2027-01-06'}).stato,'da_verificare');
});
test('SCT singolo conserva il legacy non calibrato, non si applicano 180 minuti né 90',()=>{
 const t=T({operazione:'scarico',ritiro:'SC',riconsegna:'SC'}),env=make(),a=evaluate(d,[t],env,cfg),b=evaluate(d,[t],conTempiTerminal73(env,mapping),cfg);assert.deepEqual(a,b);assert.ok(b.ok,b.reason);assert.equal(seg(b,'SC'),70);
});
test('integrata: media solo se attivata, nessuna modifica della fonte; SCT a parte',()=>{
 const x=fixtureIntegrata73('fisso'),before=JSON.stringify(x),baseline=propostaIntegrata73(x);
 const r=propostaIntegrata73({...x,tempiDichiarati:true,visiteSct:[{data:date,ingresso:'07:00',consegna:'scarico_pieno',ritiro:'ritiro_vuoto',stessaVisita:true}]});assert.ok(r.ok,r.motivo);assert.deepEqual(r.proposta.metriche,baseline.proposta.metriche);assert.equal(r.tempiDichiarati.visiteSct[0].minuti,180);assert.equal(r.tempiDichiarati.singoleSct,'da_verificare');assert.ok(r.tempiDichiarati.copertura.some(a=>a.terminal==='sct'&&a.daVerificare));assert.equal(JSON.stringify(x),before);assert.equal(baseline.tempiDichiarati,undefined);
});
test('120 orari di entrata: durata invariata, chiusure feriale e sabato rispettate',()=>{
 for(let i=0;i<60;i++)for(const [data,close] of [[date,18*60],['2027-01-16',13*60]]){
  const at=7*60+10*i,h=String(Math.floor(at/60)).padStart(2,'0')+':'+String(at%60).padStart(2,'0'),r=stimaVisitaSct73({data,ingresso:h,consegna:'scarico_pieno',ritiro:'ritiro_vuoto',stessaVisita:true});assert.equal(r.minuti,180);assert.equal(r.stato,at+180<=close?'compatibile_orario_ordinario':'fuori_orario');
 }
});
test('snapshot integrato CONATECO: ritiro pieno e consegna pieno calibrati, ritiro vuoto non autorizzato',()=>{
 const x=fixtureIntegrata73('fisso'),f=x.fonte;
 const L=f.env.locations.map(l=>l.id==='CT'?{...l,nome:'CONATECO',porto:'NA'}:l);f.env=makeEnv(L,f.env.tt,{dwell:f.env.dwell,term:id=>id==='CT'?100:0});x.calendario.associazioni[0].calendario='conateco';
 const r=propostaIntegrata73({...x,tempiDichiarati:true});assert.ok(r.ok,r.motivo);assert.equal(r.riepilogoFasi.assegnati,2);assert.equal(r.riepilogoFasi.compensoCents,3500);assert.ok(r.proposta.piano.unassigned.some(t=>t.id==='P2'));
 const g=r.proposta.piano.byDriver.find(g=>g.driver.id==='D1'),gate=id=>g.ev.seg.filter(s=>s.k==='servizio'&&s.a==='CT'&&s.trip===id).reduce((n,s)=>n+s.to-s.from,0);assert.equal(gate('P1'),60);assert.equal(gate('V3'),30);
 const c=r.tempiDichiarati.copertura;assert.equal(c.find(v=>v.viaggio==='P1'&&v.terminal==='conateco').minutiDichiarati,60);assert.equal(c.find(v=>v.viaggio==='V3'&&v.terminal==='conateco').minutiDichiarati,30);
});
