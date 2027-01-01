import {DEFAULTS,makeEnv} from '../../engine.js';
import {iso6346Check} from '../../containers.js';
import {propostaIntegrata73} from '../../integrata73.mjs';
import {esempiOsservazioni73} from '../osservazioni73/fixture.mjs';
const data='2027-01-13',now=Date.parse('2027-01-12T10:00:00+01:00'),meta={verificato:true,fonte:'fixture: rilascio confermato',rilevatoIl:new Date(now).toISOString()};
const LOC=[{id:'MAG',nome:'Piazzale',tipo:'deposito',orari:{'*':[[360,1200]]}},{id:'CT',nome:'SCT',tipo:'terminal',porto:'SA',orari:{'*':[[0,1440]]}},{id:'TFG',nome:'TFG',tipo:'terminal',porto:'NA',orari:{'*':[[0,1440]]}},{id:'CLI',nome:'Cliente demo',tipo:'cliente',orari:{'*':[[360,1200]]}}],TT=Object.fromEntries(LOC.map(a=>[a.id,Object.fromEntries(LOC.map(b=>[b.id,a.id===b.id?0:15]))]));
const cfg={...DEFAULTS,portService:10,navettaValue:10},env=makeEnv(LOC,TT,{dwell:t=>({min:t.mag64?10:60})});
const D=(n=3)=>Array.from({length:n},(_,i)=>({id:'D'+(i+1),nome:'Autista '+(i+1),base:'MAG',formati:['40'],compagnie:['MSC'],semirimorchio:false}));
const number=i=>{const s='TSTU'+(460000+i);return s+iso6346Check(s);};
const P=(i,tipo,ora,o={})=>{const id='P'+i,pieno=tipo.includes('_pieno_'),viaggio=tipo.endsWith('_viaggio'),d=o.data??data;
 return {id,uid:'U-'+id,uv:2,cliente:'Piazzale',servizio:'Lavorato Porto',tipo:'diretto',operazione:pieno?'scarico':'carico',ritiro:o.terminal??'CT',destinazione:'MAG',riconsegna:'MAG',data:d,ora,compagnia:'MSC',formato:'40',container:number(i),valore:null,porto73:{tipo,ciclo:'RIT-'+i,pienoVuoto:pieno?'pieno':'vuoto',destinazione:'MAG',rifAutorizzazione:'REL-'+i,apertura:d+'T06:00',cutoff:d+'T18:00',servizioMin:10,...(viaggio?{viaggioSuccessivo:'V'+i,uidSuccessivo:'U-V'+i}:{}),...o.porto73}};
};
const V=(i,o={})=>({id:'V'+i,uid:'U-V'+i,uv:2,cliente:'Cliente demo',tipo:'diretto',operazione:'carico',ritiro:'MAG',destinazione:'CLI',riconsegna:'CT',data,ora:'13:00',compagnia:'MSC',formato:'40',container:number(i),valore:20,...o});
const rate={id:'normale',cliente:'Cliente demo',sede:'CLI',servizio:'diretto',trasfertaCents:2000,extraCents:0,...meta};
const source=(ps,vs=[],options={})=>{
 const obs=ps.map(t=>({id:'OBS-'+t.id,tipo:'container',origine:'reale',cid:t.container,ts:now,dati:{numero:t.container,compagnia:t.compagnia,formato:t.formato,pienoVuoto:t.porto73.pienoVuoto,direzione:t.operazione==='carico'?'export':'import',posizione:t.ritiro,stato:'disponibile_terminal',dispConfermata:t.data+'T06:00'}}));
 const ritiriPorto=ps.map(t=>({viaggio:t.id,uid:t.uid,container:t.container,ciclo:t.porto73.ciclo,terminal:t.ritiro,destinazione:t.destinazione,data:t.data,tipoMovimento:t.porto73.tipo,pienoVuoto:t.porto73.pienoVuoto,ritiroAutorizzato:true,rifAutorizzazione:t.porto73.rifAutorizzazione,osservazioneContainer:'OBS-'+t.id,apertura:t.porto73.apertura,cutoff:t.porto73.cutoff,servizioMin:t.porto73.servizioMin,viaggioSuccessivo:t.porto73.viaggioSuccessivo??null,uidSuccessivo:t.porto73.uidSuccessivo??null,...meta}));
 const posizioni=[...new Map(ps.map(t=>{const fascia=t.ora<'12:00'?'M':'P',key=JSON.stringify([t.data,fascia,t.ritiro]);return[key,{id:'POS1',data:t.data,fascia,terminal:t.ritiro,capienza:ps.length,...meta}];})).values()];
 const selezioni=ps.map(t=>({viaggio:t.id,uid:t.uid,container:t.container,ciclo:t.porto73.ciclo,data:t.data,fascia:t.ora<'12:00'?'M':'P',terminal:t.ritiro,posizione:'POS1',...meta}));
 return {S:{trips:[...ps,...vs],sospesi:[],drivers:D(),locks:{}},obs,navi:[],now,snapshot:{tipo:'simulazione',revisione:'fixture',osservatoIl:new Date(now).toISOString(),completo:true},env,cfg,magazzino:'MAG',fasce:{M:{da:'06:00',a:'12:00'},P:{da:'12:00',a:'18:00'}},scenariRischio:[{id:'stress',fonte:'ipotesi',guidaPct:15,servizioPct:20}],posizioni,selezioni,ritiriPorto,regimeCompleto:true,...options};
};

