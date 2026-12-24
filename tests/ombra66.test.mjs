import test from 'node:test';
import assert from 'node:assert/strict';
import {confrontoOmbra66} from '../ombra66.mjs';
const m={versione:1,tipoDati:'osservati',cohorte:'NOV_ALIAS',dal:'2026-11-01',al:'2026-11-30',estrattoIl:'2026-12-01T12:00:00+01:00',fonte:'evidenza sintetica del test',universoRichiesteCompleto:true,evidenzaUniverso:'lista completa fixture',autistiAttesi:1,richiesteAttese:1};
const o={idViaggio:'V001',autista:'D01',data:'2026-11-02',esito:'completato',ritiroPrevisto:'2026-11-02T08:00:00+01:00',ritiroEffettivo:'2026-11-02T08:20:00+01:00',fineEffettiva:'2026-11-02T10:20:00+01:00',minutiVuoto:30,minutiCarico:50,minutiAttesa:20,minutiServizio:50,compensoCents:2000,fonte:'test osservazione',rilevatoIl:'2026-11-02T11:00:00+01:00',verificato:true};
const a={idViaggio:o.idViaggio,autista:o.autista,data:o.data,ritiroPrevisto:o.ritiroPrevisto,inizioPrevisto:o.ritiroPrevisto,finePrevista:'2026-11-02T10:00:00+01:00',minutiVuotoPrevisti:20,compensoPrevistoCents:2000};
const b={...a,inizioPrevisto:'2026-11-02T08:10:00+01:00',finePrevista:'2026-11-02T10:10:00+01:00',minutiVuotoPrevisti:25,compensoPrevistoCents:2000};
const snap=(id,rows,gen='2026-11-01T12:00:00Z')=>({versione:1,cohorte:m.cohorte,idPiano:id,generatoIl:gen,viaggi:rows});
const args={manifest:m,osservazioni:[o],pianoA:snap('A',[a]),pianoB:snap('B',[b]),tolleranzaMin:15};
test('stesso supporto: confronto dell’errore osservato, non efficacia controfattuale',()=>{
 const r=confrontoOmbra66(args);assert.equal(r.stato,'CONFRONTO_OSSERVAZIONALE_COMPLETO_NON_CAUSALE');assert.equal(r.pairs,1);assert.equal(r.esitiComuni.completati,1);assert.equal(r.esitiComuni.ritardiOsservati,1);
 assert.deepEqual(r.metriche.ritiroMin,{n:1,maeA:20,maeB:10,biasA:-20,biasB:-10});assert.deepEqual(r.metriche.vuotoMin,{n:1,maeA:10,maeB:5,biasA:-10,biasB:-5});assert.equal(r.rilascio,'NON_DETERMINABILE_DA_CONFRONTO_OSSERVAZIONALE');assert(!JSON.stringify(r).includes('V001'));
});
test('assegnazione differente: mai attribuire esito reale al controfattuale',()=>{
 const r=confrontoOmbra66({...args,pianoB:snap('B',[{...b,autista:'D02'}])});
 assert.equal(r.pairs,0);assert.equal(r.assegnazioneA,1);assert.equal(r.assegnazioneB,0);assert.equal(r.metriche.ritiroMin.maeA,null);assert.equal(r.esclusioni.AUTISTA_DIVERSO_NON_CONTROFATTUALE,1);
});
test('appuntamento cambiato, previsione tardiva, richieste diverse: non comparabili',()=>{
 let r=confrontoOmbra66({...args,pianoB:snap('B',[{...b,ritiroPrevisto:'2026-11-02T08:05:00+01:00'}])});assert.equal(r.esclusioni.APPUNTAMENTO_NON_COMUNE,1);
 r=confrontoOmbra66({...args,pianoB:snap('B',[b],'2026-11-02T08:10:00+01:00')});assert.equal(r.esclusioni.SNAPSHOT_NON_PREVISIONALE,1);r=confrontoOmbra66({...args,pianoB:snap('B',[b],o.ritiroPrevisto)});assert.equal(r.esclusioni.SNAPSHOT_NON_PREVISIONALE,1);
 r=confrontoOmbra66({...args,pianoB:snap('B',[])});assert.equal(r.piani.universoIdentico,false);assert.equal(r.pairs,0);
});
test('metriche con campi mancanti: confronto comune solo per misure presenti',()=>{
 const r=confrontoOmbra66({...args,osservazioni:[{...o,minutiVuoto:null,compensoCents:null}],pianoB:snap('B',[{...b,finePrevista:null}])});
 assert.equal(r.pairs,1);assert.equal(r.metriche.vuotoMin.n,0);assert.equal(r.metriche.vuotoMin.maeA,null);assert.equal(r.metriche.fineMin.n,0);assert.equal(r.compensiComuni,null);assert.equal(r.stato,'COPERTURA_LIMITATA_NON_CAUSALE');
});
test('sintetico non diventa evidenza osservata; input e doppioni non modificati',()=>{
 const s={...args,manifest:{...m,tipoDati:'sintetici'}};const before=JSON.stringify(s);const r=confrontoOmbra66(s);assert.equal(r.tipoDati,'sintetici');assert.equal(r.stato,'COPERTURA_LIMITATA_NON_CAUSALE');assert.equal(JSON.stringify(s),before);
 assert.throws(()=>confrontoOmbra66({...args,pianoB:snap('B',[b,b])}));assert.throws(()=>confrontoOmbra66({...args,tolleranzaMin:null}));
});
test('200 coorti sintetiche: contatori e MAE su supporto comune contro oracle indipendente',()=>{
 let seed=12731;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
 for(let k=0;k<200;k++){
  const rows=[],aa=[],bb=[];let eligible=0,pairs=0,n=0,errA=0,errB=0;
  const count=5+Math.floor(rng()*32);
  for(let i=0;i<count;i++){
   const id='V'+i,d='D'+(1+i%25),x=Math.floor(rng()*40),y=Math.floor(rng()*15),z=Math.floor(rng()*15);
   const ts=(base,v)=>new Date(Date.parse(base)+v*60000).toISOString();
   const cancelled=rng()<.08,unknown=rng()<.15,diff=rng()<.3,actual=unknown?null:ts(o.ritiroPrevisto,x);
   const obs={...o,idViaggio:id,autista:d,esito:cancelled?'annullato':'completato',ritiroEffettivo:actual,fineEffettiva:actual?ts(o.fineEffettiva,x):null,rilevatoIl:'2026-11-02T18:00:00+01:00'};
   rows.push(obs); const A={...a,idViaggio:id,autista:d,inizioPrevisto:ts(o.ritiroPrevisto,y),finePrevista:ts(o.fineEffettiva,y)};
   const B={...b,idViaggio:id,autista:diff?'ALTRO':d,inizioPrevisto:ts(o.ritiroPrevisto,z),finePrevista:ts(o.fineEffettiva,z)};
   aa.push(A);bb.push(B);
   if(!cancelled){eligible++;if(!diff){pairs++;if(!unknown){n++;errA+=Math.abs(y-x);errB+=Math.abs(z-x);}}}
  }
  const q=confrontoOmbra66({...args,manifest:{...m,tipoDati:'sintetici',richiesteAttese:count,autistiAttesi:25},osservazioni:rows,pianoA:snap('A',aa),pianoB:snap('B',bb)});
  assert.equal(q.eligible,eligible);assert.equal(q.pairs,pairs);assert.equal(q.metriche.ritiroMin.n,n);assert.equal(q.metriche.ritiroMin.maeA,n?Math.round(errA/n*100)/100:null);assert.equal(q.metriche.ritiroMin.maeB,n?Math.round(errB/n*100)/100:null);assert.equal(q.stato,'COPERTURA_LIMITATA_NON_CAUSALE');
 }
});
