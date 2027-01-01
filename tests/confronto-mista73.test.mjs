import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixtureGiornataMista73 as f,opzioniRobusteFixture73 as opts,dichiarazioneOrdineFixture73 as decl} from '../prototipi/giornata-mista73/fixture.mjs';
import {confrontoMista73 as c} from '../confrontoMista73.mjs';
function demo(){const config={servizioMin:30,tragitti:[10,10,10,10]},x=f({...config,clienteOra:'13:15'}),y=f({...config,ordine:'cliente_navetta',clienteOra:'07:15'});return {x,y,a:decl(x,y,true,opts(y,{appuntamenti:true,pause:true}))};}
test('already offered opposite order selected robustly, preserving original nominal and payments',()=>{
 const {x,a}=demo(),before=JSON.stringify(x),z=c(x,[],a);
 assert.equal(z.priorita,'robusta');assert.equal(z.alternativaOrdine.ordine,'cliente_navetta');assert.equal(z.baseNominale.ordine,'navetta_cliente');assert.equal(z.revisione.nominale.compensoCents,3500);assert.equal(z.revisione.stress.compensoCents,3500);assert.equal(z.assegna,false);assert.equal(z.includeNelPiano,false);assert.equal(JSON.stringify(x),before);
});
test('fixed appointment, missing/foreign/partial declarations cannot authorize another order',()=>{
 const {x,a}=demo();assert.equal(c(x).priorita,'solo_nominale');
 for(const k of ['ordineConfermato','appuntamentoConfermato','pausaConfermata','partenzaConfermata','liberoDaCompiti','verificato']){
  assert.equal(c(x,[],{...a,[k]:false}).esitoAlt,'non_autorizzata');
 }
 for(const k of ['uid','sede','data','navetta','autista','piazzale','fascia','partenza']){
  assert.equal(c(x,[],{...a,[k]:'bad'}).esitoAlt,'non_autorizzata');
 }
});
test('no change to proof or availability; absent or revoked remains incompatible',()=>{
 const {x,a}=demo();x.provaCliente.ritiro.stato='revocato';assert.equal(c(x,[],a).priorita,'non_compatibile');
 const {x:y,a:b}=demo();y.disponibilita[0].stato='assente';assert.equal(c(y,[],b).priorita,'non_compatibile');
});
test('if stress fail keep nominal with actual reason, never mark assigned',()=>{
 const {x,a}=demo(),z=c(x,[],{...a,ora:'08:00',opzioni:[]});
 assert.ok(z.baseNominale.stato==='compatibile_stima');assert.equal(z.assegna,false);
 const q=c(x);assert.equal(q.priorita,'solo_nominale');assert.ok(q.motivoStress);assert.equal(q.alternativaOrdine,null);
});
test('already robust choice not moved and irrelevant alternative ignored',()=>{
 const {y}=demo(),z=c(y,[],{verificato:false});
 assert.equal(z.priorita,'robusta');assert.equal(z.esitoAlt,'non_offerta');assert.equal(z.alternativaOrdine,null);
});
