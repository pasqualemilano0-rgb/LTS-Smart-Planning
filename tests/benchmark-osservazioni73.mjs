/** 400 deterministic ingestion scenarios, not operational simulations.
 * Every row is synthetic; verify no source mixing or calibration. */
import fs from 'node:fs';import assert from 'node:assert/strict';import {auditOsservazioni73} from '../osservazioni73.mjs';import {parseOsservazioni73CSV,esportaOsservazioni73CSV} from '../osservazioni73-csv.mjs';import {esempiOsservazioni73} from '../prototipi/osservazioni73/fixture.mjs';
const now=Date.parse('2026-12-25T13:00:00Z'),rows=esempiOsservazioni73(),audit=righe=>auditOsservazioni73({tipoDati:'sintetici',righe,now});
const out=process.argv[2]??'/tmp/oss73-results.json',results=[];
for(let i=0;i<400;i++){
 const seed=88000+i,mode=i%8,r=rows.map(t=>({...t,idEvento:t.idEvento+'-'+seed,idViaggio:t.idViaggio+'-'+seed}));let expected={validi:r.length,invalidi:0,duplicati:0,utilizzabili:r.length};
 const j=i%20,t=r[j];
 if(mode===1){r.push({...t});expected.duplicati=1;}
 if(mode===2){r.push({...t,pausaPrimaMin:9});expected.validi--;expected.utilizzabili--;expected.invalidi=2;}
 if(mode===3){r.push({...t,idEvento:'ALT-'+seed,idViaggio:'ALT-V-'+seed});expected.validi--;expected.utilizzabili--;expected.invalidi=2;}
 if(mode===4){r[j]={...t,uscita:null,pausaDopoMin:null,verificato:false};expected.utilizzabili--;}
 if(mode===5){r[j]={...t,tipoDati:'osservati',fonte:'operatore'};expected.validi--;expected.utilizzabili--;expected.invalidi=1;}
 if(mode===6){r[j]={...t,inizioServizio:t.uscita};expected.validi--;expected.utilizzabili--;expected.invalidi=1;}
 if(mode===7){r[j]={...t,statoPause:'ignote',pausaPrimaMin:null,pausaDopoMin:null};}
 const a=audit(r);for(const [k,v]of Object.entries(expected))assert.equal(a.report[k],v,seed+' '+k);assert.equal(a.report.candidati.length,0);assert.equal(a.report.aggiornaMotore,false);
 if(a.report.invalidi===0){const csv=esportaOsservazioni73CSV({tipoDati:'sintetici',righe:r,now}),rei=audit(parseOsservazioni73CSV(csv));assert.deepEqual(rei.righe,a.righe);assert.deepEqual(rei.report.gruppi,a.report.gruppi);}
 else assert.throws(()=>esportaOsservazioni73CSV({tipoDati:'sintetici',righe:r,now}));
 results.push({seed,mode,input:r.length,validi:a.report.validi,invalidi:a.report.invalidi,duplicati:a.report.duplicati,utilizzabili:a.report.utilizzabili,candidati:a.report.candidati.length,errori:a.report.errori});
}
const large=Array.from({length:500},(_,i)=>rows.slice(0,20).map(t=>({...t,idEvento:t.idEvento+'-'+i,idViaggio:t.idViaggio+'-'+i,autista:t.autista+'-'+i}))).flat();
const start=performance.now(),a=audit(large),ms=performance.now()-start;assert.equal(a.report.utilizzabili,10000);assert.equal(a.report.candidati.length,0);
const csv=esportaOsservazioni73CSV({tipoDati:'sintetici',righe:large,now});const parsed=parseOsservazioni73CSV(csv);assert.equal(parsed.length,10000);const b=audit(parsed);assert.deepEqual(b.righe,a.righe);assert.deepEqual(b.report.gruppi,a.report.gruppi);
const summary={scenari:results.length,righeTestate:results.reduce((n,x)=>n+x.input,0),quarantena:results.reduce((n,x)=>n+x.invalidi,0),duplicati:results.reduce((n,x)=>n+x.duplicati,0),candidatiSintetici:results.reduce((n,x)=>n+x.candidati,0),batch:{righe:large.length,utilizzabili:a.report.utilizzabili,csvBytes:Buffer.byteLength(csv),auditMs:Math.round(ms),roundtrip:true}};
fs.writeFileSync(out,JSON.stringify({summary,results},null,2));console.log(JSON.stringify(summary,null,2));
