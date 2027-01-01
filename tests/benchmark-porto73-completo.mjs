/** New synthetic daily cohorts, not historical months. All five movement
 * kinds exercise the exact V7.2/V7.3 planner and a paired valid baseline. */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {DEFAULTS,makeEnv,evaluate,normalizeTrip,rng} from '../engine.js';
import {piano72} from '../piano72.mjs';
import {guardiaPorto73,tipoLP73} from '../porto73.mjs';
import {verify} from './verify.mjs';
const N=Number(process.argv[2]??400),output=process.argv[3]??'/tmp/porto73-completo.json';
if(!Number.isSafeInteger(N)||N<1||N>1000)throw Error('N');
const oggi='2027-01-11',data='2027-01-12',meta={verificato:true,fonte:'fixture sintetica',rilevatoIl:'2027-01-11T08:00:00Z'},cfg={...DEFAULTS,portService:10,navettaValue:0};
const ids=['B','N','S','C1','C2','C3'],positions={B:[0,0],N:[6,0],S:[32,0],C1:[9,10],C2:[24,12],C3:[-12,9]};
const rows=[],kinds=['ritiro_vuoto_magazzino','ritiro_pieno_magazzino','ritiro_vuoto_viaggio','ritiro_pieno_viaggio','consegna_pieno_precedente'];
for(let i=0;i<N;i++){
 const seed=75100+i,rnd=rng(seed),n=1+i%4,tt=Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,a===b?0:Math.round(10+Math.hypot(positions[a][0]-positions[b][0],positions[a][1]-positions[b][1])*(.9+.2*rnd()))]))])),env={...makeEnv(ids.map(id=>({id,nome:id,tipo:id==='B'?'deposito':id.startsWith('C')?'cliente':'porto',porto:['N','S'].includes(id)?id:null,orari:{'*':[[0,1440]]}})),tt,{dwell:t=>({min:t.mag64?.tipo==='porto'?10:40})}),porto73Attivo:true};
 const drivers=Array.from({length:25},(_,j)=>({id:'D'+String(j+1).padStart(2,'0'),nome:'Sintetico',base:'B',formati:['40'],compagnie:['MSC'],semirimorchio:false})),lists=new Map(drivers.map(d=>[d.id,[]])),trips=[],prove=[],links=[],counts=Object.fromEntries(kinds.map(k=>[k,0]));
 const add=(d,ts)=>{const a=[...lists.get(d.id),...ts].map(normalizeTrip).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));if(!evaluate(d,a,env,cfg).ok)return false;lists.set(d.id,a);trips.push(...ts);return true;};
 const baseTrip=(id,ora,alt={})=>({id,uid:'U'+id,cliente:'C1',tipo:'diretto',operazione:'scarico',ritiro:'N',destinazione:'C1',riconsegna:'B',data,ora,compagnia:'MSC',formato:'40',valore:20,...alt});
 for(let j=0;j<n;j++){
  const terminal=j%2?'S':'N',pos='POS'+j,ts=[];
  for(const [k,ora]of ['07:00','09:15','13:00','15:15'].entries()){
   const band=k<2?'M':'P',allowed=k<2?kinds:kinds.filter(x=>!x.endsWith('_viaggio')),tipo=allowed[Math.floor(rnd()*allowed.length)],id='L'+j+'-'+k,container='TEST'+id,ciclo='CICLO'+id,cutoff=data+'T'+(band==='M'?'11:50':'17:50');counts[tipo]++;
   if(tipo==='consegna_pieno_precedente'){
    const t=baseTrip(id,ora,{cliente:'PIAZZALE',recupero:true,operazione:'carico',ritiro:'B',destinazione:terminal,riconsegna:terminal,container,booking:'BOOK'+id,valore:null,mag64:{tipo:'porto',ciclo,magazzino:'B'},servizio:'Lavorato Porto',accettazione:{apertura:data+'T06:00',cutoff}});
    prove.push({viaggio:id,container,ciclo,magazzino:'B',terminal,booking:t.booking,data,fascia:band,posizione:pos,presente:true,depositoCompletato:true,accettazione:'accettato',fonteAccettazione:'Porti LTS',apertura:t.accettazione.apertura,cutoff,...meta});ts.push(t);
   }else{
    const pieno=tipo.includes('_pieno_'),viaggio=tipo.endsWith('_viaggio'),next='V-'+id,apertura=data+'T06:00';
    const x={tipo,ciclo,pienoVuoto:pieno?'pieno':'vuoto',destinazione:'B',rifAutorizzazione:'REL'+id,apertura,cutoff,servizioMin:10,...(viaggio?{viaggioSuccessivo:next,uidSuccessivo:'U'+next}:{})};
    ts.push(baseTrip(id,ora,{cliente:'PIAZZALE',tipo:'diretto',operazione:pieno?'scarico':'carico',ritiro:terminal,destinazione:'B',riconsegna:'B',container,valore:null,servizio:'Lavorato Porto',porto73:x}));
    prove.push({viaggio:id,container,ciclo,terminal,destinazione:'B',data,fascia:band,posizione:pos,tipoMovimento:tipo,pienoVuoto:x.pienoVuoto,ritiroAutorizzato:true,rifAutorizzazione:x.rifAutorizzazione,osservazioneContainer:'OBS'+id,apertura,cutoff,servizioMin:10,viaggioSuccessivo:x.viaggioSuccessivo??null,uidSuccessivo:x.uidSuccessivo??null,terminalLoc:env.loc[terminal],...meta});
    if(viaggio)links.push(baseTrip(next,'13:00',{container,ritiro:'B',operazione:pieno?'scarico':'carico',riconsegna:terminal,...(pieno?{mag64:{tipo:'consegna',magazzino:'B',ciclo:'SUCCESSIVO'+id},sedeTariffaria:'C1',servizioTariffario:'diretto'}:{})}));
   }
  }assert.ok(add(drivers[j],ts));
 }
 let cur=n;for(const t of links)assert.ok(add(drivers[cur++],[t]));
 for(let j=cur;j<25;j++){if(rnd()<.1)continue;const terminal=rnd()<.5?'N':'S',c='C'+(1+Math.floor(rnd()*3)),ora=rnd()<.5?'07:00':'13:00';assert.ok(add(drivers[j],[baseTrip('V'+j,ora,{cliente:c,destinazione:c,ritiro:terminal})]));}
 const rates=['C1','C2','C3'].map((x,i)=>({id:x,cliente:x,sede:x,servizio:'diretto',trasfertaCents:[1000,2000,3000][i],extraCents:0,...meta})),pianoBase={cfg,byDriver:drivers.map(driver=>{const ts=lists.get(driver.id);return {driver,trips:ts,ev:evaluate(driver,ts,env,cfg)};}),unassigned:[]};
 const config={attivo:true,modalita:'simulazione',regimeCompleto:true,importoFasciaCents:1500,fasce:{M:{da:'06:00',a:'12:00'},P:{da:'12:00',a:'18:00'}},attestazioni:prove,scenariRischio:[{id:'traffico',fonte:'ipotesi',guidaPct:15,servizioPct:10},{id:'scarico',fonte:'ipotesi',guidaPct:5,servizioPct:25}],...meta};
 const p=piano72({trips,drivers,env,cfg,oggi,pianoBase,economia:{tariffe:rates,porto73:config},maxTentativi:40,tempoMs:1000});
 assert.equal(p.ok,true,p.motivo+':'+p.dettaglio);assert.equal(p.errore,null);
 assert.deepEqual(verify(p.piano,trips,env),[]);assert.equal(p.piano.kpi.assigned,trips.length);assert.equal(p.porto73.posizioni.length,2*n);assert.equal(guardiaPorto73(p.porto73,p.base.porto73),null);assert.ok(p.metriche.vuotoMin<=p.base.metriche.vuotoMin);
 assert.ok(Number.isSafeInteger(p.metriche.nettoCents)&&p.metriche.nettoCents>=p.base.metriche.nettoCents);
 const band=new Map();for(const v of p.porto73.voci){const k=JSON.stringify([v.autista,v.data,v.fascia]);band.set(k,(band.get(k)??0)+(v.cents??0));}assert.ok([...band.values()].every(x=>x===1500));
 rows.push({seed,posizioni:n,trips:trips.length,lp:n*4,counts,linked:links.length,miste:p.porto73.miste,vuotoPrima:p.base.metriche.vuotoMin,vuoto:p.metriche.vuotoMin,centsPrima:p.base.metriche.nettoCents,cents:p.metriche.nettoCents,mosse:p.mossePorto73,scarti:p.scartiPorto73});
}
fs.writeFileSync(output,JSON.stringify(rows,null,2));const sum=k=>rows.reduce((n,r)=>n+(r[k]??0),0);
console.log(JSON.stringify({scenari:N,autisti:25,viaggi:sum('trips'),lp:sum('lp'),tipi:Object.fromEntries(kinds.map(k=>[k,rows.reduce((a,r)=>a+r.counts[k],0)])),passaggi:sum('linked'),miste:sum('miste'),vuotoPrima:sum('vuotoPrima'),vuoto:sum('vuoto'),centsPrima:sum('centsPrima'),cents:sum('cents'),mosse:sum('mosse')},null,2));