export function fixtureIntegrata73(mode='normale'){
 const ps=[P(1,'ritiro_pieno_magazzino','07:30'),P(2,'ritiro_vuoto_magazzino','09:00')],v=V(3,{cliente:'Cliente demo',ora:'13:00'}),f=source(ps,[v],{navettaInclusaFascia:true});
 f.S.drivers=D(25);f.S.drivers.slice(1).forEach(d=>d.indisponibile=[data]);
 const calendario={associazioni:[{id:'CT',calendario:'sct'},{id:'TFG',calendario:'tfg'}],magazzini:['MAG']};
 const matriceMetri=Object.fromEntries(LOC.map(a=>[a.id,Object.fromEntries(LOC.map(b=>[b.id,a.id===b.id?0:15000]))]));
 const input={maxTentativi:30,tempoMs:1800,economia:{tariffe:[rate]},posizionamenti73:{attivo:true,modalita:'simulazione',matriceMetri,...meta},capacita73:{attivo:true,modalita:'simulazione',maxMetriAggiuntivi:10000,maxMinutiAggiuntivi:20},attese73:{attivo:true,modalita:'simulazione',maxSpostamentoMin:120,maxTentativi:5,tempoMs:1500,alternative:[{id:v.id,uid:v.uid,data:v.data,oraAttuale:v.ora,flessibile:true,orari:['12:15','13:00'],...meta}],...meta}};
 if(mode==='revoca')f.ritiriPorto[1].ritiroAutorizzato=false;
 if(mode==='chiuso')calendario.associazioni=calendario.associazioni.filter(a=>a.id!=='CT');
 if(mode==='assente')f.S.drivers[0].indisponibile=[data];
 if(mode==='fisso')input.attese73.alternative=[];
 const osservazioni={tipoDati:'sintetici',righe:esempiOsservazioni73()};
 return {fonte:f,input,calendario,osservazioni};
}
export function demoIntegrata73(mode){return propostaIntegrata73(fixtureIntegrata73(mode));}
export function fixtureFasce73(sabato=false){
 const x=fixtureIntegrata73('fisso'),d=sabato?'2027-01-16':data;
 const ps=[P(1,'ritiro_pieno_magazzino','07:30',{data:d}),P(2,'ritiro_vuoto_magazzino','09:00',{data:d})];
 if(!sabato)ps.push(P(3,'ritiro_pieno_magazzino','13:00'),P(4,'ritiro_vuoto_magazzino','14:30'));
 x.fonte=source(ps,[],{navettaInclusaFascia:true});x.fonte.S.drivers=D(1);
 return x;
}
export function fixtureScambio73(){
 const x=fixtureIntegrata73('fisso'),loc=LOC.map(l=>l.id==='TFG'?{...l,nome:'CONATECO',porto:'NA'}:l),p={MAG:10,CT:40,TFG:0,CLI:20},ids=loc.map(l=>l.id),metri=Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,1000*Math.abs(p[a]-p[b])]))])),tt=Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,Math.abs(p[a]-p[b])]))]));
 const ps=[P(1,'ritiro_pieno_magazzino','14:00',{terminal:'CT'}),P(2,'ritiro_pieno_magazzino','14:00',{terminal:'TFG'})],vs=[V(3,{ora:'08:00',riconsegna:'TFG'}),V(4,{ora:'08:00',riconsegna:'CT'})];
 x.fonte=source(ps,vs,{navettaInclusaFascia:true,env:makeEnv(loc,tt,{dwell:()=>({min:10})}),cfg:{...DEFAULTS,portService:5,navettaValue:0,portHours:{NA:null,SA:null}}});x.fonte.S.drivers=D(2);
 x.calendario.associazioni[1].calendario='conateco';x.input.maxTentativi=1;x.input.capacita73=null;x.input.attese73=null;x.input.posizionamenti73.matriceMetri=metri;
 return x;
}
