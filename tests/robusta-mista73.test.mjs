import test from 'node:test';
import assert from 'node:assert/strict';
import {fixtureGiornataMista73 as f,opzioniRobusteFixture73 as opts} from '../prototipi/giornata-mista73/fixture.mjs';
import {revisioneRobustaMista73 as r} from '../robustaMista73.mjs';
const demo=()=>f({servizioMin:30,tragitti:[10,10,10,10]});
test('alternate explicit slot and rest survive traffic, no invented stressed pay',()=>{
 const x=demo(),before=JSON.stringify(x),z=r(x,opts(x,{appuntamenti:true,pause:true}));
 assert.equal(z.robusta,true);assert.ok(z.alternativa);assert.equal(z.base.compensoCents,3500);assert.equal(z.nominale.compensoCents,3500);assert.equal(z.stress.compensoCents,null);assert.equal(z.quotaStressDaVerificare,true);assert.equal(z.assegna,false);assert.equal(z.includeNelPiano,false);assert.equal(JSON.stringify(x),before);
});
test('no silent shift, unverified/foreign alternatives rejected',()=>{
 const x=demo();assert.equal(r(x).robusta,false);
 const options=opts(x,{appuntamenti:true,pause:true});
 for(const mutate of [o=>o.verificato=false,o=>o.uid='wrong',o=>o.fonte='reale',o=>o.appuntamentoAlternativoConfermato=false,o=>o.pausaAlternativaConfermata=false,o=>o.autista='X',o=>o.liberoDaCompiti=false]){
  const a=structuredClone(options);a.forEach(mutate);assert.equal(r(x,a).robusta,false);
 }
});
test('invalid ordinary candidate never rescued or allocated, malformed input fails closed',()=>{
 for(const x of [undefined,{},f({assente:true}),f({pausa:false}),f({data:'2027-01-16'})])assert.equal(r(x,[]).robusta,false);
 const x=demo();x.provaCliente.ritiro.stato='revocato';assert.equal(r(x,opts(x,{appuntamenti:true,pause:true})).robusta,false);
});
test('fixed appointment can only be kept, explicit legal rest separately declared',()=>{
 const x=demo(),a=opts(x,{appuntamenti:false,pause:true}),z=r(x,a);assert.equal(z.robusta,false);
 assert.equal(z.nominale.compensoCents,z.base.compensoCents);
});
