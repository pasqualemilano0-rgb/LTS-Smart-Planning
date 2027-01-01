import {test} from 'node:test';import assert from 'node:assert/strict';
import {clienteFixture73 as f,coppiaFixture73 as c} from '../prototipi/profili-clienti73/fixture.mjs';
import {configuraProfiloCliente73 as cfg,riesaminaProfiloCliente73 as r,riesaminaCoppiaCliente73 as pair,verificaFinestraProfiloCliente73 as window,misuraProfiloCliente73 as measure,misuraCoppiaCliente73 as pairMeasure} from '../profiloCliente73.mjs';
test('exact mapped Action/Mondo lower bound disqualifies mixed day, no guessed compensation or changed nominal',()=>{
 for(const [client,ordine,clienteOra] of [['Action','navetta_cliente','13:15'],['Mondo Convenienza','cliente_navetta','07:15']]){
  const {x,profilo}=f(client,{ordine,clienteOra}),before=JSON.stringify(x),z=r(x,profilo);assert.equal(z.stato,'incompatibile_limite');assert.equal(z.minimoMin,240);assert.equal(z.nominale.stato,'compatibile_stima');assert.equal(z.nominaleIncoerente,true);assert.equal(z.robusta,false);assert.equal(z.compensoCents,null);assert.equal(JSON.stringify(x),before);
  assert.equal(r(x,{...profilo,sede:'ALTRO'}).stato,'da_verificare');assert.equal(r(x,{...profilo,operazione:'carico'}).stato,'da_verificare');
 }
});
test('lower bound fits standalone explicit window but never certifies it; shorter window impossible',()=>{
 const {x,profilo}=f('Action',{finestra:{da:'08:00',a:'14:00'}}),t={modalita:'simulazione',cliente:profilo.cliente,sede:profilo.sede,servizio:profilo.servizio,operazione:profilo.operazione,data:x.viaggio.data,fonte:'fixture sintetica',verificato:true,riferimento:'F',inizioServizio:'08:00'};
 const a=window(profilo,t);assert.equal(a.stato,'da_verificare');assert.equal(a.disponibiliMin,360);assert.equal(a.fineNonPrima,'12:00');assert.equal(a.robusta,false);
 assert.equal(window({...profilo,finestra:{...profilo.finestra,a:'11:59'}},t).stato,'incompatibile_limite');assert.equal(window({...profilo,finestra:null},t).motivo,'FINESTRA_O_APPUNTAMENTO_DA_VERIFICARE73');
});
test('operator declarations immutable, unknown client/site no durations fabricated',()=>{
 const {profilo}=f('Action');assert.equal(cfg({...profilo,durata:{tipo:'durata_fixture',minuti:30,fonte:'fixture sintetica'}}).profilo.durata.minuti,240);
 assert.equal(cfg({...profilo,sede:''}).stato,'da_verificare');assert.equal(cfg({...profilo,cliente:'Action alias'}).profilo.durata,null);
 assert.equal(cfg({...profilo,modalita:'reale'}).stato,'da_verificare');
});
test('De Matteis/Prior pair 60 combined includes wait, no split, road or amount; exact agreement only',()=>{
 for(const cliente of ['De Matteis','Prior']){
  const {profilo,richiesta}=c(cliente),z=pair(profilo,richiesta);assert.equal(z.durataCombinataMediaMin,60);assert.equal(z.profilo.durata.attesaCompresa,true);assert.equal(z.sgancioMin,null);assert.equal(z.aggancioMin,null);assert.equal(z.percorrenzaMin,null);assert.equal(z.numeroTrasferte,null);assert.equal(z.compensoCents,null);
  assert.equal(pair(profilo,{...richiesta,sedeAggancio:'ALTRO'}).motivo,'COPPIA_NON_CORRISPONDENTE73');assert.equal(cfg({...profilo,operazione:'sgancio'}).stato,'da_verificare');const a=c(cliente,{accordo:true});assert.equal(pair(a.profilo,a.richiesta).numeroTrasferte,1);
 }
});
test('explicit synthetic measured event kept separate from declared minimum; invalid link rejected',()=>{
 const {profilo}=f('Action'),evento={tipoDati:'sintetici',idEvento:'E1',idViaggio:'V1',autista:'D1',data:'2027-01-13',tipo:'cliente',sito:'CLI',operazione:'scarico_merce',arrivo:'2027-01-13T08:00:00+01:00',inizioServizio:'2027-01-13T08:30:00+01:00',fineServizio:'2027-01-13T12:40:00+01:00',uscita:'2027-01-13T12:50:00+01:00',statoPause:'nessuna',fonte:'fixture',rilevatoIl:'2027-01-13T13:00:00+01:00',verificato:true};
 const legame={verificato:true,riferimento:'LEG',cliente:'Action',sede:'CLI',servizio:'diretto',operazione:'scarico',idEvento:'E1',idViaggio:'V1',tipoDati:'sintetici',fonte:'fixture sintetica'};
 const now=Date.parse('2027-01-14T00:00:00Z'),z=measure(profilo,evento,legame,{now});assert.equal(z.stato,'osservazione_separata');assert.equal(z.misurato,false);assert.equal(z.misure.servizioMin,250);assert.equal(z.misure.permanenzaMin,290);assert.equal(z.dichiarazione.minuti,240);assert.equal(z.aggiornaMotore,false);
 assert.equal(measure(profilo,evento,{...legame,cliente:'Mondo Convenienza'},{now}).stato,'da_verificare');assert.equal(measure(profilo,{...evento,tipoDati:'osservati'},legame,{now}).stato,'da_verificare');
});
test('paired synthetic observations separate actual leg durations and intermediate interval; no invented split',()=>{
 const {profilo}=c('Prior'),m={cliente:'Prior',servizio:'sgancio_aggancio',ambitoCoppia:'ACCORDO-DEMO',verificato:true,idCoppia:'C1',tipoDati:'sintetici',fonte:'fixture sintetica',riferimento:'OBS',rilevatoIl:'2027-01-13T12:00:00+01:00'};
 const a={...m,idEvento:'E1',sede:'NAPOLI-DEMO',operazione:'sgancio',arrivo:'2027-01-13T08:00:00+01:00',uscita:'2027-01-13T08:20:00+01:00'},b={...m,idEvento:'E2',sede:'SALERNO-DEMO',operazione:'aggancio',arrivo:'2027-01-13T09:30:00+01:00',uscita:'2027-01-13T10:20:00+01:00'},now=Date.parse('2027-01-14T00:00:00Z');
 const z=pairMeasure(profilo,[a,b],{now});assert.equal(z.dichiarazione.minuti,60);assert.equal(z.misure.totaleOperazioniMin,70);assert.equal(z.misure.intervalloTraOperazioniMin,70);assert.equal(z.misure.percorrenzaMin,null);assert.equal(z.misurato,false);assert.equal(z.aggiornaMotore,false);
 assert.equal(pairMeasure(profilo,[a,{...b,idCoppia:'ALTRO'}],{now}).stato,'da_verificare');
});
