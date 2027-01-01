import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULTS,makeEnv,normalizeTrip,validateTrip,evaluate,legs,dayIndex} from '../engine.js';
import {piano72} from '../piano72.mjs';
import {preparaPorto73,propostaPortoSnapshot73} from '../adattatorePorto73.mjs';
import {candidatoPorto73,configuraPorto73,analizzaPorto73} from '../porto73.mjs';
import {iso6346Check} from '../containers.js';
const data='2027-01-13',now=Date.parse('2027-01-12T10:00:00+01:00'),meta={verificato:true,fonte:'fixture: rilascio confermato',rilevatoIl:new Date(now).toISOString()};
const LOC=[{id:'MAG',nome:'Piazzale',tipo:'deposito',orari:{'*':[[360,1200]]}},{id:'CT',nome:'CO.NA.TE.CO. (orari sintetici)',tipo:'terminal',porto:'NA',orari:{'*':[[360,1080]],'5':[[360,720]]}},{id:'TFG',nome:'Terminal Flavio Gioia (orari sintetici)',tipo:'terminal',porto:'NA',orari:{'*':[[360,1080]],'5':[[360,1080]]}},{id:'CLI',nome:'Cliente demo',tipo:'cliente',orari:{'*':[[360,1200]]}}],TT=Object.fromEntries(LOC.map(a=>[a.id,Object.fromEntries(LOC.map(b=>[b.id,a.id===b.id?0:15]))]));
const cfg={...DEFAULTS,portService:10,navettaValue:0},env=makeEnv(LOC,TT,{dwell:t=>({min:t.mag64?10:60})});
const D=(n=3)=>Array.from({length:n},(_,i)=>({id:'D'+(i+1),nome:'Autista '+(i+1),base:'MAG',formati:['40'],compagnie:['MSC'],semirimorchio:false}));
const number=i=>{const s='TSTU'+(460000+i);return s+iso6346Check(s);};
const P=(i,tipo,ora,o={})=>{const id='P'+i,pieno=tipo.includes('_pieno_'),viaggio=tipo.endsWith('_viaggio'),d=o.data??data;
 return {id,uid:'U-'+id,uv:2,cliente:'Piazzale',servizio:'Lavorato Porto',tipo:'diretto',operazione:pieno?'scarico':'carico',ritiro:o.terminal??'CT',destinazione:'MAG',riconsegna:'MAG',data:d,ora,compagnia:'MSC',formato:'40',container:number(i),valore:null,porto73:{tipo,ciclo:'RIT-'+i,pienoVuoto:pieno?'pieno':'vuoto',destinazione:'MAG',rifAutorizzazione:'REL-'+i,apertura:d+'T06:00',cutoff:d+'T18:00',servizioMin:10,...(viaggio?{viaggioSuccessivo:'V'+i,uidSuccessivo:'U-V'+i}:{}),...o.porto73}};
};
const V=(i,o={})=>({id:'V'+i,uid:'U-V'+i,uv:2,cliente:'Cliente demo',tipo:'diretto',operazione:'carico',ritiro:'MAG',destinazione:'CLI',riconsegna:'CT',data,ora:'13:00',compagnia:'MSC',formato:'40',container:number(i),valore:20,...o});
const rate={id:'normale',cliente:'Cliente demo',sede:'CLI',servizio:'diretto',trasfertaCents:2000,extraCents:0,...meta};
const source=(ps,vs=[],options={})=>{
 const obs=ps.map(t=>({id:'OBS-'+t.id,tipo:'container',origine:'reale',cid:t.container,ts:now,dati:{numero:t.container,compagnia:t.compagnia,formato:t.formato,pienoVuoto:t.porto73.pienoVuoto,direzione:t.operazione==='carico'?'export':'import',posizione:t.ritiro,stato:'disponibile_terminal',dispConfermata:t.data+'T06:00'}}));
 const ritiriPorto=ps.map(t=>({viaggio:t.id,uid:t.uid,container:t.container,ciclo:t.porto73.ciclo,terminal:t.ritiro,destinazione:t.destinazione,data:t.data,tipoMovimento:t.porto73.tipo,pienoVuoto:t.porto73.pienoVuoto,ritiroAutorizzato:true,rifAutorizzazione:t.porto73.rifAutorizzazione,osservazioneContainer:'OBS-'+t.id,apertura:t.porto73.apertura,cutoff:t.porto73.cutoff,servizioMin:t.porto73.servizioMin,viaggioSuccessivo:t.porto73.viaggioSuccessivo??null,uidSuccessivo:t.porto73.uidSuccessivo??null,...meta}));
 const posizioni=[...new Map(ps.map(t=>{const fascia=t.ora<'12:00'?'M':'P',key=JSON.stringify([t.data,fascia,t.ritiro]);return[key,{id:'POS1',data:t.data,fascia,terminal:t.ritiro,capienza:ps.length,...meta}];})).values()];
 const selezioni=ps.map(t=>({viaggio:t.id,uid:t.uid,container:t.container,ciclo:t.porto73.ciclo,data:t.data,fascia:t.ora<'12:00'?'M':'P',terminal:t.ritiro,posizione:'POS1',...meta}));
 return {S:{trips:[...ps,...vs],sospesi:[],drivers:D(),locks:{}},obs,navi:[],now,snapshot:{tipo:'simulazione',revisione:'fixture',osservatoIl:new Date(now).toISOString(),completo:true},env,cfg,magazzino:'MAG',fasce:{M:{da:'06:00',a:'12:00'},P:{da:'12:00',a:'18:00'}},scenariRischio:[{id:'stress',fonte:'ipotesi',guidaPct:15,servizioPct:20}],posizioni,selezioni,ritiriPorto,regimeCompleto:true,...options};
};
const plan=(fonte,extra={})=>propostaPortoSnapshot73({fonte,input:{economia:{tariffe:[rate]},maxTentativi:60,...extra}});
const reason=(r,c)=>assert.ok(r.diagnostica.some(d=>d.errors.some(e=>e.codice===c)),JSON.stringify(r.diagnostica));
test('ritiro espresso: motore spento rifiuta, pieno e vuoto non cambiano stato lungo la tratta',()=>{
 for(const tipo of ['ritiro_vuoto_magazzino','ritiro_pieno_magazzino','ritiro_vuoto_viaggio','ritiro_pieno_viaggio']){
  const t=normalizeTrip(P(1,tipo,'07:00')),e={...env,porto73Attivo:true};assert.ok(validateTrip(t,env).some(x=>x[0]==='RITIRO_PORTO73'));assert.deepEqual(validateTrip(t,e),[]);
  assert.equal(legs(t,e,cfg).L.length,1);assert.equal(legs(t,e,cfg).L[0].pv,t.porto73.pienoVuoto);
  const a=evaluate(D(1)[0],[t],e,cfg);assert.equal(a.ok,true,a.reason);assert.equal(a.per[0].fineRitiroPorto,dayIndex(data)*1440+430);assert.equal(a.seg.filter(x=>x.k==='guida-carico').length,1);
 }
});
test('due ritiri vuoto/pieno in una fascia e un viaggio ordinario successivo = €35, stesso container non raddoppiato',()=>{
 const ps=[P(1,'ritiro_pieno_magazzino','07:00'),P(2,'ritiro_vuoto_viaggio','09:00')],vs=[V(2)],f=source(ps,vs),d=D(1);f.S.drivers=d;
 const before=JSON.stringify(f),r=plan(f);assert.equal(r.ok,true,r.motivo+':'+r.proposta?.dettaglio);assert.equal(r.proposta.piano.kpi.assigned,3);assert.equal(r.proposta.economia.programmatoCents,3500);assert.equal(r.proposta.porto73.posizioni.length,1);assert.equal(r.proposta.porto73.miste,1);assert.deepEqual(r.proposta.economia.righe.filter(x=>x.portoCents!=null).map(x=>x.portoCents),[1500,0]);assert.equal(JSON.stringify(f),before);
});
test('ritiro pieno per viaggio: passaggio verificato a un altro autista, mai doppio uso simultaneo',()=>{
 const ps=[P(1,'ritiro_pieno_viaggio','07:00')],v=V(1,{operazione:'scarico',mag64:{tipo:'consegna',magazzino:'MAG',ciclo:'SUCCESSIVO'},sedeTariffaria:'CLI',servizioTariffario:'diretto',riconsegna:'CT',ora:'13:00'}),f=source(ps,[v]),r=plan(f);assert.equal(r.ok,true,r.motivo+':'+r.proposta?.dettaglio);assert.equal(r.proposta.piano.kpi.assigned,2);assert.equal(r.proposta.economia.programmatoCents,3500,'tariffa ordinaria esplicita, senza inventare importi');
 const a=r.proposta.piano.byDriver.flatMap(g=>g.ev.per).find(p=>p.id==='P1'),b=r.proposta.piano.byDriver.flatMap(g=>g.ev.per).find(p=>p.id==='V1');assert.ok(a.end<=b.begin);
});
test('ritiri in entrambe le fasce, 4 container, €30 totali',()=>{
 const ps=[P(1,'ritiro_vuoto_magazzino','07:00'),P(2,'ritiro_pieno_magazzino','09:00'),P(3,'ritiro_pieno_magazzino','13:00'),P(4,'ritiro_vuoto_magazzino','15:00')],f=source(ps);f.S.drivers=D(1);
 const r=plan(f);assert.equal(r.ok,true,r.motivo+':'+r.proposta?.dettaglio);assert.equal(r.proposta.piano.kpi.assigned,4);assert.equal(r.proposta.economia.programmatoCents,3000);assert.equal(r.proposta.porto73.giornate[0].modo,'giornata_intera');
});
test('autorizzazione mancante, revoca o disponibilità presunta non generano una quota',()=>{
 for(const mode of ['missing','revoked','presumed','stale']){const f=source([P(1,'ritiro_vuoto_magazzino','07:00')]);if(mode==='missing')f.ritiriPorto=[];if(mode==='revoked')f.ritiriPorto[0].ritiroAutorizzato=false;if(mode==='presumed')delete f.obs[0].dati.dispConfermata;if(mode==='stale')f.ritiriPorto[0].osservazioneContainer='vecchia';const r=plan(f);assert.ok(r.diagnostica[0].errors.length);assert.equal(r.proposta?.piano?.kpi.assigned??0,0);}
});
test('passaggio al viaggio mancante, container impegnato o precedente non disponibile: no duplicate',()=>{
 const t=P(1,'ritiro_vuoto_viaggio','07:00');reason(preparaPorto73(source([t])),'PASSAGGIO_VIAGGIO_NON_VERIFICATO73');
 const f=source([t],[V(1),V(2,{container:t.container})]);reason(preparaPorto73(f),'CONTAINER_IMPEGNATO73');
 const g=source([t],[V(1)]);g.ritiriPorto[0].ritiroAutorizzato=false;const r=plan(g);assert.equal(r.proposta.piano.kpi.assigned,0);assert.ok(r.proposta.piano.unassigned.some(v=>v.id==='V1'&&v.code==='RITIRO_PRECEDENTE_NON_VERIFICATO73'));
});
test('cutoff ritiro al gate: consegna a piazzale può finire dopo cutoff se il gate ha rilasciato in tempo',()=>{
 const t=P(1,'ritiro_vuoto_magazzino','07:00',{porto73:{cutoff:data+'T07:10'}}),n=normalizeTrip(t),ev=evaluate(D(1)[0],[n],{...env,porto73Attivo:true},cfg);assert.equal(ev.ok,true,ev.reason);assert.ok(ev.per[0].end>dayIndex(data)*1440+430);assert.equal(ev.per[0].fineRitiroPorto,dayIndex(data)*1440+430);
 const late=P(1,'ritiro_vuoto_magazzino','07:00',{porto73:{cutoff:data+'T07:09'}});assert.equal(evaluate(D(1)[0],[normalizeTrip(late)],{...env,porto73Attivo:true},cfg).code,'RITIRO_PORTO_CUTOFF73');
});
test('Sabato: terminal distinti con orari IPOTETICI, gate chiuso vs rilascio valido; extra sabato porto da verificare',()=>{
 const sab='2027-01-16',t=P(1,'ritiro_pieno_magazzino','13:00',{data:sab,terminal:'CT'}),f=source([t]),r=plan(f);reason(r,'SEQUENZA_RITIRO_NON_FATTIBILE73');assert.equal(r.proposta.piano.kpi.assigned,0);
 const t2=P(2,'ritiro_vuoto_magazzino','13:00',{data:sab,terminal:'TFG'}),s=plan(source([t2]));assert.equal(s.ok,true,s.motivo+':'+s.proposta?.dettaglio);assert.equal(s.proposta.piano.kpi.assigned,1);assert.equal(s.proposta.economia.righe[0].portoCents,1500);assert.equal(s.proposta.economia.righe[0].portoSabatoCents,null);assert.equal(s.proposta.economia.programmatoCents,null);
});
test('posizione mancante: nessuna prova e nessun inserimento automatico',()=>{
 const f=source([P(1,'ritiro_vuoto_magazzino','07:00')]);f.selezioni=[];const r=plan(f);reason(r,'POSIZIONE_DA_VERIFICARE73');assert.equal(r.proposta.piano.kpi.assigned,0);
});
test('ritiro senza nuova modalità esplicita: nessun riconoscimento automatico',()=>{
 const f=source([P(1,'ritiro_vuoto_magazzino','07:00')]);f.regimeCompleto=false;const r=plan(f);reason(r,'RITIRO_FONTE_NON_VERIFICATA73');assert.equal(r.proposta.piano.kpi.assigned,0);
});
test('ritiro vuoto + ritiro pieno + consegna pieno precedente nella stessa posizione: una sola quota €15',()=>{
 const ps=[P(1,'ritiro_vuoto_magazzino','07:00'),P(2,'ritiro_pieno_magazzino','09:00')],f=source(ps);f.S.drivers=D(1);
 const prep=preparaPorto73(f),e={id:'X',uid:'U-X',cliente:'Piazzale',servizio:'Lavorato Porto',tipo:'diretto',recupero:true,operazione:'carico',ritiro:'MAG',destinazione:'CT',riconsegna:'CT',mag64:{tipo:'porto',ciclo:'EXP-CICLO',magazzino:'MAG'},container:number(3),booking:'BK-EXP',accettazione:{apertura:data+'T06:00',cutoff:data+'T12:00'},data,ora:'10:30',compagnia:'MSC',formato:'40',valore:null};
 prep.economiaPorto.attestazioni.push({viaggio:e.id,container:e.container,ciclo:e.mag64.ciclo,magazzino:'MAG',terminal:'CT',booking:e.booking,data,fascia:'M',posizione:'POS1',presente:true,depositoCompletato:true,accettazione:'accettato',fonteAccettazione:'Porti LTS',apertura:e.accettazione.apertura,cutoff:e.accettazione.cutoff,terminalLoc:env.loc.CT,...meta});
 // Here the export proof is explicit from a synthetic fixture; prior Phase 2
 // integration tests already exercise the actual export booking/warehouse operations.
 const r=piano72({trips:[...prep.trips,e],drivers:D(1),env,cfg,oggi:prep.oggi,economia:{porto73:prep.economiaPorto},maxTentativi:30});
 assert.equal(r.ok,true,r.motivo+':'+r.dettaglio);assert.equal(r.piano.kpi.assigned,3);assert.equal(r.economia.programmatoCents,1500);assert.equal(r.porto73.posizioni.length,1);assert.equal(r.economia.righe.filter(x=>x.portoCents===1500).length,1);
});
test('Sabato: componente porto non confermata non annulla extra ordinario esplicito, non somma €50',()=>{
 const sab='2027-01-16',t=P(1,'ritiro_vuoto_magazzino','07:00',{data:sab}),v=V(2,{data:sab,ora:'13:00',riconsegna:'TFG',extraDettaglio:{...meta,servizi:['sabatoTrasferta']}}),f=source([t],[v]);f.S.drivers=D(1);
 const r=plan(f,{economia:{tariffe:[rate],regoleExtra:[{...rate,id:'sabato',codice:'sabatoTrasferta',extraCents:5400}]}});
 assert.equal(r.ok,true,r.motivo+':'+r.proposta?.dettaglio);assert.equal(r.proposta.piano.kpi.assigned,2);
 const a=r.proposta.economia.righe.find(x=>x.id===t.id),b=r.proposta.economia.righe.find(x=>x.id===v.id);
 assert.equal(a.portoCents,1500);assert.equal(a.portoSabatoCents,null);assert.equal(b.extraCents,5400);assert.equal(b.nettoCents,7400);assert.equal(r.proposta.economia.programmatoCents,null);
});
test('stessa fascia, terminal diversi in sequenza: la quota resta una sola',()=>{
 const f=source([P(1,'ritiro_vuoto_magazzino','07:00',{terminal:'CT'}),P(2,'ritiro_pieno_magazzino','09:00',{terminal:'TFG'})]);f.S.drivers=D(1);
 const r=plan(f);assert.equal(r.ok,true,r.motivo+':'+r.proposta?.dettaglio);assert.equal(r.proposta.piano.kpi.assigned,2);assert.equal(r.proposta.porto73.posizioni.length,2);assert.equal(r.proposta.economia.programmatoCents,1500);assert.equal(r.proposta.porto73.voci.filter(x=>x.cents===1500).length,1);
});
test('passaggio al successivo viaggio non deve peggiorare neppure sotto stress',()=>{
 const f=source([P(1,'ritiro_vuoto_viaggio','07:00')],[V(1)]);f.S.drivers=D(1);const r=plan(f);assert.equal(r.ok,true);assert.ok(r.proposta.porto73.rischio[0].righe.find(x=>x.id==='V1').passaggio===0);
});

