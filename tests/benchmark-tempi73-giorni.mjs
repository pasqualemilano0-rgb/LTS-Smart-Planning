/** Paired prospective SYNTHETIC days. Fleet-wide deterministic assignment
 * followed by actual piano72 validation. Same requests, drivers and search
 * for each timing profile; never real trip records. SCT composite capacity
 * is assessed separately, not split into imaginary individual services. */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {DEFAULTS,makeEnv,evaluate,normalizeTrip,validateTrip,rng,dayIndex} from '../engine.js';
import {conCalendarioTerminal73,CALENDARIO_TERMINAL73} from '../calendarioTerminal73.mjs';
import {conTempiTerminal73,stimaVisitaSct73,coperturaTempi73} from '../tempiTerminal73.mjs';
import {configuraPorto73,analizzaPorto73,candidatoPorto73} from '../porto73.mjs';
import {piano72} from '../piano72.mjs';
import {verify} from './verify.mjs';
const m='MAG',map={CT:'conateco',TF:'tfg',CD:'conateco-dryport',TD:'tfg-dryport',SC:'sct',IC:'intercarrier',MI:'miele',TR:'trasco',NC:'nct'},dep=['IC','MI','TR','NC'];
const pos={MAG:[0,0],CT:[7,1],TF:[8,2],TD:[12,3],CD:[15,5],SC:[54,4],IC:[10,5],MI:[12,7],TR:[17,6],NC:[20,8],C1:[16,10],C2:[24,18],C3:[35,17]};
const L=Object.entries(map).map(([id,k])=>{const c=CALENDARIO_TERMINAL73.find(t=>t.id===k);return {id,nome:c.nome,tipo:c.tipo==='porto'?'terminal':'terminal_esterno',porto:c.porto??'NA',compagnie:c.compagnia?[c.compagnia]:[],orari:{'*':[[0,1440]]}};}).concat([{id:m,nome:'Piazzale sintetico',tipo:'deposito',orari:{'*':[[0,1440]]}},...['C1','C2','C3'].map(id=>({id,nome:'Cliente '+id,tipo:'cliente',orari:{'*':[[0,1440]]}}))]);
const ids=Object.keys(pos),km=Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,a===b?0:Math.ceil(Math.hypot(pos[a][0]-pos[b][0],pos[a][1]-pos[b][1])*1.15)]))]));
const calendario={associazioni:Object.entries(map).map(([id,calendario])=>({id,calendario})),magazzini:[m]};
const fasce={M:{da:'06:00',a:'12:00'},P:{da:'12:00',a:'18:00'}},meta={verificato:true,fonte:'fixture sintetica',rilevatoIl:'2027-01-12T08:00:00Z'},hm=x=>String(Math.floor(x/60)).padStart(2,'0')+':'+String(x%60).padStart(2,'0'),sort=(a,b)=>a.start-b.start||a.id.localeCompare(b.id);
const dayType=i=>i%23>=21?'sabato':'feriale';
/** Synthetic-only counterfactual. Default calendar remains unchanged.
 * The fixture has no manual closures/extra hours; only the explicit unknown
 * operation on a weekday within the original calendar can be lifted.
 * Never use this helper on operational input. */
