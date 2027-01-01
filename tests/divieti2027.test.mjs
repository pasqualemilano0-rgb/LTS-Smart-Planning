import test from 'node:test';
import assert from 'node:assert/strict';
import {DIVIETI_2027 as ds,verificaDivieto2027 as v,FONTI_DIVIETI_2027 as f} from '../divieti2027.mjs';

// Trascrizione indipendente delle 81 righe dell'allegato A, GU 303/2026,
// codice 26A06751, PDF pp. 64–66. Giorno:inizio-fine, ore locali.
const annex = [
 '1:9-22 3:9-22 6:9-22 10:9-22 17:9-22 24:9-22 31:9-22',
 '7:9-22 14:9-22 21:9-22 28:9-22',
 '7:9-22 14:9-22 21:9-22 26:14-22 27:9-16 28:9-22 29:9-22 30:9-14',
 '4:9-22 11:9-22 18:9-22 25:9-22',
 '1:9-22 2:9-22 9:9-22 16:9-22 23:9-22 29:9-14 30:9-22',
 '2:7-22 6:7-22 13:7-22 20:7-22 27:7-22',
 '4:7-22 10:8-14 11:7-22 17:8-16 18:7-22 23:16-22 24:8-16 25:7-22 30:16-22 31:8-16',
 '1:7-22 6:16-22 7:8-22 8:7-22 13:16-22 14:8-22 15:7-22 21:8-16 22:7-22 28:8-16 29:7-22',
 '5:7-22 12:7-22 19:7-22 26:7-22',
 '2:9-14 3:9-22 4:9-22 10:9-22 17:9-22 24:9-22 30:9-14 31:9-22',
 '1:9-22 7:9-22 14:9-22 21:9-22 28:9-22',
 '4:9-14 5:9-22 8:9-22 12:9-22 19:9-22 23:16-22 25:9-22 26:9-22'
].flatMap((month,i)=>month.split(' ').map(row=>{
 const [day,from,to]=row.split(/[:-]/).map(Number);
 return {data:'2027-'+String(i+1).padStart(2,'0')+'-'+String(day).padStart(2,'0'),da:from*60,a:to*60};
}));
const blocked='divieto_calendario_generale', clear='nessuna_intersezione_calendario_generale';
test('official Annex A: exact dates and windows, 81 days, 973 hours, 52 Sundays',()=>{
 assert.deepEqual(ds,annex);
 assert.equal(ds.length,81);
 assert.equal(new Set(ds.map(x=>x.data)).size,81);
 assert.equal(ds.reduce((a,b)=>a+(b.a-b.da)/60,0),973);
 assert.equal(ds.filter(d=>new Date(d.data).getUTCDay()===0).length,52);
 assert.equal(f.stato,'GU_nazionale_verificata');
 assert.equal(f.codiceRedazionale,'26A06751');
 assert.equal(f.gazzettaNumero,303);
 assert.equal(f.entrataInVigore,'2026-12-31');
 assert.equal(f.fuso,'Europe/Rome');
 assert.match(f.allegatoA,/numeroGazzetta=303/);
});
for (const row of annex) test('Annex A boundaries '+row.data,()=>{
 const p={data:row.data,massaKg:44000,extraurbana:true};
 for(const [da,a,stato] of [[row.da-1,row.da,clear],[row.da,row.da+1,blocked],[row.da,row.a,blocked],[row.a-1,row.a,blocked],[row.a,row.a+1,clear]]){
  const result=v({...p,da,a});
  assert.equal(result.stato,stato);
  assert.equal(result.autorizza,false);
  assert.equal(result.fonte,f.stato);
  if(stato===blocked)assert.deepEqual(result.finestra,row);
 }
});
test('all other days: absence from general calendar is not a permit',()=>{
 const listed=new Set(annex.map(row=>row.data)); let absent=0;
 for(let t=Date.UTC(2027,0,1);t<Date.UTC(2028,0,1);t+=86400000){
  const data=new Date(t).toISOString().slice(0,10);
  if(listed.has(data)) continue;
  absent++;
  assert.equal(v({data,massaKg:44000,extraurbana:true,da:0,a:1440}).stato,clear);
  assert.equal(v({data,massaKg:44000,extraurbana:true,da:0,a:1440}).autorizza,false);
 }
 assert.equal(absent,284);
 assert.equal(listed.has('2027-01-02'),false);
});
test('mass, urban road, unknown and special regimes fail closed; no inferred authorization',()=>{
 const p={data:'2027-08-07',massaKg:44000,extraurbana:true,da:480,a:481};
 assert.equal(v({...p,massaKg:7500}).stato,clear);
 assert.equal(v({...p,massaKg:7501}).stato,blocked);
 assert.equal(v({...p,extraurbana:false}).stato,clear);
 for(const patch of [{regime:'intermodale'},{regime:'ADR'},{regime:'porto'},{regime:'deroga'},{regime:'vuoto'},{extraurbana:undefined},{massaKg:undefined},{massaKg:0},{massaKg:NaN},{data:'2028-08-07'},{data:'2027-02-29'},{da:-1},{da:480,a:480},{a:1441}]){
  assert.deepEqual(v({...p,...patch}),{stato:'da_verificare',autorizza:false});
 }
 for(const patch of [{massaKg:7500},{extraurbana:false},{}]) assert.equal(v({...p,...patch}).autorizza,false);
});
