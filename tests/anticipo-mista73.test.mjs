import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixtureGiornataMista73 as f} from '../prototipi/giornata-mista73/fixture.mjs';
import {revisioneAnticipoMista73 as a} from '../anticipoMista73.mjs';
const m=()=>f({servizioMin:30,tragitti:[10,10,10,10],clienteOra:'13:15'});
function second(){const x=f({ordine:'cliente_navetta',servizioMin:30,tragitti:[10,10,10,10],clienteOra:'07:15',navOra:'12:30'});x.navetta.flessibile=true;x.navetta.alternative=['12:00'];return x;}
function proof(x,partenza='12:00'){return {fonte:'fixture sintetica',verificato:true,riferimento:'ANT-'+x.navetta.id,partenzaConfermata:true,navetta:x.navetta.id,viaggio:x.viaggio.id,uid:x.viaggio.uid,autista:x.driver.id,data:x.viaggio.data,sede:x.viaggio.destinazione,piazzale:x.navetta.piazzale,ordine:x.ordine,partenza};}
test('yard opens 07:00, stress 12:40, no imaginary early start or €15 stress',()=>{
 const x=m(),z=a(x);assert.equal(z.priorita,'solo_nominale');assert.equal(z.baseNominale.compensoCents,3500);assert.equal(z.diagnosiAnticipo.partenzaMinPiazzaleEFascia,'07:00');assert.equal(z.diagnosiAnticipo.anticipoMassimoTeoricoMin,0);assert.equal(z.diagnosiAnticipo.stressNavettaFine,'12:40');assert.equal(z.diagnosiAnticipo.slittamentoPausaMin,30);assert.equal(z.diagnosiAnticipo.anticipoImpossibileAperturaOFascia,true);assert.equal(z.assegna,false);
});
test('secondary explicit 12:30 → 12:00 alternate preserves original quote and survives stress',()=>{
 const x=second(),before=JSON.stringify(x),z=a(x,[],null,[proof(x)]);
 assert.equal(z.priorita,'robusta');assert.equal(z.baseNominale.navetta.partenza,'12:30');assert.equal(z.revisione.nominale.navetta.partenza,'12:00');assert.equal(z.revisione.stress.fine,'17:40');assert.equal(z.revisione.stress.compensoCents,3500);assert.equal(z.revisione.nominale.compensoCents,z.baseNominale.compensoCents);assert.equal(z.alternativaPartenza.partenza,'12:00');assert.equal(JSON.stringify(x),before);
});
test('no explicit, unrelated or undeclared starts, no movement before opening',()=>{
 const x=second();assert.equal(a(x).priorita,'solo_nominale');
 for(const k of ['uid','navetta','data','autista','sede','piazzale','ordine','verificato','partenzaConfermata'])assert.equal(a(x,[],null,[{...proof(x),[k]:false}]).priorita,'solo_nominale');
 x.navetta.flessibile=false;assert.equal(a(x,[],null,[proof(x)]).priorita,'solo_nominale');
 const y=m();y.navetta.flessibile=true;y.navetta.alternative=['06:30'];assert.equal(a(y,[],null,[proof(y,'06:30')]).priorita,'solo_nominale');
});
test('no forced break; no assignment or alternative for absent/revoked/invalid',()=>{
 for(const x of [undefined,{},f({assente:true}),f({pausa:false})])assert.notEqual(a(x).priorita,'robusta');
 const x=second();x.provaCliente.ritiro.stato='revocato';assert.equal(a(x,[],null,[proof(x)]).priorita,'non_compatibile');
});
test('new alternative with changed nominal quote or before fascia rejected',()=>{
 const x=second();x.navetta.alternative=['11:50'];
 assert.equal(a(x,[],null,[proof(x,'11:50')]).priorita,'solo_nominale');
});
