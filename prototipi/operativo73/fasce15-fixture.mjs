import {snapshotFasce15} from '../../real.js';
import {dayIndex} from '../../engine.js';
export const DATA='2027-01-04',OGGI='2026-12-27';
export function fixtureF15({date=DATA,driver='D1',values=[null,null,20],classes=['porto_M','porto_M','trasferta']}={}){
 const t=(i)=>({id:driver+'-V'+i,uid:driver+'-U'+i,data:date,cliente:i===2?'CLIENTE DEMO':'PIAZZALE DEMO',destinazione:'SEDE-DEMO',servizio:classes[i]?.startsWith('porto')?'Lavorato Porto':'Trasferta',valore:values[i]});
 const trips=values.map((_,i)=>t(i)),d=dayIndex(date)*1440,per=trips.map((t,i)=>({id:t.id,begin:d+420+i*180,end:d+540+i*180}));
 const S={trips,plan:{cfg:{navettaValue:0},byDriver:[{driver:{id:driver},trips:structuredClone(trips),ev:{ok:true,per}}],unassigned:[]},locks:{},assign:Object.fromEntries(trips.map(t=>[t.id,driver]))};
 const g=snapshotFasce15(S,'base',OGGI).giornate[0];
 const input={firma:g.firma,tariffeSeparate:true,attestazioni:trips.map((t,i)=>({uid:t.uid,classe:classes[i],riferimento:'EVIDENZA-DEMO-'+i,importo:classes[i]==='trasferta'?String(values[i]??''):'',riconcilia:!!values[i]&&classes[i]?.startsWith('porto')})),contabilita:{M:{stato:'non_contabilizzata',riferimento:'RIF-M'},P:{stato:'non_contabilizzata',riferimento:'RIF-P'}},extra:{importo:'0',riferimento:'NESSUN-EXTRA-DEMO'}};
 return {S,g,input};
}
