import test from 'node:test';import assert from 'node:assert/strict';
import {pianificaFlotta73 as plan,DE_MATTEIS_TIPICO73 as typical} from '../flotta73.mjs';
import {fixtureFlotta73 as fixture} from '../prototipi/operativo73/flotta-fixture.mjs';
test('standard De Matteis is 2x4, explicitly not confirmed',()=>{assert.deepEqual(typical.map(x=>[x.ora,x.container,x.confermato]),[[480,2,false],[600,2,false],[720,2,false],[960,2,false]]);});
test('fleet plan enforces distinct drivers and shared assets, no mutation or assignment',()=>{let proposals=0;for(let i=0;i<30;i++){const f=fixture(i),before=JSON.stringify(f),r=plan(f);assert.equal(r.motivo,null);assert.equal(r.assegna,false);assert.equal(JSON.stringify(f),before);assert.equal(r.proposte.length+r.esclusi.length,25);assert.equal(new Set(r.proposte.map(p=>p.autista)).size,r.proposte.length);const res=r.proposte.flatMap(p=>p.risorse);assert.equal(new Set(res).size,res.length);for(const s of r.slot)assert.ok(s.occupati+s.proposti<=s.capienza);for(const p of r.proposte){assert.equal(p.assegna,false);assert.equal(p.orePregresseDaVerificare,true);if(p.cliente==='De Matteis')assert.ok(p.slot&&p.slot.container===1);}proposals+=r.proposte.length;}assert.ok(proposals>0);});
test('no confirmed slots => no De Matteis, no effect on other clients',()=>{for(let i=0;i<12;i++){const f=fixture(i),r=plan({...f,slot:[]});assert.ok(r.proposte.every(p=>p.cliente!=='De Matteis'));}});
test('full slots preserve existing occupancy; missing exact confirmation cannot be inferred',()=>{for(let i=0;i<12;i++){const f=fixture(i),r=plan({...f,slot:f.slot.map(s=>({...s,occupati:s.capienza}))});assert.ok(r.proposte.every(p=>p.cliente!=='De Matteis'));assert.ok(r.slot.every(s=>s.proposti===0));const noProof=plan({...f,candidati:f.candidati.map(p=>({...p,posizioni:[]}))});assert.ok(noProof.proposte.every(p=>p.cliente!=='De Matteis'));}});
test('duplicate slot or candidate, unconfirmed date and invalid capacity fail closed',()=>{const f=fixture(0);assert.equal(plan({...f,slot:[...f.slot,f.slot[0]]}).motivo,'SLOT_DA_VERIFICARE');assert.equal(plan({...f,slot:f.slot.map(s=>({...s,confermato:false}))}).motivo,'SLOT_DA_VERIFICARE');assert.equal(plan({...f,candidati:[...f.candidati,f.candidati[0]]}).motivo,'CANDIDATO_DUPLICATO_O_AMBITO');assert.equal(plan({...f,slot:f.slot.map(s=>({...s,occupati:3}))}).motivo,'SLOT_DA_VERIFICARE');});
test('absence is never allocated, appointments checked and fixed original preserved unless explicit offer',()=>{for(let i=0;i<20;i++){const f=fixture(i),r=plan(f);for(const p of r.proposte){const q=f.candidati.find(c=>c.x.id===p.id);assert.ok(!q.x.driver.indisponibile.includes(f.data));if(p.offerta)assert.ok(q.offerte.some(o=>o.riferimento===p.offerta));if(p.slot){const o=q.offerte.find(o=>o.riferimento===p.offerta);assert.equal(p.slot.ora,o?.tipo==='appuntamento'?o.ora:q.x.cliente.appuntamento.ora);}}}});
import {memoriaSlot73 as memoria} from '../memoriaSlot73.mjs';
test('memory refuses to reuse a previous date, site, revoked or ambiguous revision',()=>{
 const f=fixture(0),s={...f.slot[0],stato:'confermato',revisione:1},query={cliente:s.cliente,sede:s.sede,data:s.data};
 assert.equal(memoria([s],query).slot.length,1);assert.equal(memoria([s],{...query,data:'2027-01-14'}).slot.length,0);
 assert.equal(memoria([s],{...query,sede:'ALTRA-SEDE'}).slot.length,0);
 const rev={...s,riferimento:'REV',revisione:2,stato:'revocato'};
 assert.equal(memoria([rev,s],query).slot.length,0);assert.equal(memoria([s,{...s,riferimento:'ALTRO'}],query).motivo,'REVISIONE_AMBIGUA');
 const newRecord={...s,riferimento:'NUOVO',revisione:3,occupati:2};
 assert.equal(memoria([s,rev,newRecord],query).slot[0].occupati,2);
});
test('fairness only with complete comparable evidence, never missing as zero',()=>{const f=fixture(3);assert.equal(plan(f).equitaDisponibile,true);assert.ok(plan(f).proposte.length>=plan(f).baselineProposte);assert.equal(plan({...f,candidati:f.candidati.map(p=>({...p,storico:null}))}).equitaUsata,false);});
import {verificaRiposiIntermedi73 as riposi} from '../conformitaLavoro73.mjs';
test('EU work break is independent from driving break; attendance and unloading are work',()=>{
 const s=(k,from,to)=>({k,from,to});
 assert.equal(riposi([s('guida-carico',0,120),s('servizio',120,361),s('pausa',361,406)]).motivo,'LAVORO_CONTINUO_OLTRE_6H');
 assert.equal(riposi([s('servizio',0,360),s('pausa',360,405),s('guida-vuoto',405,585)]).ok,true);
 assert.equal(riposi([s('servizio',0,300),s('pausa',300,315),s('servizio',315,435)]).motivo,'RIPOSO_INTERMEDIO_INSUFFICIENTE');
 assert.equal(riposi([s('servizio',0,300),s('pausa',300,315),s('servizio',315,435),s('pausa',435,450),s('servizio',450,500)]).ok,true);
 assert.equal(riposi([s('servizio',0,300),s('disponibilita',300,360)]).motivo,'ATTIVITA_DA_VERIFICARE');
});
