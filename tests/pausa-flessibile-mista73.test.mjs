import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixtureGiornataMista73 as f,dichiarazioneLibertaPausaFixture73 as proof} from '../prototipi/giornata-mista73/fixture.mjs';
import {revisionePausaFlessibileMista73 as flexible} from '../pausaFlessibileMista73.mjs';
const m=(ora='14:00')=>f({servizioMin:30,tragitti:[10,10,10,10],clienteOra:ora});
test('explicit free yard gap permits shifted 45-min stress pause, fixed appointment and nominal preserved',()=>{
 const x=m(),before=JSON.stringify(x),z=flexible(x,[],null,[],proof(x));
 assert.equal(z.priorita,'robusta');assert.equal(z.esitoPausa,'robusta');assert.deepEqual(z.pausaFlessibile.nominale,{da:'12:10',a:'12:55'});assert.deepEqual(z.pausaFlessibile.stress,{da:'12:40',a:'13:25'});
 assert.equal(z.revisione.nominale.compensoCents,3500);assert.equal(z.revisione.stress.compensoCents,null);assert.equal(z.revisione.stress.trasfertaCents,2000);assert.equal(z.revisione.stress.pausaMin,45);
 assert.equal(z.revisione.stress.timeline.find(s=>s.k==='servizio'&&s.a==='CT').da,'14:00');
 assert.equal(z.revisione.stress.impegnoMin,z.revisione.stress.lavoroMin+45);assert.equal(z.assegna,false);assert.equal(z.includeNelPiano,false);assert.equal(JSON.stringify(x),before);
});
test('missing liberty or obligation cannot be converted into a rest',()=>{
 const x=m();assert.equal(flexible(x).esitoPausa,'liberta_da_verificare');
 const a=proof(x);for(const k of ['verificato','flessibile','soloGapPiazzale','liberoDaCompiti','noGuida','noCaricoScarico','noAttesaServizio','noObblighi','uid','data','navetta','autista','sede','piazzale','ordine','appuntamento','partenza','profilo']){
 assert.equal(flexible(x,[],null,[],{...a,[k]:false}).esitoPausa,'liberta_da_verificare',k);}
});
test('insufficient actual gap or attested window remains nominal only; no movement of fixed appointment',()=>{
 const x=m('13:15'),z=flexible(x,[],null,[],proof(x));assert.equal(z.priorita,'solo_nominale');assert.equal(z.esitoPausa,'gap_libero_insufficiente');
 const y=m(),q=flexible(y,[],null,[],proof(y,{da:'12:45',a:'13:35'}));assert.equal(q.priorita,'robusta');assert.equal(q.pausaFlessibile.stress.da,'12:45');
 const t=flexible(y,[],null,[],proof(y,{da:'12:00',a:'12:50'}));assert.equal(t.esitoPausa,'gap_libero_insufficiente');assert.equal(t.priorita,'solo_nominale');
});
test('no replacing other constraints, absent drivers, revoked gate, invalid nominal or already robust',()=>{
 for(const x of [undefined,{},f({assente:true}),f({pausa:false}),f({data:'2027-01-16'})])assert.notEqual(flexible(x).priorita,'robusta');
 const x=m();x.provaCliente.ritiro.stato='revocato';assert.equal(flexible(x,[],null,[],proof(x)).priorita,'non_compatibile');
 const y=f({ordine:'cliente_navetta',servizioMin:30,tragitti:[10,10,10,10]});assert.equal(flexible(y,[],null,[],proof(y)).esitoPausa,'non_necessaria');
});
