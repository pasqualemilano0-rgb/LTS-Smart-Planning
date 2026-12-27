import fs from 'node:fs';import assert from 'node:assert/strict';import {snapshotFasce15,stimaFasce15} from '../real.js';import {fixtureF15,OGGI} from '../prototipi/operativo73/fasce15-fixture.mjs';
const m={giornateSintetiche:400,autistiPerGiornata:25,autistaGiorno:0,baseCalcolabile:0,shadowCompleta:0,baseDaVerificare:0,bloccate:0,incrementoZero:0,risultatiIncoerenti:0};
for(let i=0;i<400;i++){
 const date=new Date(Date.UTC(2027,0,2+i)).toISOString().slice(0,10),S={trips:[],plan:{cfg:{navettaValue:0},byDriver:[],unassigned:[]},locks:{},assign:{}},entries=[];
 for(let j=0;j<25;j++){
  const mode=(i*25+j)%8,driver='D'+j,p=fixtureF15({date,driver,...(mode===1?{values:[null,null],classes:['porto_M','porto_P']}:mode===2?{values:[0,20],classes:['posizionamento','trasferta']}:{})});
  S.trips.push(...p.S.trips);S.plan.byDriver.push(...p.S.plan.byDriver);Object.assign(S.assign,p.S.assign);
  if(mode===4)S.locks[p.S.trips[0].id]=driver;
  if(mode===3)p.input.attestazioni[0].riferimento='';
  if(mode===5)p.input.contabilita.M.stato='gia_contabilizzata';
  if(mode===6)p.input.extra={importo:'',riferimento:''};
  if(mode===7)p.input.attestazioni[1]={...p.input.attestazioni[0]};
  entries.push({driver,mode,input:p.input});
 }
 const before=JSON.stringify(S),snap=snapshotFasce15(S,'fixture'+i,OGGI);
 assert.equal(snap.giornate.length,25);
 for(const e of entries){
  const g=snap.giornate.find(g=>g.autista===e.driver),r=stimaFasce15(g,{...e.input,firma:g.firma});
  m.autistaGiorno++;
  const expected=[3500,3000,2000,null,null,3500,3500,null][e.mode];
  if(r.baseTotaleCents!==expected||r.autorizza||r.aggiornaPiano||r.assegna||e.mode===5&&r.portoNuovoCents!==0||e.mode===6&&r.totaleConExtraCents!==null)m.risultatiIncoerenti++;
  if(r.baseTotaleCents===null)m.bloccate++;else m.baseCalcolabile++;
  if(r.stato==='PROPOSTA_ECONOMICA_SHADOW')m.shadowCompleta++;
  if(r.stato==='BASE_DESCRITTIVA_DA_VERIFICARE')m.baseDaVerificare++;
  if(e.mode===5&&r.portoNuovoCents===0)m.incrementoZero++;
 }
 assert.equal(JSON.stringify(S),before);
}
assert.equal(m.risultatiIncoerenti,0);
const out=JSON.stringify(m,null,2);if(process.argv[2])fs.writeFileSync(process.argv[2],out+'\n');console.log(out);
