/** Explicit fictitious example: Naples–Salerno distances and tariffs are
 * synthetic. Only gate hours are those supplied on 25 Dec. */
import {makeEnv,DEFAULTS,normalizeTrip,evaluate} from '../../engine.js';
import {conCalendarioTerminal73} from '../../calendarioTerminal73.mjs';
import {piano72} from '../../piano72.mjs';
const data='2027-01-13',meta={verificato:true,fonte:'fixture sintetica',rilevatoIl:'2027-01-12T08:00:00Z'};
export function demoPosizionamenti73(navettaCents=0){
 const L=[{id:'B',nome:'Magazzino',tipo:'deposito'},{id:'A',nome:'CONATECO',tipo:'terminal',porto:'NA'},{id:'S',nome:'SCT',tipo:'terminal',porto:'SA'},{id:'C',nome:'Cliente demo',tipo:'cliente'}],pos={B:10,A:0,S:40,C:20},ids=L.map(l=>l.id),metri=Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,1000*Math.abs(pos[a]-pos[b])]))])),tt=Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,Math.abs(pos[a]-pos[b])]))]));
 const env={...conCalendarioTerminal73(makeEnv(L,tt,{dwell:()=>({min:10})}),{associazioni:[{id:'A',calendario:'conateco'},{id:'S',calendario:'sct'}],magazzini:['B']}),porto73Attivo:true},cfg={...DEFAULTS,portService:5,navettaValue:navettaCents/100,portHours:{NA:null,SA:null}};
 const drivers=[1,2].map(n=>({id:'D'+n,nome:'Autista '+n,base:'B',formati:['40'],compagnie:['MSC']}));
 const trip=(id,ora,ritiro,riconsegna,alt={})=>normalizeTrip({id,uid:'U'+id,cliente:'Cliente demo',tipo:'diretto',data,ora,ritiro,destinazione:'C',riconsegna,operazione:'carico',compagnia:'MSC',formato:'40',valore:20,...alt});
 const A=trip('A','08:00','B','A'),B=trip('B','08:00','B','S');
 const lp=(id,terminal)=>{const container='TEST'+id,ciclo='CICLO'+id,apertura=data+'T07:00',cutoff=data+'T18:00',rifAutorizzazione='RIL-'+id,x={tipo:'ritiro_pieno_magazzino',ciclo,pienoVuoto:'pieno',destinazione:'B',rifAutorizzazione,apertura,cutoff,servizioMin:10};const t=trip(id,'14:00',terminal,'B',{cliente:'Piazzale',sedeTariffaria:'B',destinazione:'B',operazione:'scarico',servizio:'Lavorato Porto',valore:null,container,porto73:x});const e={viaggio:id,container,ciclo,terminal,destinazione:'B',data,fascia:'P',posizione:'POS-'+terminal,tipoMovimento:x.tipo,pienoVuoto:'pieno',ritiroAutorizzato:true,rifAutorizzazione,osservazioneContainer:'OBS-'+id,apertura,cutoff,servizioMin:10,viaggioSuccessivo:null,uidSuccessivo:null,terminalLoc:env.loc[terminal],...meta};return [t,e];};
 const [C,eC]=lp('C','S'),[D,eD]=lp('D','A'),groups=[{driver:drivers[0],trips:[A,C],ev:evaluate(drivers[0],[A,C],env,cfg)},{driver:drivers[1],trips:[B,D],ev:evaluate(drivers[1],[B,D],env,cfg)}];
 const r=piano72({trips:[A,B,C,D],drivers,env,cfg,oggi:'2027-01-12',pianoBase:{cfg,byDriver:groups,unassigned:[]},maxTentativi:1,economia:{tariffe:[{id:'t',cliente:'Cliente demo',sede:'C',servizio:'diretto',trasfertaCents:2000,extraCents:0,...meta},{id:'n',cliente:'Piazzale',sede:'B',servizio:'navetta',navettaCents,...meta},{id:'n2',cliente:'Cliente demo',sede:'C',servizio:'navetta',navettaCents,...meta}],porto73:{attivo:true,modalita:'simulazione',regimeCompleto:true,importoFasciaCents:1500,fasce:{M:{da:'06:00',a:'12:00'},P:{da:'12:00',a:'18:00'}},attestazioni:[eC,eD],scenariRischio:[{id:'stress',fonte:'fixture',guidaPct:15,servizioPct:20}],...meta}},posizionamenti73:{attivo:true,modalita:'simulazione',matriceMetri:metri,...meta}});
 return {r,env};
}
