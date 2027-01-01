/** Anteprima: dominio reale eseguito ESCLUSIVAMENTE su oggetti in memoria
 * sintetici. Nessun DB, nessun accesso all'app, nessun collegamento remoto. */
import {OPS,applica,teste} from '../../magazzino64.mjs';
import {OPS_BK,registro,chiaveBk} from '../../booking68.mjs';
import {iso6346Check} from '../../containers.js';
import {DEFAULTS,makeEnv,normalizeTrip,evaluate} from '../../engine.js';
import {preparaPorto73,propostaPortoSnapshot73} from '../../adattatorePorto73.mjs';
const DATA='2027-01-13',now=Date.parse('2027-01-12T10:00:00+01:00');
const meta={verificato:true,fonte:'Dichiarazione sintetica dimostrativa',rilevatoIl:new Date(now).toISOString()};
const LOC=[{id:'MAG',nome:'Piazzale Napoli',cliente:'Piazzale',tipo:'deposito',orari:{'*':[[360,1080]]}},{id:'NA',nome:'Terminal Napoli (demo)',tipo:'terminal',porto:'NA',orari:{'*':[[360,1080]]}},{id:'C1',nome:'Cliente demo A',tipo:'cliente',orari:{'*':[[360,1200]]}},{id:'C2',nome:'Cliente demo B',tipo:'cliente',orari:{'*':[[360,1200]]}}];
const TT=Object.fromEntries(LOC.map(a=>[a.id,Object.fromEntries(LOC.map(b=>[b.id,a.id===b.id?0:15]))]));
const cfg={...DEFAULTS,portService:10,navettaValue:0};
const drivers=['D1','D2','D3'].map((id,i)=>({id,nome:'Autista '+String(i+1).padStart(2,'0'),base:'MAG',formati:['40'],compagnie:['MSC'],semirimorchio:false}));
const db={numero:'DEMO-BK',compagnia:'MSC',terminal:'NA',validoFino:'2027-01-31',qta:4,formato:'40',apertura:DATA+'T06:00',cutoff:DATA+'T18:00',fonte:'Porti LTS'},bid=chiaveBk(db);
const ordinary=(id,c,ora,valore)=>({id,uid:'U-'+id,uv:2,cliente:c==='C1'?'Cliente demo A':'Cliente demo B',compagnia:'MSC',formato:'40',tipo:'diretto',operazione:'scarico',data:DATA,ora,ritiro:'NA',destinazione:c,riconsegna:'MAG',valore});
const rates=[{id:'tar-A',cliente:'Cliente demo A',sede:'C1',servizio:'diretto',trasfertaCents:1000,extraCents:0,...meta},{id:'tar-B',cliente:'Cliente demo B',sede:'C2',servizio:'diretto',trasfertaCents:2000,extraCents:0,...meta}];
const num=i=>{const s='TSTU'+(450000+i);return s+iso6346Check(s);};
export function eseguiDemo73(scenario='normale'){
  const env=makeEnv(structuredClone(LOC),TT,{dwell:t=>({min:t.mag64?10:60})});
  const S={trips:[],sospesi:[],drivers:structuredClone(drivers),seq:500,locks:{},tomb:{}},obs=[];
  const add=(tipo,dati,cid)=>{obs.push({id:'demo-'+(obs.length+1),tipo,cid,origine:'reale',ts:now,dati:structuredClone(dati)});};
  const ctx=()=>({now,env,cfg,drivers:S.drivers,reg:registro(obs),magazzino:'MAG',byNum:Object.fromEntries(teste(obs).map(c=>[c.numero,c])),navi:{[db.numero]:db}});
  const bk=(op,args)=>{const e=OPS_BK[op](registro(obs).find(b=>b.id===bid)??null,S,args,ctx());if(e){applica(S,e.viaggi);add('booking',e.b,e.b.id);}};
  const op=(op,numero,args)=>{const e=OPS[op](teste(obs).find(c=>c.numero===numero),S,{...args,numero},ctx());if(e){applica(S,e.viaggi);add('container',e.c,e.c.numero);}};
  bk('salva',db);
  const LP=[];
  for(let i=1;i<=4;i++){
    const id='V'+i,uid='deposito-'+i,S0={id,uid,uv:2,cliente:'Cliente demo export',compagnia:'MSC',formato:'40',tipo:'diretto',operazione:'carico',data:'2027-01-12',ora:'08:00',ritiro:'NA',destinazione:'C1',riconsegna:'NA',valore:20,booking:db.numero};S.trips.push(S0);
    bk('ritiro',{uid,numero:num(i)});bk('deposito',{uid});S0.esec='completato';op('ingresso',num(i),{flusso:'export'});op('accettaPieno',num(i),{stato:'accettato',fonte:'Porti LTS'});op('porto',num(i),{data:DATA,ora:['07:00','09:00','13:00','15:00'][i-1],uid:'porto-'+i,conferma:true});LP.push(S.trips.at(-1));
  }
  S.trips.push(ordinary('V10','C1','07:00',10),ordinary('V11','C2','13:00',20));
  const posizioni=['M','P'].map(fascia=>({id:'N1',data:DATA,fascia,terminal:'NA',capienza:2,...meta}));
  const selezioni=LP.map((t,i)=>({viaggio:t.id,uid:t.uid,container:t.container,ciclo:t.mag64.ciclo,data:t.data,fascia:i<2?'M':'P',terminal:'NA',posizione:'N1',...meta}));
  const fonte={S,obs,navi:[],now,snapshot:{tipo:'simulazione',revisione:'demo-v73',completo:true,osservatoIl:new Date(now).toISOString()},env,cfg,magazzino:'MAG',fasce:{M:{da:'06:00',a:'12:00'},P:{da:'12:00',a:'18:00'}},scenariRischio:[{id:'stress',fonte:'ipotesi',guidaPct:15,servizioPct:20}],posizioni,selezioni};
  // Base from the verified fixture, not from stale live data. The separate
  // failure scenarios deliberately revoke a synthetic source after capture.
  const prep=preparaPorto73(fonte),active=prep.trips.filter(t=>t.esec!=='completato');
  if(prep.esclusioniOperative.length)throw Error('Fixture demo incompleta: '+JSON.stringify(prep.diagnostica));
  const pianoBase={cfg,byDriver:drivers.map(driver=>{const ts=active.filter(t=>(t.mag64?'D1':t.id==='V10'?'D2':'D3')===driver.id).map(normalizeTrip).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));return {driver,trips:ts,ev:evaluate(driver,ts,env,cfg)};}),unassigned:[]};
  const newest=(kind,cid)=>obs.filter(o=>o.tipo===kind&&o.cid===cid).at(-1);
  if(scenario==='revoca'){const o=newest('container',LP[2].container);o.dati.mag.acc.stato='non_accettato';}
  else if(scenario==='cutoff')newest('booking',bid).dati.cutoff=DATA+'T12:00';
  else if(scenario==='capienza')posizioni[1].capienza=1;
  else if(scenario==='stale')fonte.snapshot.osservatoIl=new Date(now-600000).toISOString();
  const r=propostaPortoSnapshot73({fonte,input:{pianoBase,drivers:structuredClone(drivers),maxTentativi:80,tempoMs:1000,economia:{tariffe:rates}}});
  return {r,requests:active.map(t=>({id:t.id,cliente:t.cliente,porto:!!t.mag64,ora:t.ora})),data:DATA,scenario};
}
