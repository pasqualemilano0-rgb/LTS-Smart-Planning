import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULTS,normalizeTrip,evaluate,makeEnv} from '../engine.js';
import {compensiPorto38,finestraServizio38,pauseDaVerificare38} from '../operativo38.mjs';
import {dayEarn,stimaCompensoPlancia} from '../v40.js';
const date='2027-01-11',day=Date.parse(date+'T00:00:00Z')/864e5,abs=m=>day*1440+m;
const t=(id,ora,extra={})=>({id,data:date,ora,cliente:'Test',compagnia:'X',formato:'40',tipo:'diretto',operazione:'carico',ritiro:'D',destinazione:'C',riconsegna:'P',valore:20,...extra});
const port=(id,ora,extra={})=>t(id,ora,{valore:null,servizio:'Lavorato Porto',...extra});
const p=(id,a,b)=>({id,begin:abs(a),end:abs(b)});
const check=(ts,ps,expected)=>{const snap=JSON.stringify(ts);assert.equal(compensiPorto38(ts,ps,[]),expected);assert.equal(JSON.stringify(ts),snap);return ps;};
test('porto AM e viaggio PM: 15+20, la stessa stima nel calendario e plancia',()=>{
 const ts=[port('a','08:00'),t('b','14:00')],ps=check(ts,[p('a',480,630),p('b',840,960)],15);
 assert.equal(dayEarn(ps,id=>ts.find(t=>t.id===id).valore,[],day,0),35);
 assert.deepEqual(stimaCompensoPlancia({per:ps,day,originali:ts,tripOf:id=>ts.find(t=>t.id===id)}),{stato:'stimato',valore:35});
});
test('due movimenti mattina e due pomeriggio: 30, mai quattro quote',()=>{
 const ts=[port('a','08:00'),port('b','10:00'),port('c','14:00'),port('d','16:00')],ps=check(ts,[p('a',480,540),p('b',600,660),p('c',840,900),p('d',960,1020)],30);
 assert.deepEqual(ps.map(x=>x.porto38Euro),[15,0,15,0]);
});
test('due navette esplicite nello stesso AM: 15',()=>{
 const ts=[t('a','08:00',{regimePorto38:'navetta',valore:null}),t('b','10:00',{regimePorto38:'navetta',valore:null})];assert.deepEqual(check(ts,[p('a',480,540),p('b',600,660)],15).map(x=>x.porto38Euro),[15,0]);
});
test('cambio fascia, giornata mista sovrapposta, importo registrato: non indovinare o sommare',()=>{
 let ts=[port('a','11:30')];let ps=check(ts,[p('a',690,750)],0);assert.equal(ps[0].porto38Incerto,true);
 ts=[port('a','08:00'),t('b','10:00')];ps=check(ts,[p('a',480,540),p('b',600,660)],0);assert.equal(ps[0].porto38Incerto,true);
 ts=[port('a','08:00',{valore:15}),port('b','14:00')];ps=check(ts,[p('a',480,540),p('b',840,900)],0);assert.equal(ps[1].porto38Incerto,true);
});
test('dati passati, tariffa LTS e porto non classificato non vengono stimati',()=>{
 const ts=[port('a','08:00',{esec:'completato'}),port('b','14:00',{vlts:true}),t('c','16:00',{valore:null})];const ps=check(ts,[p('a',480,540),p('b',840,900),p('c',960,1020)],0);assert.equal(ps[0].porto38Euro,undefined);assert.equal(ps[1].porto38Incerto,true);assert.equal(ps[2].porto38Euro,undefined);
});
const L=[{id:'D',tipo:'deposito',nome:'Piazzale',orari:{'*':[[420,1080]]},pausaConsentita38:true},{id:'C',tipo:'cliente',nome:'Cliente',orari:{'*':[[420,1080]]}},{id:'P',tipo:'terminal',nome:'TFG',porto:'NA',orari:{'*':[[420,720]]},ingresso:0,uscita:30}];
const driver={id:'A',base:'D',formati:['40'],compagnie:[]},cfg={...DEFAULTS,operativo38:true,navettaValue:0,tolerance:0},env=makeEnv(L,{D:{C:20,P:30},C:{P:20,D:20},P:{C:20,D:30}},{dwell:()=>({min:60,source:'test'})});
test('intervallo completo, chiusura intermedia, ultimo ingresso e limite esatto',()=>{
 const l={orari:{'*':[[420,720],[780,1080]]},ultimoIngresso:{'*':990}};
 assert.equal(finestraServizio38(l,abs(680),abs(720)).ok,true);
 assert.equal(finestraServizio38(l,abs(690),abs(721)).ok,false);
 assert.equal(finestraServizio38(l,abs(1000),abs(1010)).ok,false);
 assert.equal(finestraServizio38({...l,ultimoIngresso:{}},abs(710),abs(790)).ok,false);
 assert.equal(finestraServizio38({...l,chiusure:[{data:date,da:500,a:510}]},abs(480),abs(540)).ok,false);
 assert.equal(finestraServizio38({},abs(480),abs(540)).noData,true);
});
test('TFG: arrivo prima delle 12 ma fine dopo le 12, proposta respinta',()=>{
 const r=evaluate(driver,[normalizeTrip(t('a','09:50'))],env,cfg);
 assert.equal(r.ok,true);
 const late=evaluate(driver,[normalizeTrip(t('a','10:00'))],env,cfg);
 assert.equal(late.ok,false);assert.equal(late.code,'PORTO_CHIUSO');
});
test('cut-off conservativo: arrivo entro il limite ma fine prevista oltre, proposta respinta',()=>{
 const r=evaluate(driver,[normalizeTrip(t('a','08:00',{accettazione:{cutoff:date+'T09:50'}}))],env,cfg);
 assert.equal(r.ok,false);assert.equal(r.code,'ACCETTAZIONE_CUTOFF');
});
test('lavoro continuativo: pausa proposta prima di superare 6h, non dichiarata effettuata',()=>{
 const all=L.map(l=>({...l,orari:{'*':[[0,1440]]}}));const e=makeEnv(all,env.tt,{dwell:()=>({min:300,source:'test'})});
 const r=evaluate(driver,[normalizeTrip(t('a','08:00'))],e,cfg);
 assert.ok(r.ok,JSON.stringify(r));assert.ok(r.seg.some(x=>x.k==='pausa'&&x.daVerificare38));assert.ok(pauseDaVerificare38({byDriver:[{driver,ev:r}]}).length);
});
test('permanenza indivisibile >6h: non inventa un riposo durante il carico',()=>{
 const e=makeEnv(L,env.tt,{dwell:()=>({min:420,source:'test'})});
 const r=evaluate(driver,[normalizeTrip(t('a','07:00'))],e,cfg);assert.equal(r.code,'PAUSA_LAVORO');
});
test('regime ordinario conserva tariffa e non accredita automaticamente un porto attraversato',()=>{
 const r=evaluate(driver,[normalizeTrip(t('a','08:00'))],env,cfg);assert.ok(r.ok);assert.equal(r.earn,20);assert.equal(r.per[0].porto38Euro,undefined);
});
test('porto già completato per stesso autista-giorno: importo da verificare, non duplicato',()=>{
 const ts=[port('a','14:00')],ps=[p('a',840,900)];
 assert.equal(compensiPorto38(ts,ps,[],{driver:'A',storico:[{giorno:day,autista:'A'}]}),0);assert.equal(ps[0].porto38Incerto,true);
 const next=[p('a',840,900)];assert.equal(compensiPorto38(ts,next,[],{driver:'B',storico:[{giorno:day,autista:'A'}]}),15);
});
test('conferma pause vale solo per intervalli della stessa proposta e non certifica riposo effettuato',async()=>{
 const {firmaPause38,pauseConfermate38}=await import('../operativo38.mjs');const plan={byDriver:[{driver,ev:{seg:[{k:'pausa',from:abs(600),to:abs(645),daVerificare38:true,a:'D'}]}}]};
 assert.equal(pauseConfermate38(plan),false);plan.pause38Conferma=firmaPause38(plan);assert.equal(pauseConfermate38(plan),true);plan.byDriver[0].ev.seg[0].to++;assert.equal(pauseConfermate38(plan),false);
});
test('porzione di lavoro non può essere attestata come pausa soltanto dal sito',()=>{
 const all=L.map(l=>({...l,pausaConsentita38:true,orari:{'*':[[0,1440]]}}));const e=makeEnv(all,env.tt,{dwell:()=>({min:300,source:'test'})});
 const r=evaluate(driver,[normalizeTrip(t('a','08:00'))],e,cfg);assert.ok(r.ok);assert.ok(r.seg.some(x=>x.k==='pausa'&&x.daVerificare38&&x.sedePausa38));
});