import {conCalendarioTerminal73} from '../calendarioTerminal73.mjs';
test('snapshot: orari dichiarati CT/TFG/SCT, ritiro non dichiarato resta escluso, sabato SCT fino 13',()=>{
 const loc=LOC.map(l=>l.id==='CT'?{...l,nome:'CONATECO',orari:{'*':[[0,1440]]}}:l.id==='TFG'?{...l,nome:'TFG',orari:{'*':[[0,1440]]}}:l).concat([{id:'SCT',nome:'SCT',tipo:'terminal',porto:'SA'}]);const tt=Object.fromEntries(loc.map(a=>[a.id,Object.fromEntries(loc.map(b=>[b.id,a.id===b.id?0:15]))]));
 const e=conCalendarioTerminal73(makeEnv(loc,tt,{dwell:t=>({min:t.mag64?10:60})}),{associazioni:[{id:'CT',calendario:'conateco'},{id:'TFG',calendario:'tfg'},{id:'SCT',calendario:'sct'}],magazzini:['MAG']});
 const f=source([P(1,'ritiro_pieno_magazzino','07:00'),P(2,'ritiro_pieno_magazzino','08:00',{terminal:'TFG'}),P(3,'ritiro_vuoto_magazzino','12:05',{terminal:'SCT',data:'2027-01-16'})],[],{env:e});
 const r=plan(f);assert.equal(r.ok,true,r.motivo+':'+r.proposta?.dettaglio);assert.equal(r.proposta.piano.kpi.assigned,2);assert.ok(r.proposta.piano.unassigned.some(x=>x.id==='P2'));assert.equal(r.diagnostica.find(x=>x.id==='P2').stato,'da_verificare');assert.equal(r.proposta.economia.righe.find(x=>x.id==='P3').portoCents,1500);assert.equal(r.proposta.economia.righe.find(x=>x.id==='P3').portoSabatoCents,null);
});
