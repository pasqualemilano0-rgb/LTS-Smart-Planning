import test from 'node:test';
import assert from 'node:assert/strict';
import {valutaNavettaSct73 as v,scegliNavettaSct73 as s,quoteNavetteSct73 as quote} from '../navettaSct73.mjs';
import {fixtureNavettaSct73 as f} from '../prototipi/navetta-sct73/fixture.mjs';
test('visita in un solo blocco: andata, 180 minuti, ritorno ed entrambi i piazzali; nessuna divisione',()=>{
 const x=f(),before=JSON.stringify(x),r=v(x);assert.equal(r.stato,'compatibile_stima');assert.equal(r.ingresso,'07:05');assert.equal(r.uscita,'10:05');assert.equal(r.fine,'11:10');assert.equal(r.intermedio,null);assert.equal(r.timeline.filter(t=>t.tipo==='visita_sct').length,1);assert.equal(r.minutiSct,180);assert.equal(r.impegnoMin,310);assert.equal(r.guidaMin,110);assert.equal(r.compensoCents,1500);assert.equal(r.assegna,false);assert.equal(r.oreDaVerificare,true);assert.equal(JSON.stringify(x),before);
});
test('sabato 10:00 ultimo ingresso teorico, 10:01 non compatibile, piazzale a parte',()=>{
 const a=v(f({data:'2027-01-16',partenza:'08:55',cutoff:'13:00'}));assert.equal(a.ingresso,'10:00');assert.equal(a.uscita,'13:00');assert.equal(a.stato,'compatibile_stima');assert.equal(a.compensoCents,null);assert.equal(a.extraSabatoDaVerificare,true);
 const b=v(f({data:'2027-01-16',partenza:'08:56',cutoff:'13:00'}));assert.equal(b.motivo,'ORARIO_SCT73');assert.equal(b.stato,'non_compatibile');
});
test('nessun uso retroattivo o festività, tempi individuali ignoti',()=>{
 for(const data of ['2026-11-18','2027-01-06','2027-01-17'])assert.equal(v(f({data})).stato,'da_verificare');
});
test('entrambi i movimenti necessitano prove distinte e finestra completa',()=>{
 for(const mutation of [r=>delete r.ritiro.riferimento,r=>r.consegna.stato='revocato',r=>r.ritiro.stato='attesa',r=>r.ritiro.container=r.consegna.container,r=>r.ritiro.id=r.consegna.id,r=>r.stessaVisita=false]){
  const x=f();mutation(x.richiesta);assert.notEqual(v(x).stato,'compatibile_stima');
 }
 const x=f();x.richiesta.ritiro.cutoff='10:04';assert.equal(v(x).motivo,'FINESTRA_MOVIMENTI73');
 const y=f();y.richiesta.ritiro.apertura='07:06';assert.equal(v(y).motivo,'FINESTRA_MOVIMENTI73');
});
test('assenza, partenza tardiva, impegno, chiusura locale, incompatibilità e direzionalità',()=>{
 assert.notEqual(v(f({assente:true})).stato,'compatibile_stima');
 const x=f();x.disponibilita[0].stato='parziale';x.disponibilita[0].finestre=[['10:00','18:00']];assert.notEqual(v(x).stato,'compatibile_stima');
 const y=f({impegni:[{autista:'D01',data:'2027-01-13',da:'10:00',a:'11:00',verificato:true}]});assert.equal(v(y).motivo,'SOVRAPPOSIZIONE_IMPEGNI73');
 const z=f();z.env.loc.SCT.chiusure=[{data:'2027-01-13',da:480,a:510}];assert.equal(v(z).motivo,'CALENDARIO_CHIUSURA_LOCALE73');
 const q=f();q.driver.formati=['20'];assert.equal(v(q).motivo,'COMPATIBILITA_AUTISTA73');
 const w=f();delete w.env.tt.SCT.P;assert.equal(v(w).motivo,'PERCORSI_O_PIAZZALE73');
 const h=f();h.env.loc.SCT.porto='NA';assert.equal(v(h).motivo,'IDENTITA_SCT73');
 const p=f();p.env.loc.SCT.operazioni=['scarico_pieno'];assert.equal(v(p).motivo,'COMPATIBILITA_TERMINAL73');
});
test('nessuna pausa inventata dalle tre ore di permanenza, né superamento dei divieti',()=>{
 assert.equal(v(f({andata:160,ritorno:160})).motivo,'GUIDA_CONTINUA73');
 const x=f();x.cfg.divieti=[{data:x.richiesta.data,da:'06:20',a:'07:00'}];assert.equal(v(x).motivo,'DIVIETO_CIRCOLAZIONE73');
});
test('solo alternative esplicitamente autorizzate in simulazione, appuntamento fisso invariato',()=>{
 const x=f({partenza:'05:30',alternative:['06:00']});assert.equal(s(x).spostata,false);
 x.richiesta.flessibile=true;const r=s(x);assert.equal(r.spostata,true);assert.equal(r.proposta.partenza,'06:00');assert.equal(x.richiesta.partenza,'05:30');
 const good=f({flessibile:true,alternative:['06:15']});assert.equal(s(good).spostata,false);
 const y=f({partenza:'05:30',flessibile:true,alternative:['05:45']});assert.equal(s(y).spostata,false);
});
test('una fascia €15, due fasce distinte €30, attraversamento non genera automaticamente €30',()=>{
 const a=f(),b=f({id:'V2',partenza:'12:00',fascia:'P'}),rows=[a,b].map(x=>({richiesta:x.richiesta,esito:v(x)}));assert.equal(quote(rows).compensoCents,3000);assert.equal(quote(rows.slice(0,1)).compensoCents,1500);
 assert.equal(quote([rows[0],rows[0]]).ok,false);
 const c=f({partenza:'09:00'});assert.equal(v(c).compensoCents,null);assert.equal(v(c).quotaDaVerificare,true);assert.equal(quote([{richiesta:c.richiesta,esito:v(c)}]).totaleCompleto,false);assert.equal(quote([{richiesta:c.richiesta,esito:v(c)}]).quoteDaVerificare,1);
 const d=f({id:'V3',partenza:'07:00'});assert.equal(quote([...rows,{richiesta:d.richiesta,esito:v(d)}]).ok,false);const e=f({id:'V4',partenza:'12:00',fascia:'P',autista:'D02'});e.richiesta.consegna.id=a.richiesta.consegna.id;assert.equal(quote([...rows,{richiesta:e.richiesta,esito:v(e)}]).ok,false);
});
test('record reali e scritture esclusi; magazzino e ore non ipotizzati se mancanti',()=>{
 const a=f();a.richiesta.modalita='reale';assert.equal(v(a).motivo,'SOLO_SIMULAZIONE73');
 const b=f();delete b.env.loc.P.orari;assert.equal(v(b).motivo,'ORARIO_PIAZZALE73');
});
import {propostaIntegrata73} from '../integrata73.mjs';
import {fixtureIntegrata73} from '../prototipi/integrata73/fixture.mjs';
test('integrata: proposta separata dal piano e dalle quote esistenti, solo snapshot sintetico',()=>{
 const x=fixtureIntegrata73('fisso'),r=f().richiesta;Object.assign(r,{autista:'D1',piazzale:'MAG',terminal:'CT'});r.consegna.terminal=r.ritiro.terminal='CT';
 const a=propostaIntegrata73({...x,tempiDichiarati:true}),b=propostaIntegrata73({...x,tempiDichiarati:true,navetteSct:[r]});assert.ok(a.ok&&b.ok);assert.deepEqual(a.proposta.metriche,b.proposta.metriche);assert.equal(b.tempiDichiarati.navetteSct.includeNelPiano,false);assert.equal(b.tempiDichiarati.navetteSct.righe[0].esito.motivo,'PIANO_AUTISTA_GIA_PRESENTE73');
 const z=fixtureIntegrata73('fisso');z.fonte.snapshot.tipo='locale';assert.equal(propostaIntegrata73({...z,tempiDichiarati:true,navetteSct:[r]}).motivo,'NAVETTE_SCT_SOLO_SIMULAZIONE73');
 const empty=fixtureIntegrata73('fisso');empty.fonte.S.drivers[1].indisponibile=[];empty.fonte.S.trips=[];empty.fonte.obs=[];empty.fonte.ritiriPorto=[];empty.fonte.posizioni=[];empty.fonte.selezioni=[];empty.input.attese73=null;r.autista='D2';r.partenza='07:00';
 const c=propostaIntegrata73({...empty,tempiDichiarati:true,navetteSct:[r]});assert.ok(c.ok,c.motivo);assert.equal(c.tempiDichiarati.navetteSct.righe[0].esito.stato,'compatibile_stima');assert.equal(c.tempiDichiarati.navetteSct.quote.compensoCents,1500);assert.equal(c.riepilogoFasi.compensoCents,0);assert.equal(c.riepilogoFasi.assegnati,0);
});
import {stimaPercorrenzaNavettaSct73,PERCORRENZA_NAPOLI_SALERNO73} from '../navettaSct73.mjs';
test('60 min Napoli–Salerno e 60 ritorno solo per corridoio dichiarato; 180 gate + 20 piazzale = 320 min',()=>{
 const d=f({profiloPercorrenza:'dichiarato',andata:12,ritorno:300}),before=JSON.stringify(d),r=v(d);
 assert.ok(r.stato==='compatibile_stima',r.motivo);assert.equal(r.ingresso,'07:10');assert.equal(r.uscita,'10:10');assert.equal(r.fine,'11:20');assert.equal(r.guidaMin,120);assert.equal(r.impegnoMin,320);assert.equal(r.compensoCents,1500);assert.equal(r.percorrenza.fonte,'dichiarazione operatore');assert.equal(r.percorrenza.stimaDaVerificarePercorsoPuntuale,true);assert.equal(JSON.stringify(d),before);
 assert.equal(PERCORRENZA_NAPOLI_SALERNO73.osservazioniMisurate,0);assert.equal(stimaPercorrenzaNavettaSct73({data:'2026-11-18',corridoio:'napoli_salerno'}),null);
 const wrong=f({profiloPercorrenza:'dichiarato'});wrong.env.loc.P.citta='Caserta';assert.equal(v(wrong).motivo,'CORRIDOIO_DA_VERIFICARE73');
 const unknown=f({profiloPercorrenza:'dichiarato'});delete unknown.richiesta.corridoio;assert.equal(v(unknown).motivo,'CORRIDOIO_DA_VERIFICARE73');
});
test('stress separato +25%, nessuna nuova fascia presunta; sabato ingresso entro 10:00',()=>{
 const r=v(f({profiloPercorrenza:'stress25'}));assert.equal(r.guidaMin,150);assert.equal(r.impegnoMin,350);assert.equal(r.fine,'11:50');assert.equal(r.percorrenza.fonte,'stress sintetico +25%');
 const sat=v(f({data:'2027-01-16',partenza:'08:50',cutoff:'13:00',profiloPercorrenza:'dichiarato'}));assert.equal(sat.stato,'compatibile_stima');assert.equal(sat.uscita,'13:00');assert.equal(sat.compensoCents,null);
 const late=v(f({data:'2027-01-16',partenza:'08:51',cutoff:'13:00',profiloPercorrenza:'dichiarato'}));assert.equal(late.motivo,'ORARIO_SCT73');
});
import {TEMPI_PIAZZALE73,stimaPiazzaleNavetta73} from '../navettaSct73.mjs';
test('piazzale dichiarato: carico 5 e scarico 5, 5h10 totali senza altre attese non dichiarate',()=>{
 const x=f({profiloPercorrenza:'dichiarato',profiloPiazzale:'dichiarato',preparazione:20,consegna:20}),before=JSON.stringify(x),r=v(x);
 assert.equal(r.stato,'compatibile_stima');assert.equal(r.ingresso,'07:05');assert.equal(r.uscita,'10:05');assert.equal(r.fine,'11:10');assert.equal(r.impegnoMin,310);assert.equal(r.guidaMin,120);assert.equal(r.compensoCents,1500);assert.equal(r.piazzale.attesaConfermata,false);assert.equal(r.piazzale.attesaAggiuntivaIpotesiMin,0);assert.equal(r.timeline[0].minuti,5);assert.equal(r.timeline.at(-1).minuti,5);assert.equal(JSON.stringify(x),before);
 assert.equal(TEMPI_PIAZZALE73.osservazioniMisurate,0);assert.equal(stimaPiazzaleNavetta73({data:'2026-11-18',citta:'Napoli'}),null);
 const wrong=f({profiloPiazzale:'dichiarato'});wrong.env.loc.P.citta='Caserta';assert.equal(v(wrong).motivo,'PIAZZALE_DA_VERIFICARE73');
});
test('attesa piazzale ipotetica separata e stress guida; sabato 08:55 ingresso 10:00',()=>{
 const r=v(f({profiloPercorrenza:'stress25',profiloPiazzale:'attesa10'}));assert.equal(r.guidaMin,150);assert.equal(r.impegnoMin,360);assert.equal(r.fine,'12:00');assert.equal(r.piazzale.caricoMin,5);assert.equal(r.piazzale.scaricoMin,5);assert.equal(r.piazzale.attesaAggiuntivaIpotesiMin,10);assert.equal(r.piazzale.attesaConfermata,false);
 const sat=v(f({data:'2027-01-16',partenza:'08:55',cutoff:'13:00',profiloPercorrenza:'dichiarato',profiloPiazzale:'dichiarato'}));assert.equal(sat.stato,'compatibile_stima');assert.equal(sat.uscita,'13:00');assert.equal(sat.compensoCents,null);
 const late=v(f({data:'2027-01-16',partenza:'08:56',cutoff:'13:00',profiloPercorrenza:'dichiarato',profiloPiazzale:'dichiarato'}));assert.equal(late.motivo,'ORARIO_SCT73');
 const early=f({profiloPiazzale:'dichiarato'});early.env.loc.P.chiusure=[{data:'2027-01-13',da:360,a:363}];assert.equal(v(early).motivo,'ORARIO_PIAZZALE73');
});
import {stimaOrarioPiazzale73} from '../navettaSct73.mjs';
const fc=o=>f({profiloPercorrenza:'dichiarato',profiloPiazzale:'dichiarato',calendarioPiazzale:'dichiarato',partenza:'07:00',...o});
test('piazzale confermato: 07:00, fine 12:10, attraversamento fascia non accreditato automaticamente',()=>{
 const r=v(fc());assert.equal(r.stato,'compatibile_stima');assert.equal(r.ingresso,'08:05');assert.equal(r.fine,'12:10');assert.equal(r.compensoCents,null);assert.equal(r.orarioPiazzale.da,'07:00');
 assert.equal(v(fc({partenza:'06:59'})).motivo,'CALENDARIO_PIAZZALE_FUORI_ORARIO73');
 const p=v(fc({partenza:'12:50',fascia:'P'}));assert.equal(p.stato,'compatibile_stima');assert.equal(p.fine,'18:00');assert.equal(p.compensoCents,1500);
 assert.equal(v(fc({partenza:'12:51',fascia:'P'})).motivo,'CALENDARIO_PIAZZALE_FUORI_ORARIO73');
});
test('sabato ultimo avvio teorico 07:50, non basta rientrare negli orari SCT',()=>{
 const a=v(fc({data:'2027-01-16',partenza:'07:50',cutoff:'13:00'}));assert.equal(a.stato,'compatibile_stima');assert.equal(a.fine,'13:00');assert.equal(a.uscita,'11:55');
 assert.equal(v(fc({data:'2027-01-16',partenza:'07:51',cutoff:'13:00'})).motivo,'CALENDARIO_PIAZZALE_FUORI_ORARIO73');
});
test('calendario specifico, non retroattivo, festivi e domenica ignoti; chiusura locale preservata',()=>{
 for(const data of ['2026-11-18','2027-01-06','2027-01-17','2026-12-25','2027-02-30'])assert.equal(stimaOrarioPiazzale73({data}),null);
 const x=fc();delete x.calendario.piazzaleDichiarato;assert.equal(v(x).motivo,'IDENTITA_PIAZZALE73');
 const y=fc();y.env.loc.P.chiusure=[{data:y.richiesta.data,da:420,a:430}];assert.equal(v(y).motivo,'ORARIO_PIAZZALE73');
 const z=fc();z.env.loc.P.orari={'*':[[450,1080]]};assert.equal(v(z).motivo,'ORARIO_PIAZZALE73');
 const w=fc({data:'2027-01-16',partenza:'07:51',cutoff:'13:00'});w.env.loc.P.straordinarie=[{data:w.richiesta.data,intervalli:[[0,1440]]}];assert.equal(v(w).motivo,'CALENDARIO_PIAZZALE_FUORI_ORARIO73');
});
test('conferma operatore: navetta 07:00–12:10 vale una sola fascia mattina €15',()=>{
 const x=fc({quotaMattinaSct:'confermata'}),r=v(x);assert.equal(r.stato,'compatibile_stima');assert.equal(r.fine,'12:10');assert.equal(r.compensoCents,1500);assert.equal(r.fascia,'M');assert.match(r.quotaFonte,/conferma operatore/);assert.equal(r.assegna,false);
 const sat=fc({quotaMattinaSct:'confermata',data:'2027-01-16',cutoff:'13:00'}),rs=v(sat);assert.equal(rs.compensoCents,1500);assert.equal(rs.extraSabatoDaVerificare,true);
 const p=fc({id:'V2',partenza:'12:10',fascia:'P',quotaMattinaSct:'confermata'});assert.equal(quote([{richiesta:x.richiesta,esito:r},{richiesta:p.richiesta,esito:v(p)}]).compensoCents,3000);
 const ov=fc({id:'V3',partenza:'12:00',fascia:'P',quotaMattinaSct:'confermata'});assert.equal(quote([{richiesta:x.richiesta,esito:r},{richiesta:ov.richiesta,esito:v(ov)}]).ok,false);
});
test('nessuna tolleranza universale, nessuna quota per stress, vincoli e fasce restano vincolanti',()=>{
 for(const o of [{partenza:'07:01'},{profiloPercorrenza:'stress25'},{profiloPiazzale:'attesa10'},{fascia:'P'},{calendarioPiazzale:'fixture'}]){
  const r=v(fc({...o,quotaMattinaSct:'confermata'}));assert.equal(r.compensoCents,null);assert.equal(r.quotaFonte,undefined);
 }
 const a=fc({quotaMattinaSct:'confermata'});a.richiesta.ritiro.stato='attesa';assert.equal(v(a).compensoCents,null);
 const b=fc({quotaMattinaSct:'confermata',assente:true});assert.equal(v(b).compensoCents,null);
 const c=fc({quotaMattinaSct:'confermata'});c.fasce={...c.fasce,M:{da:'08:00',a:'12:00'}};assert.equal(v(c).compensoCents,null);
});
