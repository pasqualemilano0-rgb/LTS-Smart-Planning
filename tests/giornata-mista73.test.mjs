import test from 'node:test';
import assert from 'node:assert/strict';
import {valutaGiornataMista73 as v} from '../giornataMista73.mjs';
import {fixtureGiornataMista73 as f} from '../prototipi/giornata-mista73/fixture.mjs';
import {dayIndex} from '../engine.js';
test('navetta poi cliente: intero turno, 200 min guida, pausa distinta, rientro e €35; nessuna mutazione',()=>{
 const x=f(),before=JSON.stringify(x),r=v(x);assert.equal(r.stato,'compatibile_stima');assert.equal(r.compensoCents,3500);assert.equal(r.compensoNavettaCents,1500);assert.equal(r.trasfertaCents,2000);assert.equal(r.inizio,'07:00');assert.equal(r.fine,'16:40');assert.equal(r.guidaMin,200);assert.equal(r.pausaMin,45);assert.equal(r.lavoroMin,535);assert.equal(r.vuotoMin,30);assert.equal(r.impegnoMin,580);assert.equal(r.assegna,false);assert.equal(r.includeNelPiano,false);assert.equal(r.timeline.filter(t=>t.k==='pausa').length,1);assert.equal(r.timeline.at(-1).b,'P');assert.ok(r.avvisi.includes('ORE_PREGRESSE_DA_VERIFICARE'));assert.equal(JSON.stringify(x),before);
});
test('cliente poi navetta: ritorno piazzale prima della seconda partenza e €35',()=>{
 const r=v(f({ordine:'cliente_navetta'}));assert.equal(r.stato,'compatibile_stima');assert.equal(r.inizio,'07:00');assert.equal(r.fine,'17:10');assert.equal(r.compensoCents,3500);assert.equal(r.timeline.find(t=>t.label==='rientro piazzale').aOra,'10:40');assert.equal(r.timeline.at(-1).aOra,'17:10');
});
test('cliente lungo, sabato con NCT non confermato, assenza e ritardo di rientro',()=>{
 for(const o of [{servizioMin:240},{data:'2027-01-16'},{assente:true},{clienteOra:'12:15'},{ordine:'cliente_navetta',clienteOra:'09:45'}])assert.notEqual(v(f(o)).stato,'compatibile_stima',JSON.stringify(o));
});
test('quote ignote non diventano zero o un reddito inventato; tariffe legate al sito e UID',()=>{
 const u=v(f({tariffaCents:null}));assert.equal(u.stato,'compatibile_stima');assert.equal(u.compensoCents,null);assert.equal(u.compensoNavettaCents,1500);assert.equal(u.trasfertaCents,null);
 for(const fn of [x=>x.provaCliente.tariffa.cents=3000,x=>x.provaCliente.tariffa.sede='ALTRO',x=>x.provaCliente.tariffa.uid='DUP']){const x=f();fn(x);assert.equal(v(x).compensoCents,null);}
 const p=f({tariffaCents:3000});assert.equal(v(p).compensoCents,4500);
});
test('rilascio, accettazione, finestra, identità, storico e matrice direzionale non aggirabili',()=>{
 const cases=[x=>x.provaCliente.ritiro.stato='attesa',x=>x.provaCliente.riconsegna.stato='revocato',x=>x.provaCliente.ritiro.a='14:14',x=>x.provaCliente.riconsegna.a='16:24',x=>x.viaggio.container=x.navetta.ritiro.container,x=>x.driver.base='CT',x=>delete x.env.tt.NCT.P,x=>x.env.loc.CLI.chiusure=[{data:x.viaggio.data,da:900,a:910}],x=>x.env.loc.P.chiusure=[{data:x.viaggio.data,da:985,a:1010}],x=>x.navetta.modalita='reale',x=>x.viaggio.esec='completato',x=>x.provaCliente.appuntamento='13:16',x=>x.disponibilita[0].stato='assente',x=>x.impegni=[{autista:x.driver.id,data:x.viaggio.data,da:'12:15',a:'12:30',verificato:true}],x=>x.cfg.divieti=[{data:x.viaggio.data,da:'16:30',a:'16:45'}]];
 for(const fn of cases){const x=f();fn(x);assert.notEqual(v(x).stato,'compatibile_stima',String(fn));}
 const x=f();const base=dayIndex(x.viaggio.data)*1440;x.storico=[{autista:x.driver.id,da:base+420,a:base+480,tipo:'guida',verificato:true,fonte:'fixture sintetica',rilevatoIl:'2027-01-14T09:00:00Z'}];assert.notEqual(v(x).stato,'compatibile_stima');
});
test('pausa deve essere esplicita, nel piazzale e libera da compiti; non si azzera guida tra blocchi per magia',()=>{
 const no=v(f({pausa:false}));assert.equal(no.motivo,'PAUSA_TURNO_DA_VERIFICARE73');
 const x=f();x.pausa.liberoDaCompiti=false;assert.equal(v(x).motivo,'PAUSA_DA_VERIFICARE73');
 const y=f();y.pausa.a='13:05';assert.equal(v(y).motivo,'PAUSA_NON_COMPATIBILE73');
 const z=f({pausa:false,tragitti:[20,55,55,25],clienteOra:'12:50',servizioMin:10});assert.notEqual(v(z).stato,'compatibile_stima');
});
test('orari e limiti del turno intero: disponibilità parziale gap e vincoli pregressi',()=>{
 const x=f();x.disponibilita[0].stato='parziale';x.disponibilita[0].finestre=[['07:00','12:10'],['13:00','17:00']];assert.notEqual(v(x).stato,'compatibile_stima');
 const y=f();y.cfg.maxSpanReduced=570;assert.notEqual(v(y).stato,'compatibile_stima');
});
import {propostaIntegrata73} from '../integrata73.mjs';
import {fixtureIntegrata73} from '../prototipi/integrata73/fixture.mjs';
test('integrata: review only the exact existing synthetic customer trip, no mutation or compensation added to normal plan',()=>{
 const x=f(),b=fixtureIntegrata73('fisso');
 b.fonte.S={trips:[x.viaggio],sospesi:[],drivers:[x.driver],locks:{[x.viaggio.id]:x.driver.id}};
 Object.assign(b.fonte,{env:x.env,cfg:x.cfg,magazzino:'P',fasce:x.fasce,posizioni:[],selezioni:[],ritiriPorto:[],obs:[],navi:[]});
 b.calendario=x.calendario;b.input={...b.input,attese73:null,posizionamenti73:null,capacita73:null,economia:{tariffe:[{id:'rate',cliente:x.viaggio.cliente,sede:'CLI',servizio:'diretto',trasfertaCents:2000,extraCents:0,verificato:true,fonte:'fixture sintetica',rilevatoIl:'2027-01-12T10:00:00Z'}]},disponibilita:x.disponibilita};
 // For base evaluate the same customer durations, not an arbitrary default fallback.
 b.fonte.env.dwell=()=>({min:60,source:'fixture sintetica'});
 const m={navetta:x.navetta,viaggioId:x.viaggio.id,provaCliente:x.provaCliente,ordine:x.ordine,pausa:x.pausa};
 const a=propostaIntegrata73({...b,tempiDichiarati:true}),r=propostaIntegrata73({...b,tempiDichiarati:true,giornateMisteSct:[m]});
 assert.ok(a.ok&&r.ok,JSON.stringify([a.motivo,r.motivo]));assert.deepEqual(a.proposta.metriche,r.proposta.metriche);assert.equal(r.tempiDichiarati.giornateMisteSct.includeNelPiano,false);
 assert.equal(r.tempiDichiarati.giornateMisteSct.righe[0].stato,'compatibile_stima',JSON.stringify(r.tempiDichiarati.giornateMisteSct.righe[0]));
 assert.equal(r.tempiDichiarati.giornateMisteSct.righe[0].compensoCents,3500);
 assert.equal(r.riepilogoFasi.compensoCents,a.riepilogoFasi.compensoCents);
 const advisory=propostaIntegrata73({...b,tempiDichiarati:true,giornateMisteSct:[{...m,revisioneRobusta:true}]});
 const ar=advisory.tempiDichiarati.giornateMisteSct.righe[0];assert.equal(ar.stato,'compatibile_stima');assert.equal(ar.robustezza.priorita,'solo_nominale');assert.equal(ar.robustezza.assegna,false);assert.equal(ar.robustezza.esitoPausa,'liberta_da_verificare');assert.equal(ar.robustezza.diagnosiAnticipo.anticipoMassimoTeoricoMin,0);assert.equal(ar.robustezza.diagnosiAnticipo.stressNavettaFine,'12:40');
 const pc={modalita:'simulazione',fonte:'fixture sintetica',verificato:true,riferimento:'P12',cliente:x.viaggio.cliente,sede:x.viaggio.destinazione,servizio:x.viaggio.tipo,operazione:x.viaggio.operazione,durata:{tipo:'minimo_dichiarato',minuti:240,fonte:'fixture sintetica'}};
 const pr=propostaIntegrata73({...b,tempiDichiarati:true,giornateMisteSct:[{...m,revisioneRobusta:true,profiloCliente:pc}]});
 const rr=pr.tempiDichiarati.giornateMisteSct.righe[0];assert.equal(rr.stato,'compatibile_stima');assert.equal(rr.profiloCliente.stato,'incompatibile_limite');assert.equal(rr.robustezza.priorita,'non_compatibile_profilo');assert.equal(rr.robustezza.assegna,false);assert.deepEqual(pr.proposta.metriche,a.proposta.metriche);
assert.equal(ar.compensoCents,3500);assert.deepEqual(advisory.proposta.metriche,a.proposta.metriche);

 const d=propostaIntegrata73({...b,tempiDichiarati:true,giornateMisteSct:[m,m]});assert.notEqual(d.tempiDichiarati.giornateMisteSct.righe[1].stato,'compatibile_stima');
 b.fonte.snapshot.tipo='locale';assert.equal(propostaIntegrata73({...b,tempiDichiarati:true,giornateMisteSct:[m]}).motivo,'MISTA_SCT_SOLO_SIMULAZIONE73');
});
