/** Mixed port operations demo, exclusively synthetic in-memory domain data. */
import {OPS,applica,teste} from '../../magazzino64.mjs';
import {OPS_BK,registro,chiaveBk} from '../../booking68.mjs';
import {iso6346Check} from '../../containers.js';
import {DEFAULTS,makeEnv,normalizeTrip,evaluate} from '../../engine.js';
import {preparaPorto73,propostaPortoSnapshot73} from '../../adattatorePorto73.mjs';
const now=Date.parse('2027-01-12T10:00:00+01:00'),meta={verificato:true,fonte:'Dichiarazione sintetica dimostrativa',rilevatoIl:new Date(now).toISOString()};
const LOC=[{id:'MAG',nome:'Piazzale Napoli',cliente:'Piazzale',tipo:'deposito',orari:{'*':[[360,1200]]}},{id:'NA',nome:'CO.NA.TE.CO. (demo)',tipo:'terminal',porto:'NA',orari:{'*':[[360,1080]]}},{id:'TFG',nome:'Terminal Flavio Gioia (demo)',tipo:'terminal',porto:'NA',orari:{'*':[[360,1080]]}},{id:'C1',nome:'Cliente demo A',tipo:'cliente',orari:{'*':[[360,1200]]}},{id:'C2',nome:'Cliente demo B',tipo:'cliente',orari:{'*':[[360,1200]]}}];
const TT=Object.fromEntries(LOC.map(a=>[a.id,Object.fromEntries(LOC.map(b=>[b.id,a.id===b.id?0:15]))]));
const cfg={...DEFAULTS,portService:10,navettaValue:0},drivers=['D1','D2','D3'].map((id,i)=>({id,nome:'Autista '+String(i+1).padStart(2,'0'),base:'MAG',formati:['40'],compagnie:['MSC'],semirimorchio:false}));
const rates=[{id:'tar-A',cliente:'Cliente demo A',sede:'C1',servizio:'diretto',trasfertaCents:1000,extraCents:0,...meta},{id:'tar-B',cliente:'Cliente demo B',sede:'C2',servizio:'diretto',trasfertaCents:2000,extraCents:0,...meta}];
const num=i=>{const s='TSTU'+(450000+i);return s+iso6346Check(s);};
export function eseguiDemo73(scenario='normale'){
 const sab=scenario==='sabato',DATA=sab?'2027-01-16':'2027-01-13',terminalP=sab?'TFG':'NA';
 const db={numero:'DEMO-BK',compagnia:'MSC',terminal:'NA',validoFino:'2027-01-31',qta:2,formato:'40',apertura:DATA+'T06:00',cutoff:DATA+'T18:00',fonte:'Porti LTS'},bid=chiaveBk(db);
 const env=makeEnv(structuredClone(LOC),TT,{dwell:t=>({min:t.mag64?10:60})});
 const S={trips:[],sospesi:[],drivers:structuredClone(drivers),seq:500,locks:{},tomb:{}},obs=[],ritiriPorto=[];
 const add=(tipo,dati,cid)=>{const o={id:'demo-'+(obs.length+1),tipo,cid,origine:'reale',ts:now,dati:structuredClone(dati)};obs.push(o);return o.id;};
 const ctx=()=>({now,env,cfg,drivers:S.drivers,reg:registro(obs),magazzino:'MAG',byNum:Object.fromEntries(teste(obs).map(c=>[c.numero,c])),navi:{[db.numero]:db}});
 const bk=(op,args)=>{const e=OPS_BK[op](registro(obs).find(b=>b.id===bid)??null,S,args,ctx());if(e){applica(S,e.viaggi);add('booking',e.b,e.b.id);}};
 const op=(op,numero,args)=>{const e=OPS[op](teste(obs).find(c=>c.numero===numero),S,{...args,numero},ctx());if(e){applica(S,e.viaggi);add('container',e.c,e.c.numero);}};
 bk('salva',db);
 const LP=[];
 for(let i=1;i<=2;i++){
   const id='V'+i,uid='deposito-'+i,S0={id,uid,uv:2,cliente:'Cliente demo export',compagnia:'MSC',formato:'40',tipo:'diretto',operazione:'carico',data:'2027-01-12',ora:'08:00',ritiro:'NA',destinazione:'C1',riconsegna:'NA',valore:20,booking:db.numero};S.trips.push(S0);bk('ritiro',{uid,numero:num(i)});bk('deposito',{uid});S0.esec='completato';op('ingresso',num(i),{flusso:'export'});op('accettaPieno',num(i),{stato:'accettato',fonte:'Porti LTS'});op('porto',num(i),{data:DATA,ora:i===1?'09:00':'15:00',uid:'porto-'+i,conferma:true});LP.push(S.trips.at(-1));
 }
 const pickup=(i,tipo,ora,terminal)=>{
  const pieno=tipo.includes('_pieno_'),viaggio=tipo.endsWith('_viaggio'),id='RIT'+i,t={id,uid:'U-'+id,uv:2,cliente:'Piazzale',servizio:'Lavorato Porto',tipo:'diretto',operazione:pieno?'scarico':'carico',ritiro:terminal,destinazione:'MAG',riconsegna:'MAG',data:DATA,ora,compagnia:'MSC',formato:'40',container:num(i+2),valore:null,porto73:{tipo,ciclo:'CICLO-RIT-'+i,pienoVuoto:pieno?'pieno':'vuoto',destinazione:'MAG',rifAutorizzazione:'DEMO-REL-'+i,apertura:DATA+'T06:00',cutoff:DATA+'T18:00',servizioMin:10,...(viaggio?{viaggioSuccessivo:'V11',uidSuccessivo:'U-V11'}:{})}};
  const o=add('container',{numero:t.container,compagnia:t.compagnia,formato:t.formato,pienoVuoto:t.porto73.pienoVuoto,direzione:pieno?'import':'export',posizione:terminal,stato:'disponibile_terminal',dispConfermata:DATA+'T06:00'},t.container);
  ritiriPorto.push({viaggio:id,uid:t.uid,container:t.container,ciclo:t.porto73.ciclo,terminal,destinazione:'MAG',data:DATA,tipoMovimento:tipo,pienoVuoto:t.porto73.pienoVuoto,ritiroAutorizzato:true,rifAutorizzazione:t.porto73.rifAutorizzazione,osservazioneContainer:o,apertura:t.porto73.apertura,cutoff:t.porto73.cutoff,servizioMin:10,viaggioSuccessivo:t.porto73.viaggioSuccessivo??null,uidSuccessivo:t.porto73.uidSuccessivo??null,...meta});
  S.trips.push(t);LP.push(t);return t;
 };
 const other=scenario==='altri',empty=pickup(1,other?'ritiro_pieno_viaggio':'ritiro_vuoto_viaggio','07:00','NA');pickup(2,other?'ritiro_vuoto_magazzino':'ritiro_pieno_magazzino','13:00',terminalP);
 S.trips.push({id:'V10',uid:'U-V10',uv:2,cliente:'Cliente demo A',compagnia:'MSC',formato:'40',tipo:'diretto',operazione:'scarico',data:DATA,ora:'07:00',ritiro:'NA',destinazione:'C1',riconsegna:'MAG',valore:10},{id:'V11',uid:'U-V11',uv:2,cliente:'Cliente demo B',compagnia:'MSC',formato:'40',tipo:'diretto',operazione:other?'scarico':'carico',data:DATA,ora:'13:00',ritiro:'MAG',destinazione:'C2',riconsegna:'NA',container:empty.container,valore:20,...(other?{mag64:{tipo:'consegna',magazzino:'MAG',ciclo:'DEMO-SUCCESSIVO'},sedeTariffaria:'C2',servizioTariffario:'diretto'}:{})});
 const terminal=t=>t.porto73?t.ritiro:t.destinazione,fascia=t=>t.ora<'12:00'?'M':'P',ciclo=t=>t.porto73?.ciclo??t.mag64?.ciclo;
 const posizioni=[...new Map(LP.map(t=>[JSON.stringify([fascia(t),terminal(t)]),{id:'N1',data:DATA,fascia:fascia(t),terminal:terminal(t),capienza:2,...meta}])).values()];
 const selezioni=LP.map(t=>({viaggio:t.id,uid:t.uid,container:t.container,ciclo:ciclo(t),data:DATA,fascia:fascia(t),terminal:terminal(t),posizione:'N1',...meta}));
 const fonte={S,obs,navi:[],now,snapshot:{tipo:'simulazione',revisione:'demo-v73-completo',completo:true,osservatoIl:new Date(now).toISOString()},env,cfg,magazzino:'MAG',fasce:{M:{da:'06:00',a:'12:00'},P:{da:'12:00',a:'18:00'}},scenariRischio:[{id:'stress',fonte:'ipotesi',guidaPct:15,servizioPct:20}],posizioni,selezioni,ritiriPorto,regimeCompleto:true};
 const prep=preparaPorto73(fonte),active=prep.trips.filter(t=>t.esec!=='completato');
 if(prep.esclusioniOperative.length)throw Error('Fixture demo incompleta: '+JSON.stringify(prep.diagnostica));
 const evEnv={...env,porto73Attivo:true};
 const pianoBase={cfg,byDriver:drivers.map(driver=>{const ts=active.filter(t=>(scenario==='intera'?(t.mag64||t.porto73?'D1':t.id==='V10'?'D2':'D3'):(t.mag64||t.porto73?t.ora<'12:00'?'D1':'D2':t.id==='V10'?'D2':'D1'))===driver.id).map(normalizeTrip).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));return {driver,trips:ts,ev:evaluate(driver,ts,evEnv,cfg)};}),unassigned:[]};
 const newest=(kind,cid)=>obs.filter(o=>o.tipo===kind&&o.cid===cid).at(-1);
 if(scenario==='revoca')ritiriPorto[1].ritiroAutorizzato=false;
 else if(scenario==='cutoff')newest('booking',bid).dati.cutoff=DATA+'T12:00';
 else if(scenario==='capienza')posizioni.find(p=>p.fascia==='P').capienza=1;
 else if(scenario==='stale')fonte.snapshot.osservatoIl=new Date(now-600000).toISOString();
 else if(sab)env.loc.NA.orari['5']=[[360,720]];
 const r=propostaPortoSnapshot73({fonte,input:{pianoBase,drivers:structuredClone(drivers),maxTentativi:80,tempoMs:1000,economia:{tariffe:rates}}});
 return {r,requests:active.map(t=>({id:t.id,cliente:t.cliente,porto:!!(t.mag64||t.porto73),ora:t.ora})),data:DATA,scenario};
}
