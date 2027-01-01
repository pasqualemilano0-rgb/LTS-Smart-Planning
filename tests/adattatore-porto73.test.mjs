import test from 'node:test';
import assert from 'node:assert/strict';
import {memCore} from '../core60.mjs';
import {scheda,V,num,LOC,TT} from './scheda68.mjs';
import {chiaveBk,contatori} from '../booking68.mjs';
import {makeEnv,DEFAULTS} from '../engine.js';
import {preparaPorto73,propostaPortoSnapshot73,oraItalia73} from '../adattatorePorto73.mjs';
const DATA='2027-01-13',DB={numero:'BK1',compagnia:'MSC',terminal:'NA',validoFino:'2027-01-31',qta:2,formato:'40',apertura:DATA+'T06:00',cutoff:DATA+'T18:00',fonte:'Porti LTS'},ID=chiaveBk(DB);
const fasce={M:{da:'06:00',a:'12:00'},P:{da:'12:00',a:'18:00'}},scenariRischio=[{id:'stress',fonte:'ipotesi',guidaPct:15,servizioPct:20}];
const cfg={...DEFAULTS,portService:20,navettaValue:0};
const driver=id=>({id,nome:'Autista '+id,base:'MAG',formati:['40'],compagnie:['MSC'],semirimorchio:false});
async function fixture(n=1){
 const s=await scheda(memCore());s.S.trips.push(...Array.from({length:n},(_,i)=>V(i+1)));s.S.drivers=[driver('D1'),driver('D2')];await s.salva();await s.bk('salva',ID,DB);
 for(let i=1;i<=n;i++){await s.bk('ritiro',ID,{uid:'u'+i,numero:num(i)});await s.bk('deposito',ID,{uid:'u'+i});s.t(i).esec='completato';await s.salva();await s.op('ingresso',num(i),{flusso:'export'});await s.op('accettaPieno',num(i),{stato:'accettato',fonte:'Porti LTS'});await s.op('porto',num(i),{data:DATA,ora:i===1?'07:00':'09:30',conferma:true});}
 const now=s.now,meta={verificato:true,fonte:'posizione confermata per fixture',rilevatoIl:new Date(now).toISOString()},lp=s.S.trips.filter(t=>t.mag64?.tipo==='porto'),p={id:'POS1',data:DATA,fascia:'M',terminal:'NA',capienza:n,...meta},selezioni=lp.map(t=>({viaggio:t.id,uid:t.uid,container:t.container,ciclo:t.mag64.ciclo,data:t.data,fascia:'M',terminale:t.destinazione,terminal:t.destinazione,posizione:p.id,...meta}));
 const source={S:structuredClone(s.S),obs:structuredClone(s.mem.obs),navi:[],now,snapshot:{tipo:'simulazione',revisione:'rev-fixture',completo:true,osservatoIl:new Date(now).toISOString()},env:makeEnv(LOC,TT),cfg,magazzino:'MAG',fasce,scenariRischio,posizioni:[p],selezioni};
 return {s,source,lp:source.S.trips.filter(t=>t.mag64?.tipo==='porto')};
}
const result=s=>preparaPorto73(s);
const reason=(p,c)=>assert.ok(p.diagnostica.some(d=>d.errors.some(e=>e.codice===c)),JSON.stringify(p.diagnostica));
const obsOf=(source,kind,cid)=>source.obs.filter(o=>o.tipo===kind&&o.cid===cid).at(-1);
const copy=structuredClone;
test('adapter read-only: operazioni reali di dominio su memoria sintetica → fonte corrente, prova e finestra; unità booking consumata una volta',async()=>{
 const {s,source,lp}=await fixture(),before=JSON.stringify(source);assert.equal(lp[0].accettazione,undefined,'il viaggio originario non contiene finestra');
 const p=result(source);assert.equal(p.ok,true);assert.equal(p.economiaPorto.attestazioni.length,1,JSON.stringify(p.diagnostica));assert.equal(p.esclusioniOperative.length,0);
 const proof=p.economiaPorto.attestazioni[0];assert.equal(proof.container,lp[0].container);assert.equal(proof.ciclo,lp[0].mag64.ciclo);assert.equal(proof.cutoff,DB.cutoff);assert.equal(proof.fonti.booking.usati,1);assert.equal(p.trips.find(t=>t.id===lp[0].id).accettazione.cutoff,DB.cutoff);
 assert.equal(JSON.stringify(source),before);assert.equal(contatori(s.B()[0],s.S).usati,1);
 const r=propostaPortoSnapshot73({fonte:source,input:{maxTentativi:20}});assert.equal(r.ok,true,r.motivo+':'+r.proposta?.dettaglio);assert.equal(r.proposta.piano.kpi.assigned,1);assert.equal(r.proposta.economia.programmatoCents,1500);assert.equal(JSON.stringify(source),before);
});
test('due consegne nella posizione unica confermata: €15, mai due unità LP di booking',async()=>{
 const {source}=await fixture(2),r=propostaPortoSnapshot73({fonte:source,input:{maxTentativi:40}});assert.equal(r.ok,true,r.motivo+':'+r.proposta?.dettaglio);assert.equal(r.proposta.piano.kpi.assigned,2);assert.equal(r.proposta.economia.programmatoCents,1500);assert.equal(r.proposta.porto73.posizioni.length,1);
 assert.equal(r.diagnostica[0].fonti.booking.usati,2);
});
test('pronto su rimorchio è informativo, non sostituisce accettazione o conferma di uscita',async()=>{
 const {source,lp}=await fixture(),p=result(source);assert.ok(p.diagnostica[0].warnings.some(w=>w.codice==='DA_PREPARARE73'));assert.equal(lp[0].esec,undefined);
 const o=obsOf(source,'container',lp[0].container);o.dati.mag.acc.stato='non_accettato';reason(result(source),'PIENO_NON_ACCETTATO73');
});
test('deposito mancante, sospeso o non completato non viene inferito dalla presenza in piazzale',async()=>{
 for(const mode of ['missing','sospeso','incompleto']){const {source}=await fixture();const d=source.S.trips.shift();if(mode==='sospeso')source.S.sospesi.push(d);if(mode==='incompleto'){d.esec='in_viaggio';source.S.trips.unshift(d);}reason(result(source),'DEPOSITO_NON_VERIFICATO73');}
});
test('revoca o modifica booking: nuova prova o esclusione, mai finestra stantia nel raw',async()=>{
 const {source,lp}=await fixture();const o=obsOf(source,'booking',ID);source.S.trips.find(t=>t.id===lp[0].id).accettazione={apertura:DB.apertura,cutoff:DB.cutoff};o.dati.cutoff=DATA+'T07:01';
 const p=result(source);reason(p,'SEQUENZA_PORTO_NON_FATTIBILE73');assert.equal(p.economiaPorto.attestazioni.length,0);
});
test('finestra assente, data invalida o solo nave stimata non bastano',async()=>{
 for(const mode of ['missing','invalid','stimata']){const {source}=await fixture(),o=obsOf(source,'booking',ID);o.dati.cutoff=mode==='invalid'?'2027-02-31T12:00':'';if(mode==='stimata')source.navi=[{booking:'BK1',compagnia:'MSC',terminal:'NA',stato:'stimato',cutoff:DB.cutoff,scelta:0}];reason(result(source),'FINESTRA_NON_VERIFICATA73');}
});
test('fallback nave solo se confermata e booking senza ambiguità; discordanza non sovrascritta',async()=>{
 const {source}=await fixture();const o=obsOf(source,'booking',ID);o.dati.cutoff='';source.navi=[{booking:'BK1',compagnia:'MSC',terminal:'NA',stato:'confermato',cutoff:DB.cutoff,scelta:oraItalia73(source.now).minuto-5}];assert.equal(result(source).economiaPorto.attestazioni.length,1);
 o.dati.cutoff=DATA+'T17:00';reason(result(source),'FINESTRA_CONFLITTO73');
});
test('orario porto mancante o chiusura durante servizio rifiutati anche se ingresso nominale valido',async()=>{
 const {source}=await fixture();const loc=copy(LOC);delete loc.find(x=>x.id==='NA').orari;source.env=makeEnv(loc,TT);reason(result(source),'ORARIO_TERMINAL_NON_VERIFICATO73');
 const f=await fixture(),l=copy(LOC);l.find(x=>x.id==='NA').chiusure=[{data:DATA,da:7*60+100,a:7*60+105,motivo:'chiusura sintetica'}];f.source.env=makeEnv(l,TT);const p=result(f.source);assert.ok(p.diagnostica[0].errors.some(e=>['ORARIO_TERMINAL_NON_VERIFICATO73','SEQUENZA_PORTO_NON_FATTIBILE73'].includes(e.codice)),JSON.stringify(p.diagnostica));
});
test('nessuna posizione inventata per ora, porti o numero container; limite dichiarato rispettato',async()=>{
 const {source}=await fixture(2);source.posizioni[0].capienza=1;reason(result(source),'CAPACITA_POSIZIONE_SUPERATA73');assert.equal(result(source).economiaPorto.attestazioni.length,0);
 const a=await fixture();a.source.selezioni=[];reason(result(a.source),'POSIZIONE_DA_VERIFICARE73');
 const b=await fixture();b.source.selezioni[0].ciclo='vecchio';reason(result(b.source),'POSIZIONE_DA_VERIFICARE73');
 const c=await fixture();c.source.posizioni[0].verificato=false;reason(result(c.source),'CAPACITA_POSIZIONE_NON_VERIFICATA73');
});
test('snapshot stantio, incompleto o proveniente dal futuro non produce una nuova proposta',async()=>{
 for(const mode of ['old','partial','future']){const {source}=await fixture();if(mode==='old')source.snapshot.osservatoIl=new Date(source.now-300001).toISOString();if(mode==='future')source.snapshot.osservatoIl=new Date(source.now+1).toISOString();if(mode==='partial')source.snapshot.completo=false;const p=result(source);assert.equal(p.ok,false);reason(p,'SNAPSHOT_INCOMPLETO_O_SCADUTO73');assert.equal(propostaPortoSnapshot73({fonte:source}).proposta,null);}
});
test('revisione pari divergente, annullata o futura non resuscita vecchio pieno accettato',async()=>{
 for(const mode of ['conflict','deleted','future']){const {source,lp}=await fixture();const o=copy(obsOf(source,'container',lp[0].container));o.id='new';if(mode==='conflict')o.dati.mag.acc.stato='non_accettato';if(mode==='deleted')o.annullata=true;if(mode==='future')o.ts=source.now+1;source.obs.push(o);reason(result(source),'FONTE_CONFLITTO_O_REVOCATA73');}
});
test('il lavorato porto non può riservare una seconda unità del booking',async()=>{
 const {source,lp}=await fixture();lp[0].bk68=ID;reason(result(source),'BOOKING_UNITA_DUPLICATA_O_NON_TRACCIATA73');
 const f=await fixture(),b=obsOf(f.source,'booking',ID);b.dati.qta=0;reason(result(f.source),'BOOKING_NON_VERIFICATO73');
 const g=await fixture(),o=obsOf(g.source,'booking',ID);o.dati.ritiri=[];reason(result(g.source),'BOOKING_UNITA_DUPLICATA_O_NON_TRACCIATA73');
});
test('prenotazione, ciclo corrente, container duplicato e viaggio sospeso',async()=>{
 const {source,lp}=await fixture();obsOf(source,'container',lp[0].container).dati.mag.pren.uid='altro';reason(result(source),'PRENOTAZIONE_NON_CORRENTE73');
 const a=await fixture();a.source.S.sospesi.push({...a.lp[0],id:'dup',uid:'dup'});reason(result(a.source),'CONTAINER_IMPEGNATO73');
 const b=await fixture();b.source.S.sospesi.push(copy(b.lp[0]));assert.equal(result(b.source).ok,false);
});
test('orario Italia esplicito, non fuso host; giorno civile e cambio ora legale',()=>{
 assert.equal(oraItalia73(Date.parse('2027-01-12T23:15:00Z')).oggi,'2027-01-13');
 assert.equal(oraItalia73(Date.parse('2027-07-12T22:15:00Z')).oggi,'2027-07-13');
});
test('blocchi esistenti non vengono aggirati se LP diventa non verificabile',async()=>{
 const {source,lp}=await fixture();source.S.locks={[lp[0].id]:'D1'};obsOf(source,'container',lp[0].container).dati.mag.acc.stato='non_accettato';
 const r=propostaPortoSnapshot73({fonte:source});assert.equal(r.ok,false);assert.equal(r.proposta.piano,null);
 const q=await fixture();q.source.S.locks={[q.lp[0].id]:'D1'};const x=propostaPortoSnapshot73({fonte:q.source,input:{confermati:{[q.lp[0].id]:'D2'}}});assert.equal(x.motivo,'BLOCCO_INCOERENTE73');
});
test('registro booking con struttura corrotta non avvia una proposta',async()=>{
 const {source}=await fixture();obsOf(source,'booking',ID).dati.ritiri={malformato:true};const r=result(source);assert.equal(r.ok,false);reason(r,'REGISTRO_BOOKING_CORROTTO73');
});
test('snapshot con piano approvato o firme confermate: nessun ricalcolo implicito',async()=>{
 for(const mode of ['approval','conf53']){const {source,lp}=await fixture();source.S.prog=mode==='approval'?{approval:{hash:'approvato'}}:{conf53:{[lp[0].id]:'firma'}};const r=propostaPortoSnapshot73({fonte:source});assert.equal(r.ok,false);assert.equal(r.motivo,'PROGRAMMAZIONE_CONFERMATA_DA_PRESERVARE73');}
});
