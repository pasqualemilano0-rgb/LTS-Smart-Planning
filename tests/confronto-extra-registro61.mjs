/** Compare 200 entirely synthetic days to the actual Registro domain.
 * No database access, no private/input real records. All selected extra
 * amounts known and equal for daily allowance; historic vs proposal
 * differences are tested separately in extra72.test.mjs. */
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {rng} from '../engine.js';
import {calcolaEconomia72} from '../economia72.mjs';
const arg=process.argv[2];if(!arg)throw Error('Percorso clone Registro richiesto');
const {buildTripAmountContext,tripAmounts}=await import(pathToFileURL(resolve(arg,'shared/domain.mjs')));
const r=rng(76129),meta={verificato:true,fonte:'regola sintetica',rilevatoIl:'2027-01-10T00:00:00Z'},price={sabatoTrasferta:5400,sabatoPorto:5000,preOrario:1000,adr:1000,pernotto:3000,facchinaggioBilico:1500,facchinaggioReefer:3000};
const tariff={id:'base',cliente:'*',sede:'*',servizio:'*',trasfertaCents:2000,extraCents:0,...meta};
const regoleExtra=Object.entries(price).map(([codice,extraCents])=>({id:codice,codice,cliente:'*',sede:'*',servizio:'*',extraCents,...meta}));
let trips=0,days=0,duplicates=0;
for(let n=0;n<200;n++){
 const count=3+Math.floor(r()*40),T=Array.from({length:count},(_,i)=>{const servizi=Object.keys(price).filter(()=>r()<.32),data=r()<.5?'2027-01-16':'2027-01-23',autista='D'+(1+Math.floor(r()*4));return {id:'T'+i,cliente:'SINTETICO',tipo:'diretto',data,ora:String(7+i%12).padStart(2,'0')+':00',ritiro:'N',destinazione:'C',riconsegna:'N',autista,extraDettaglio:{servizi,...meta}};});
 const result=calcolaEconomia72({trips:T,assegnazioni:Object.fromEntries(T.map(t=>[t.id,t.autista])),tariffe:[tariff],regoleExtra,navette:[],oggi:'2027-01-11'});
 const groups=new Map();for(const t of T){const a=groups.get(t.autista)??[];a.push({id:t.id,date:t.data,createdAt:t.data+'T'+t.ora+':00Z',fareCents:2000,secondCity:'',sumPickupFares:false,services:t.extraDettaglio.servizi,extraCents:price});groups.set(t.autista,a);}
 const expected=new Map();for(const [autista,rows]of groups){const context=buildTripAmountContext(rows);for(const t of rows){const key=JSON.stringify([autista,t.date]),p=tripAmounts(t,context);assert(!p.missingTariff);expected.set(key,(expected.get(key)??0)+p.totalCents);}}
 const actual=new Map();for(const x of result.righe){const k=JSON.stringify([x.autista,x.data]);actual.set(k,(actual.get(k)??0)+x.nettoCents);}
 assert.deepEqual([...actual].sort(),[...expected].sort());assert.equal(result.programmatoCents,[...expected.values()].reduce((a,b)=>a+b,0));
 trips+=T.length;days+=expected.size;duplicates+=result.righe.flatMap(r=>r.extraVoci).filter(v=>v.stato==='incluso_giornaliero').length;
}
console.log(JSON.stringify({scenari:200,trips,giornateAutista:days,duplicazioniEvitate:duplicates,esito:'PASS'}));
if(process.argv[3]){
 const {calcolaEconomia72:legacy}=await import(pathToFileURL(resolve(process.argv[3],'economia72.mjs')));
 const rr=rng(76130);let checked=0;
 for(let n=0;n<200;n++){
  const ts=Array.from({length:1+Math.floor(rr()*30)},(_,i)=>({id:'V'+i,cliente:'SINTETICO',tipo:'diretto',data:rr()<.5?'2027-01-16':'2027-01-23',ora:'08:00',ritiro:'N',destinazione:'C',riconsegna:'N',...(rr()<.1?{approvato:true,autista:'D1',compensoConfermatoCents:1234}:{})}));
  const args={trips:ts,assegnazioni:Object.fromEntries(ts.map(t=>[t.id,t.autista??'D'+(1+Math.floor(rr()*4))])),tariffe:n%4?[{...tariff,extraCents:n%3?300:0}]:[],navette:[],oggi:'2027-01-11'};
  assert.equal(JSON.stringify(calcolaEconomia72(args)),JSON.stringify(legacy(args)));checked++;
 }
 console.log(JSON.stringify({scenariLegacy:checked,paritaBytePerByte:'PASS'}));
}
