import test from 'node:test';
import assert from 'node:assert/strict';
import {CAMPI65,istante65,dataIt65,auditOperativo65,inventarioSorgenti65} from '../qualita65.mjs';
import {parseOsservazioni65CSV} from '../osservazioni65-csv.mjs';
const m={versione:1,tipoDati:'osservati',cohorte:'NOV_ALIAS',dal:'2026-11-01',al:'2026-11-30',estrattoIl:'2026-12-01T12:00:00+01:00',fonte:'registro-operativo-verificato',universoRichiesteCompleto:true,evidenzaUniverso:'elenco richieste osservato',autistiAttesi:1,richiesteAttese:1};
const row={idViaggio:'V001',autista:'D01',data:'2026-11-02',esito:'completato',ritiroPrevisto:'2026-11-02T08:00:00+01:00',ritiroEffettivo:'2026-11-02T08:20:00+01:00',fineEffettiva:'2026-11-02T10:20:00+01:00',minutiVuoto:0,minutiCarico:50,minutiAttesa:20,minutiServizio:50,compensoCents:0,fonte:'scheda operativa',rilevatoIl:'2026-11-02T11:00:00+01:00',verificato:true};
const assess=(r=[row],manifest=m)=>auditOperativo65(manifest,r);
test('date esatte, timezone esplicito, UTC e giorno Italia anche oltre mezzanotte',()=>{
 assert.equal(istante65('2026-02-29T08:00:00Z'),null);assert.equal(istante65('2026-11-02T24:00:00Z'),null);assert.equal(istante65('2026-11-02T08:00:00'),null);assert.equal(istante65('2026-11-02T08:00:00-00:00'),null);assert.equal(istante65('2026-11-02T08:00:00+14:01'),null);
 const t=istante65('2026-11-01T23:30:00Z');assert.equal(dataIt65(t),'2026-11-02');assert.equal(t,istante65('2026-11-02T00:30:00+01:00'));
});
test('osservato esplicito: 0 reale, dato mancante null, nessun effetto collaterale',()=>{
 const r=Object.freeze({...row});const a=assess([r]);assert.equal(a.report.stato,'DATI_AMMISSIBILI_DA_COLLAUDARE');assert.equal(a.righe[0].compensoCents,0);assert.equal(a.righe[0].minutiVuoto,0);assert.equal(a.report.campi.compensoCents.noti,1);
 const b=assess([{...r,minutiVuoto:null,compensoCents:null}]);assert.equal(b.report.stato,'DATI_INSUFFICIENTI_O_SINTETICI');assert.equal(b.righe[0].minutiVuoto,null);assert.equal(b.report.campi.compensoCents.mancanti,1);
});
test('record contabili e timestamp di inserimento non diventano dati operativi',()=>{
 const legacy={idViaggio:'V001',autista:'D01',data:'2026-11-02',esito:'completato',createdAt:'2026-11-02T07:00:00Z',updatedAt:'2026-11-02T11:00:00Z',tsIn:123,tsFine:456,fonte:'registro',rilevatoIl:'2026-11-03T08:00:00Z',verificato:true};
 const a=assess([legacy]);assert.equal(a.righe[0].ritiroEffettivo,null);assert.equal(a.righe[0].fineEffettiva,null);assert.equal(a.report.operativamenteCompleti,0);assert(!('createdAt'in a.righe[0]));
 const x=inventarioSorgenti65({registro:[{id:'secret',date:'2026-11-02',fareCents:2000,createdAt:'x'}],planning:[{tsIn:1,tsFine:2}],memoria:[{tipo:'percorrenza',origine:'reale',effettivi:45}]});
 assert.equal(x.registro.orariOperativiDedotti,0);assert.equal(x.planning.transizioniStato,1);assert.equal(x.planning.orariOperativiDedotti,0);assert.equal(x.memoria.percorrenzeDichiarate,1);assert.equal(x.memoria.verificaEsplicita,0);assert(!JSON.stringify(x).includes('secret'));
});
test('identità conflittuale quarantena tutte le versioni; duplicato identico contato una volta',()=>{
 let a=assess([row,{...row}]);assert.equal(a.righe.length,1);assert.equal(a.report.duplicati,1);
 a=assess([row,{...row,compensoCents:2000}]);assert.equal(a.righe.length,0);assert.equal(a.report.conflitti,1);assert.equal(a.report.invalidi,2);assert.equal(a.report.coperturaUniverso,false);
 a=assess([{...row,verificato:false},row]);assert.equal(a.righe.length,0);
});
test('cronologie, unità e non assegnati incoerenti non entrano nella coorte',()=>{
 for(const bad of [{fineEffettiva:'2026-11-02T07:00:00Z'},{rilevatoIl:'2026-11-02T07:00:00Z'},{rilevatoIl:'2026-12-02T07:00:00Z'},{minutiCarico:200},{minutiVuoto:-5},{compensoCents:'100'},{esito:'non_assegnato'},{ritiroPrevisto:'2026-11-03T08:00:00+01:00'},{data:'2026-12-01'}]){
  assert.equal(assess([{...row,...bad}]).righe.length,0,JSON.stringify(bad));
 }
 const zero={idViaggio:'V002',autista:null,data:row.data,esito:'non_assegnato',fonte:row.fonte,rilevatoIl:row.rilevatoIl,verificato:true};
 assert.equal(assess([zero]).righe.length,1);
});
test('universo incompleto, flotta incompleta e sintesi non danno ammissibilità reale',()=>{
 for(const mm of [{...m,universoRichiesteCompleto:false},{...m,autistiAttesi:25},{...m,richiesteAttese:2},{...m,tipoDati:'sintetici'}])assert.equal(assess([row],mm).report.stato,'DATI_INSUFFICIENTI_O_SINTETICI');
 assert.throws(()=>assess([row],{...m,evidenzaUniverso:null}));assert.equal(assess([{...row,tipoDati:'sintetici'}]).righe.length,0);assert.equal(assess([{...row,origine:'stima'}]).righe.length,0);
});
test('CSV rigoroso, BOM, 0, null, quoted ; e valori non numerici mai coerciti',()=>{
 const cells=CAMPI65.map(k=>k==='fonte'?'"scheda; ""verificata"""':k==='minutiAttesa'?'':String(row[k]??''));
 const csv='\uFEFF'+CAMPI65.join(';')+'\r\n'+cells.join(';')+'\r\n';
 const parsed=parseOsservazioni65CSV(csv);assert.equal(parsed[0].fonte,'scheda; "verificata"');assert.equal(parsed[0].minutiVuoto,0);assert.equal(parsed[0].minutiAttesa,null);assert.equal(parsed[0].verificato,true);
 assert.throws(()=>parseOsservazioni65CSV(CAMPI65.join(';')+'\n"a'));assert.throws(()=>parseOsservazioni65CSV('id;foo\nx;y'));
 const bad=CAMPI65.map(k=>k==='minutiVuoto'?'=1+1':String(row[k]??''));
 assert.equal(assess(parseOsservazioni65CSV(CAMPI65.join(';')+'\n'+bad.join(';'))).righe.length,0);
});
