import test from 'node:test';
import assert from 'node:assert/strict';
import {propostaIntegrata73,propostaIntegrataLocale73} from '../integrata73.mjs';
import {fixtureIntegrata73,demoIntegrata73} from '../prototipi/integrata73/fixture.mjs';
test('unica anteprima: 25 autisti (24 assenti), due ritiri SCT + trasferta, fascia una sola, attesa 45 minuti meno',()=>{
 const x=fixtureIntegrata73(),before=JSON.stringify(x),r=propostaIntegrata73(x);
 assert.ok(r.ok,r.motivo);assert.equal(r.stato,'proposta');assert.equal(r.solaLettura,true);
 assert.equal(r.riepilogoFasi.assegnati,3);assert.equal(r.riepilogoFasi.compensoCents,3500);
 assert.equal(r.riepilogoFasi.attese.attesaPrimaMin-r.riepilogoFasi.attese.attesaDopoMin,45);
 assert.equal(r.proposta.piano.byDriver.filter(g=>g.trips.length).length,1);assert.equal(r.proposta.assegnazioni.V3,'D1');
 assert.equal(r.proposta.piano.byDriver[0].trips.find(t=>t.id==='V3').ora,'12:15');
 assert.equal(r.proposta.porto73.voci.filter(x=>x.cents===1500).length,1);
 assert.ok(r.riepilogoFasi.posizionamenti);assert.ok(r.riepilogoFasi.capacita);
 assert.equal(r.calibrazione.aggiornaMotore,false);assert.equal(r.calibrazione.candidati.length,0);
 assert.equal(JSON.stringify(x),before);
});
test('revoca prima del planner: nessun ritiro fantasma; terminal non associato blocca anche consegna ordinaria',()=>{
 const r=demoIntegrata73('revoca');assert.ok(r.ok);assert.equal(r.riepilogoFasi.assegnati,2);assert.ok(r.proposta.piano.unassigned.some(t=>t.id==='P2'));assert.equal(r.diagnostica.find(d=>d.id==='P2').stato,'da_verificare');
 const c=demoIntegrata73('chiuso');assert.ok(c.ok);assert.equal(c.riepilogoFasi.assegnati,0);
});
test('autista assente: nessun assegnato; slot fisso resta alle 13',()=>{
 const a=demoIntegrata73('assente');assert.ok(a.ok);assert.equal(a.riepilogoFasi.assegnati,0);
 const b=demoIntegrata73('fisso');assert.ok(b.ok);assert.equal(b.riepilogoFasi.attese.mosse.length,0);assert.equal(b.proposta.piano.byDriver[0].trips.find(t=>t.id==='V3').ora,'13:00');
});
test('la calibrazione non trasforma neanche un campione osservato sufficiente in nuove durate',()=>{
 const x=fixtureIntegrata73(),baseline=propostaIntegrata73(x);
 x.osservazioni={tipoDati:'osservati',righe:x.osservazioni.righe.slice(0,20).map(r=>({...r,tipoDati:'osservati',fonte:'operatore'}))};
 const r=propostaIntegrata73(x);assert.ok(r.ok);assert.ok(r.calibrazione.candidati.length>0);assert.equal(r.calibrazione.aggiornaMotore,false);
 assert.deepEqual(r.proposta.assegnazioni,baseline.proposta.assegnazioni);assert.deepEqual(r.proposta.metriche,baseline.proposta.metriche);assert.deepEqual(r.proposta.economia,baseline.proposta.economia);
 assert.ok(!Object.hasOwn(r.calibrazione,'righe'));
});
test('snapshot scaduto, approvazione e identità terminal errata: no-go, nessuna proposta',()=>{
 for(const mode of ['stale','approved','mapping','missing','drivers','legacy']){
  const x=fixtureIntegrata73();
  if(mode==='stale')x.fonte.snapshot.osservatoIl=new Date(x.fonte.now-300001).toISOString();
  if(mode==='approved')x.fonte.S.prog={approval:{hash:'fixture'}};
  if(mode==='mapping')x.calendario.associazioni[0].calendario='conateco';
  if(mode==='missing')delete x.calendario;
  if(mode==='drivers')x.input.drivers=[];
  if(mode==='legacy')x.fonte.navettaInclusaFascia=false;
  const r=propostaIntegrata73(x);assert.equal(r.ok,false,mode);assert.equal(r.proposta,null,mode);
 }
});
test('dataset malformato non viene simulato automaticamente, origine mista quarantinata',()=>{
 let x=fixtureIntegrata73();x.osservazioni.righe=null;assert.equal(propostaIntegrata73(x).motivo,'OSSERVAZIONI_NON_VALIDE73');
 x=fixtureIntegrata73();x.osservazioni.righe[0].tipoDati='osservati';const r=propostaIntegrata73(x);assert.ok(r.ok);assert.equal(r.calibrazione.invalidi,1);assert.equal(r.calibrazione.candidati.length,0);
});
test('lettore locale: nessuna via alternativa senza host di sola lettura valido',async()=>{
 const r=await propostaIntegrataLocale73({lettura:{stato:()=>({ready:false})}});assert.equal(r.ok,false);assert.equal(r.proposta,null);
});

