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