function conDepositiIpotetici(env){
 const cal=env.calendarioTerminal73;
 return {...env,calendarioTerminal73:{...cal,check:(id,op,a,b,t)=>{
  const failure=cal.check(id,op,a,b,t),l=env.loc[id];
  if(!dep.includes(id)||!['ritiro_vuoto','riconsegna_vuoto'].includes(op)||failure?.code!=='CALENDARIO_DA_VERIFICARE73'||!failure.reason.includes('OPERAZIONE_NON_INDICATA'))return failure;
  if(l.chiusure?.length||l.straordinarie?.length||l.ultimoIngresso)return failure;
  return null; // Only the explicit unknown-direction guard in this fixture.
 }}};
}
export function generaGiornoTempi73(i,ipotesiDepositi=false){
 const seed=90000+i,r=rng(seed),tip=i%4,sab=dayType(i)==='sabato',data=sab?'2027-01-16':'2027-01-13',oggi='2027-01-12';
 const pick=a=>a[Math.floor(r()*a.length)],trips=[],prove=[],drivers=Array.from({length:25},(_,j)=>({id:'D'+String(j+1).padStart(2,'0'),nome:'Autista sintetico',base:m,formati:['40'],compagnie:['MSC'],semirimorchio:false,indisponibile:r()<.08?[data]:[]}));
 const tempo=tip===3?1.18:1,tt=Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,a===b?0:Math.ceil((8+km[a][b]*1.15)*tempo*(.88+.24*r()))]))]));
 const cfg={...DEFAULTS,portService:30,portHours:{NA:null,SA:null},navettaValue:0,portCongestion:{NA:0,SA:0}};
 const env0={...makeEnv(L,tt,{dwell:t=>({min:t.mag64?.tipo==='porto'?5:t.cliente==='C3'?240:tip===3?75:45})}),porto73Attivo:true};
 const strict=conCalendarioTerminal73(env0,calendario),env=ipotesiDepositi?conDepositiIpotetici(strict):strict,n=[36,46,54,46][tip]+Math.floor(r()*7);
 for(let j=0;j<n;j++){
  const id='V'+i+'-'+j,band=r()<.53?'M':'P',ora=hm((band==='M'?420:720)+Math.floor(r()*9)*30),kind=pick(['export','export','import','drop','drop','pieno','vuoto','vuoto']),client=pick(['C1','C2','C3']),ciclo='C-'+id,container='TEST-'+id,cutoff=data+'T'+(band==='M'?'11:55':'18:00'),apertura=data+'T06:00';
  const base={id,uid:'U'+id,cliente:client,tipo:'diretto',operazione:'carico',ritiro:'TD',destinazione:client,riconsegna:'CT',data,ora,compagnia:'MSC',formato:'40',valore:[20,25,30][Number(client.slice(-1))-1]};
  let t,e=null;
  if(kind==='export')t={...base,ritiro:pick(['TD',...dep]),riconsegna:pick(['CT','TF','CD','TD'])};
  else if(kind==='import')t={...base,operazione:'scarico',ritiro:'CT',riconsegna:pick(dep)};
  else if(kind==='drop'){
   const terminal=pick(['CT','TF','CD','TD']);t={...base,cliente:'Piazzale',ritiro:m,destinazione:terminal,riconsegna:terminal,recupero:true,container,booking:'BOOK-'+id,valore:null,servizio:'Lavorato Porto',mag64:{tipo:'porto',ciclo,magazzino:m},accettazione:{apertura,cutoff}};
   e={viaggio:id,container,ciclo,magazzino:m,terminal,booking:t.booking,data,fascia:band,posizione:'POS-'+id,presente:true,depositoCompletato:true,accettazione:'accettato',fonteAccettazione:'Porti LTS',apertura,cutoff,...meta};
  }else{
   const pieno=kind==='pieno',terminal=pieno?'CT':pick(['TD',...dep]),tipo='ritiro_'+kind+'_magazzino',x={tipo,ciclo,pienoVuoto:kind,destinazione:m,rifAutorizzazione:'REL-'+id,apertura,cutoff,servizioMin:10};
   t={...base,cliente:'Piazzale',ritiro:terminal,destinazione:m,riconsegna:m,operazione:pieno?'scarico':'carico',container,valore:null,servizio:'Lavorato Porto',porto73:x};
   e={viaggio:id,container,ciclo,terminal,destinazione:m,data,fascia:band,posizione:'POS-'+id,tipoMovimento:tipo,pienoVuoto:kind,ritiroAutorizzato:true,rifAutorizzazione:x.rifAutorizzazione,osservazioneContainer:'OBS-'+id,apertura,cutoff,servizioMin:10,viaggioSuccessivo:null,uidSuccessivo:null,...meta};
  }
  trips.push(normalizeTrip(t));if(e)prove.push({...e,terminalLoc:env.loc[e.terminal]});
 }
 const porto={attivo:true,modalita:'simulazione',regimeCompleto:true,navettaInclusaFascia:true,importoFasciaCents:1500,fasce,attestazioni:prove,scenariRischio:[{id:'ipotesi',fonte:'stress sintetico',guidaPct:15,servizioPct:20}],...meta};
 const tariffe=['C1','C2','C3'].map((c,j)=>({id:c,cliente:c,sede:c,servizio:'diretto',trasfertaCents:[2000,2500,3000][j],extraCents:0,...meta}));
 const ingressiSct=Array.from({length:2+Math.floor(r()*3)},()=>hm(420+Math.floor(r()*23)*30));
 const sct=ingressiSct.map(ingresso=>stimaVisitaSct73({data,ingresso,consegna:'scarico_pieno',ritiro:'ritiro_vuoto',stessaVisita:true}));
 return {seed,tip,sab,data,oggi,ipotesiDepositi,trips:trips.sort(sort),drivers,env,cfg,porto,tariffe,sct};
}
function saldo(ts){
 const bands=new Set(ts.filter(candidatoPorto73).map(t=>t.data+'|'+(t.ora<'12:00'?'M':'P')));
 return bands.size*1500+ts.filter(t=>!candidatoPorto73(t)).reduce((n,t)=>n+(t.valore??0)*100,0);
}
function baseFleet(x,env,cf){
 const groups=x.drivers.map(driver=>({driver,trips:[],ev:evaluate(driver,[],env,x.cfg)})),unassigned=[];
 for(const t of x.trips){
  const valid=validateTrip(t,env);
  if(valid.length){unassigned.push({id:t.id,code:valid[0][0],reason:valid[0][1]});continue;}
  // A nominal individual gate check cannot be bypassed by selecting a different driver.
  let best=null,proof=null;
  for(const g of groups){
   if(g.driver.indisponibile.includes(t.data))continue;
   const ts=[...g.trips,t].sort(sort),ev=evaluate(g.driver,ts,env,x.cfg);if(!ev.ok){proof??=ev;continue;}
   if(!analizzaPorto73({cfg:x.cfg,byDriver:[{driver:g.driver,trips:ts,ev}]},cf,x.oggi,{},true).ok)continue;
   const score=[saldo(g.trips),ev.empty-g.ev.empty,ev.engaged-g.ev.engaged,g.driver.id];
   if(!best||score[0]<best.score[0]||score[0]===best.score[0]&&(score[1]<best.score[1]||score[1]===best.score[1]&&(score[2]<best.score[2]||score[2]===best.score[2]&&score[3]<best.score[3])))best={g,ts,ev,score};
  }
  if(best){best.g.trips=best.ts;best.g.ev=best.ev;}else unassigned.push({id:t.id,code:'CAPACITA',reason:proof?.reason??'Nessuna sequenza convalidata'});
 }
 return {cfg:x.cfg,byDriver:groups,unassigned};
}
function run(x,profilo,scenarioDepositi){
 const env=conTempiTerminal73(x.env,calendario,{profilo,scenarioDepositi}),cf=configuraPorto73(x.porto),base=baseFleet(x,env,cf),p=piano72({trips:x.trips,drivers:x.drivers,env,cfg:x.cfg,oggi:x.oggi,pianoBase:base,economia:{porto73:x.porto,tariffe:x.tariffe},maxTentativi:0,tempoMs:0});
 assert.ok(p.ok,p.motivo+':'+p.dettaglio);assert.deepEqual(verify(p.piano,x.trips,env),[]);assert.equal(p.metriche.assegnati+p.metriche.nonAssegnati,x.trips.length);
 const gs=p.piano.byDriver,seen=new Set(gs.flatMap(g=>g.trips.map(t=>t.id)));assert.equal(seen.size,p.metriche.assegnati);
 for(const g of gs){assert.ok(!g.driver.indisponibile.includes(x.data)||g.trips.length===0);const ev=evaluate(g.driver,g.trips,env,x.cfg);assert.ok(ev.ok,ev.reason);}
 const v=p.porto73.voci,band=new Map();for(const a of v){const k=a.autista+'|'+a.data+'|'+a.fascia;band.set(k,(band.get(k)??0)+(a.cents??0));}assert.ok([...band.values()].every(s=>s===1500));
 const pay=gs.reduce((n,g)=>n+saldo(g.trips),0),basePorto=v.reduce((n,a)=>n+(a.cents??0),0),ordinary=gs.flatMap(g=>g.trips).filter(t=>!candidatoPorto73(t));assert.equal(pay,basePorto+ordinary.reduce((n,t)=>n+t.valore*100,0));
 for(const row of p.economia.righe){const j=x.trips.find(t=>t.id===row.id);assert.ok(j);if(!candidatoPorto73(j))assert.equal(row.trasfertaCents,j.valore*100);}
 const cop=coperturaTempi73(p.piano,env),unknown=cop.filter(c=>c.daVerificare).length;
 return {p,env,metrics:{assigned:seen.size,ordinary:ordinary.length,lp:seen.size-ordinary.length,mixed:p.porto73.miste,cents:pay,emptyKm:gs.flatMap(g=>g.ev.seg).filter(s=>s.k==='guida-vuoto').reduce((n,s)=>n+km[s.a][s.b],0),emptyMin:p.metriche.vuotoMin,waitMin:p.metriche.attesaMin,engaged:gs.reduce((n,g)=>n+g.ev.engaged,0),delays:p.metriche.ritardi,available:x.drivers.filter(d=>!d.indisponibile.includes(x.data)).length,unknownGate:unknown,knownGate:cop.length-unknown,unknownSatLP:x.sab?p.porto73.giornate.filter(g=>g.modo!=='nessuna').length:0,depGate:cop.filter(c=>dep.map(d=>map[d]).includes(c.terminal)).length}};
}
export function confrontoGiornoTempi73(i,ipotesiDepositi=false){
 const x=generaGiornoTempi73(i,ipotesiDepositi),a=run(x,'fase10','prudenziale'),b=run(x,'esteso','prudenziale'),c=run(x,'esteso','favorevole');
 let invalidGroups=0,affected=0;for(const g of a.p.piano.byDriver){const ev=evaluate(g.driver,g.trips,b.env,x.cfg);if(!ev.ok||!analizzaPorto73({cfg:x.cfg,byDriver:[{driver:g.driver,trips:g.trips,ev}]},configuraPorto73(x.porto),x.oggi,{},true).ok){invalidGroups++;affected+=g.trips.length;}}
 const sct={richieste:x.sct.length,compatibili:x.sct.filter(s=>s.stato==='compatibile_orario_ordinario').length};
 const example=b.p.piano.byDriver.find(g=>g.trips.length>=2&&g.trips.some(candidatoPorto73)&&g.trips.some(t=>!candidatoPorto73(t)));
 const preview=example?{data:x.data,autista:example.driver.id,cents:saldo(example.trips),rows:example.trips.map(t=>{const p=example.ev.per.find(v=>v.id===t.id),base=dayIndex(t.data)*1440;return {id:t.id,cliente:t.cliente,from:b.env.loc[t.ritiro].nome,to:b.env.loc[t.riconsegna].nome,lp:candidatoPorto73(t),inizio:hm(p.begin-base),fine:hm(p.end-base),cents:b.p.economia.righe.find(r=>r.id===t.id)?.portoCents??t.valore*100};})}:null;
 return {seed:x.seed,tip:x.tip,sab:x.sab,ipotesiDepositi:x.ipotesiDepositi,demand:x.trips.length,baseline:a.metrics,prudente:b.metrics,favorevole:c.metrics,invalidGroups,affected,sct,preview};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const N=Number(process.argv[2]??400),out=process.argv[3]??'/tmp/tempi73-giorni.json',offset=Number(process.argv[4]??0),ipotesi=process.argv[5]==='--ipotesi-depositi',rows=[];assert.ok(Number.isInteger(N)&&N>0&&N<=400&&Number.isInteger(offset)&&offset>=0&&offset+N<=400);
 for(let i=offset;i<offset+N;i++){rows.push(confrontoGiornoTempi73(i,ipotesi));if((i-offset+1)%5===0||i-offset+1===N){fs.writeFileSync(out,JSON.stringify(rows));console.log('completed',i-offset+1,'/',N);}}
}