import {memCore} from '../core60.mjs';
import {scheda,V,num,LOC,TT} from './scheda68.mjs';
import {chiaveBk} from '../booking68.mjs';
import {makeEnv,DEFAULTS} from '../engine.js';
test('navetta fisica piazzale→SCT pieno + SCT→piazzale vuoto, con booking e rilascio verificati: €15, non due trasferte',async()=>{
 const s=await scheda(memCore()),data='2027-01-13',bk={numero:'BK1',compagnia:'MSC',terminal:'NA',validoFino:'2027-01-31',qta:2,formato:'40',apertura:data+'T06:00',cutoff:data+'T18:00',fonte:'Porti LTS'},id=chiaveBk(bk);
 s.S.trips.push(V(1));s.S.drivers=[{id:'D1',nome:'Autista demo',base:'MAG',formati:['40'],compagnie:['MSC']}];
 await s.salva();await s.bk('salva',id,bk);await s.bk('ritiro',id,{uid:'u1',numero:num(1)});await s.bk('deposito',id,{uid:'u1'});
 s.t(1).esec='completato';await s.salva();await s.op('ingresso',num(1),{flusso:'export'});await s.op('accettaPieno',num(1),{stato:'accettato',fonte:'Porti LTS'});await s.op('porto',num(1),{data,ora:'07:00',conferma:true});
 const lp=s.S.trips.find(t=>t.mag64?.tipo==='porto'),x=fixtureIntegrata73(),f=x.fonte,pick=structuredClone(f.S.trips[1]),rel=structuredClone(f.ritiriPorto[1]),obs=structuredClone(f.obs[1]),meta={verificato:true,fonte:'fixture integrata',rilevatoIl:new Date(s.now).toISOString()};
 pick.ritiro='NA';pick.ora='09:30';rel.terminal='NA';Object.assign(rel,meta);obs.ts=s.now;obs.dati.posizione='NA';
 const loc=LOC.map(l=>l.id==='NA'?{...l,nome:'SCT',porto:'SA'}:l);
 const source={...f,S:{...structuredClone(s.S),trips:[...structuredClone(s.S.trips),pick]},obs:[...structuredClone(s.mem.obs),obs],now:s.now,snapshot:{tipo:'simulazione',revisione:'navetta-fixture',completo:true,osservatoIl:new Date(s.now).toISOString()},env:makeEnv(loc,TT),cfg:{...DEFAULTS,portService:10,navettaValue:10},ritiriPorto:[rel],posizioni:[{id:'POS1',data,fascia:'M',terminal:'NA',capienza:2,...meta}],selezioni:[{viaggio:lp.id,uid:lp.uid,container:lp.container,ciclo:lp.mag64.ciclo,data,fascia:'M',terminal:'NA',posizione:'POS1',...meta},{viaggio:pick.id,uid:pick.uid,container:pick.container,ciclo:pick.porto73.ciclo,data,fascia:'M',terminal:'NA',posizione:'POS1',...meta}]};
 const r=propostaIntegrata73({fonte:source,calendario:{associazioni:[{id:'NA',calendario:'sct'}],magazzini:['MAG']},input:{maxTentativi:20}});
 assert.ok(r.ok,r.motivo);assert.equal(r.riepilogoFasi.assegnati,2,JSON.stringify(r.diagnostica));assert.equal(r.riepilogoFasi.compensoCents,1500);assert.equal(r.proposta.porto73.voci.filter(t=>t.cents===1500).length,1);assert.equal(r.diagnostica.find(t=>t.id===lp.id).fonti.booking.usati,1);
});
import {fixtureFasce73} from '../prototipi/integrata73/fixture.mjs';
test('quattro ritiri nelle due fasce €30; sabato tiene quota base e totale sconosciuto separati',()=>{
 const r=propostaIntegrata73(fixtureFasce73());assert.ok(r.ok,r.motivo);assert.equal(r.riepilogoFasi.assegnati,4);assert.equal(r.riepilogoFasi.compensoCents,3000);
 const s=propostaIntegrata73(fixtureFasce73(true));assert.ok(s.ok,s.motivo);assert.equal(s.riepilogoFasi.assegnati,2);assert.equal(s.riepilogoFasi.compensoCents,null);assert.equal(s.riepilogoFasi.saldoDaVerificare,true);assert.equal(s.proposta.economia.righe.reduce((n,t)=>n+(t.portoCents??0),0),1500);
});
test('64 combinazioni: revoca, calendario, assenza, appuntamento fisso, budget zero e blocco manuale',()=>{
 let n=0;
 for(let mask=0;mask<64;mask++){
  const x=fixtureIntegrata73(),rev=!!(mask&1),unmapped=!!(mask&2),abs=!!(mask&4),fixed=!!(mask&8),zero=!!(mask&16),lock=!!(mask&32);
  if(rev)x.fonte.ritiriPorto[1].ritiroAutorizzato=false;
  if(unmapped)x.calendario.associazioni=x.calendario.associazioni.filter(a=>a.id!=='CT');
  if(abs)x.fonte.S.drivers[0].indisponibile=[x.fonte.S.trips[0].data];
  if(fixed)x.input.attese73.alternative=[];
  if(zero)x.input.attese73.maxTentativi=0;
  if(lock)x.fonte.S.locks={V3:'D1'};
  const r=propostaIntegrata73(x);
  if(lock&&(unmapped||abs)){assert.equal(r.ok,false,mask);assert.equal(r.proposta?.piano??null,null);n++;continue;}
  assert.ok(r.ok,mask+':'+r.motivo);assert.equal(r.riepilogoFasi.assegnati,unmapped||abs?0:rev?2:3,mask);
  if(!unmapped&&!abs){assert.equal(r.riepilogoFasi.compensoCents,3500,mask);assert.equal(r.proposta.piano.byDriver[0].trips.find(t=>t.id==='V3').ora,fixed||zero||lock?'13:00':'12:15',mask);}
  assert.equal(r.calibrazione.aggiornaMotore,false);n++;
 }
 assert.equal(n,64);
});
import {conCalendarioTerminal73} from '../calendarioTerminal73.mjs';
import {evaluate,normalizeTrip} from '../engine.js';
test('capacità residua prima delle alternative: recupero richiesta nel piano, poi slot anticipato con compenso integro',()=>{
 const x=fixtureIntegrata73(),env={...conCalendarioTerminal73(x.fonte.env,x.calendario),porto73Attivo:true},cfg={...x.fonte.cfg,navettaValue:0},trips=x.fonte.S.trips.slice(0,2).map(normalizeTrip);
 x.input.maxTentativi=1;
 x.input.pianoBase={cfg,byDriver:x.fonte.S.drivers.map((driver,i)=>({driver,trips:i?[]:trips,ev:evaluate(driver,i?[]:trips,env,cfg)})),unassigned:[{id:'V3',code:'CAPACITA',reason:'non assegnato'}]};
 const r=propostaIntegrata73(x);assert.ok(r.ok,r.motivo);assert.equal(r.riepilogoFasi.capacita.recuperati,1,JSON.stringify(r.riepilogoFasi));assert.equal(r.riepilogoFasi.assegnati,3);assert.equal(r.riepilogoFasi.compensoCents,3500);assert.equal(r.riepilogoFasi.attese.mosse.length,1);assert.equal(r.proposta.piano.byDriver[0].trips.find(t=>t.id==='V3').ora,'12:15');
});
test('sgancio/aggancio confermati nel modello, una trasferta esplicita e appuntamento ordinario flessibile: rotazione preservata',()=>{
 const x=fixtureIntegrata73(),f=x.fonte,t=f.S.trips.find(t=>t.id==='V3'),data=t.data,base={...t,container:null,cliente:'Cliente demo',operazione:'scarico',valore:20};
 const sg={...base,id:'SG',uid:'U-SG',tipo:'sgancio',ritiro:'CT',destinazione:'CLI',riconsegna:null,ora:'07:30'},ag={...base,id:'AG',uid:'U-AG',tipo:'diretto',recupero:true,ritiro:'CLI',destinazione:'CT',riconsegna:'CT',ora:'10:00'};
 f.S.trips=[sg,ag,t];f.obs=[];f.ritiriPorto=[];f.posizioni=[];f.selezioni=[];
 const rate=x.input.economia.tariffe[0];x.input.economia.tariffe.push({...rate,id:'sg',servizio:'sgancio'},{...rate,id:'ag',servizio:'aggancio',sede:'CLI'});
 x.input.economia.regoleRotazione=[{...rate,id:'rot',servizio:'rotazione',modo:'unica_stesso_autista',attribuzione:'sgancio'}];x.input.statoNumero={AG:'comunicato'};
 const env={...conCalendarioTerminal73(f.env,x.calendario),porto73Attivo:true},cfg={...f.cfg,navettaValue:0},ts=f.S.trips.map(normalizeTrip);
 x.input.pianoBase={cfg,byDriver:f.S.drivers.map((d,i)=>({driver:d,trips:i?[]:ts,ev:evaluate(d,i?[]:ts,env,cfg)})),unassigned:[]};
 const r=propostaIntegrata73(x);assert.ok(r.ok,r.motivo);assert.equal(r.riepilogoFasi.assegnati,3);assert.equal(r.proposta.rotazioni.length,1,JSON.stringify(r.proposta.rotazioni));assert.equal(r.proposta.economia.programmatoCents,4000);assert.equal(r.proposta.assegnazioni.SG,r.proposta.assegnazioni.AG);assert.equal(r.proposta.rotazioni[0].sgancio,'SG');assert.equal(r.proposta.rotazioni[0].aggancio,'AG');
});
import {fixtureScambio73} from '../prototipi/integrata73/fixture.mjs';
test('scambio Napoli–Salerno con prove da snapshot: 80 km sintetici a vuoto evitati, €35 per autista invariati',()=>{
 const x=fixtureScambio73(),f=x.fonte,env={...conCalendarioTerminal73(f.env,x.calendario),porto73Attivo:true},cfg=f.cfg,groups=f.S.drivers.map((d,i)=>{const ts=[f.S.trips[i+2],f.S.trips[i]].map(normalizeTrip);return {driver:d,trips:ts,ev:evaluate(d,ts,env,cfg)};});
 x.input.pianoBase={cfg,byDriver:groups,unassigned:[]};
 const r=propostaIntegrata73(x);assert.ok(r.ok,r.motivo);assert.equal(r.riepilogoFasi.assegnati,4,JSON.stringify(r.diagnostica));assert.equal(r.riepilogoFasi.posizionamenti.mosse,1,JSON.stringify(r.riepilogoFasi));assert.equal(r.riepilogoFasi.posizionamenti.primaMetri-r.riepilogoFasi.posizionamenti.dopoMetri,80000);assert.equal(r.riepilogoFasi.compensoCents,7000);
});
