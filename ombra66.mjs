/** Fase 6.6 — confronto osservazionale in ombra, non un simulatore causale.
 * Nessuna scrittura, chiamata cloud, apprendimento o modifica ai piani.
 * Due alternative sono confrontabili solo sul medesimo supporto osservato:
 * stesso ID, stesso autista effettivo, stesso appuntamento, previsione
 * precedente al lavoro. Nessun risultato inventato per un altro autista. */
import {alias65,istante65, dataIt65, data65,auditOperativo65} from './qualita65.mjs';
const int=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
const absent=x=>x==null||x==='';
const getDate=x=>absent(x)?null:istante65(x);
function piano66(p,cohorte){
  if(p?.versione!==1||p.cohorte!==cohorte||!alias65(p.idPiano)||!Number.isFinite(istante65(p.generatoIl))||!Array.isArray(p.viaggi)||p.viaggi.length>100000)throw Error('Snapshot piano non valido');
  const map=new Map(),gen=istante65(p.generatoIl);
  for(const raw of p.viaggi){
    if(!raw||!alias65(raw.idViaggio)||map.has(raw.idViaggio)||!data65(raw.data)||!alias65(raw.autista)&&raw.autista!==null)throw Error('ID/assegnazione snapshot non validi');
    const r={idViaggio:raw.idViaggio,autista:raw.autista,data:raw.data,ritiroPrevisto:getDate(raw.ritiroPrevisto),inizioPrevisto:getDate(raw.inizioPrevisto),finePrevista:getDate(raw.finePrevista),minutiVuotoPrevisti:absent(raw.minutiVuotoPrevisti)?null:raw.minutiVuotoPrevisti,compensoPrevistoCents:absent(raw.compensoPrevistoCents)?null:raw.compensoPrevistoCents};
    if(r.ritiroPrevisto==null||dataIt65(r.ritiroPrevisto)!==r.data||['inizioPrevisto','finePrevista'].some(k=>!absent(raw[k])&&r[k]==null)||r.inizioPrevisto!=null&&r.inizioPrevisto<r.ritiroPrevisto||r.finePrevista!=null&&r.inizioPrevisto!=null&&r.finePrevista<r.inizioPrevisto||r.minutiVuotoPrevisti!=null&&!int(r.minutiVuotoPrevisti,10080)||r.compensoPrevistoCents!=null&&!int(r.compensoPrevistoCents,1000000000))throw Error('Previsione non valida');
    if(r.autista===null&&['inizioPrevisto','finePrevista','minutiVuotoPrevisti','compensoPrevistoCents'].some(k=>r[k]!==null))throw Error('Non assegnato con previsione di esecuzione');
    map.set(r.idViaggio,r);
  }
  return {id:p.idPiano,map,gen};
}
const counter=(o,k)=>{o[k]=(o[k]??0)+1;};
const dist=(a,b)=>a-b;
function score(){return {n:0,assolutoA:0,assolutoB:0,biasA:0,biasB:0};}
function add(s,a,b,real,scale=1){if([a,b,real].some(v=>v==null))return;const x=dist(a,real)/scale,y=dist(b,real)/scale;s.n++;s.assolutoA+=Math.abs(x);s.assolutoB+=Math.abs(y);s.biasA+=x;s.biasB+=y;}
function summary(s){const {n,assolutoA,assolutoB,biasA,biasB}=s,round=x=>Math.round(x*100)/100;return {n,maeA:n?round(assolutoA/n):null,maeB:n?round(assolutoB/n):null,biasA:n?round(biasA/n):null,biasB:n?round(biasB/n):null};}
export function confrontoOmbra66({manifest,osservazioni,pianoA,pianoB,tolleranzaMin}){
  if(!int(tolleranzaMin,180))throw Error('Tolleranza non dichiarata o non valida');
  const q=auditOperativo65(manifest,osservazioni),A=piano66(pianoA,q.manifest.cohorte),B=piano66(pianoB,q.manifest.cohorte);
  if(A.id===B.id)throw Error('Piani non distinti');
  const observed=new Set(q.righe.map(r=>r.idViaggio)),keysA=new Set(A.map.keys()),keysB=new Set(B.map.keys());
  const universoIdentico=keysA.size===keysB.size&&[...keysA].every(k=>keysB.has(k));
  const universoCoperto=universoIdentico&&keysA.size===observed.size&&[...keysA].every(k=>observed.has(k));
  const excl={},scores={ritiroMin:score(),fineMin:score(),vuotoMin:score(),compensoCents:score()};
  let eligible=0,pairs=0,completati=0,ritiriNoti=0,ritardiOsservati=0,ritardiPrevistiA=0,ritardiPrevistiB=0,ritardiConPredizioni=0,compensoOsservato=0,compensoPrevistoA=0,compensoPrevistoB=0;
  let assegnazioneA=0,assegnazioneB=0;
  for(const r of q.righe){
    if(r.esito==='annullato'){counter(excl,'ANNULLATO');continue;}
    if(r.esito==='non_assegnato'){counter(excl,'NON_ASSEGNATO_REALE');continue;}
    if(!r.autista){counter(excl,'AUTISTA_IGNOTO');continue;}
    eligible++;
    const a=A.map.get(r.idViaggio),b=B.map.get(r.idViaggio);
    if(!a||!b){counter(excl,'PIANO_MANCANTE');continue;}
    if(a.autista===r.autista)assegnazioneA++;if(b.autista===r.autista)assegnazioneB++;
    if(a.autista!==r.autista||b.autista!==r.autista){counter(excl,'AUTISTA_DIVERSO_NON_CONTROFATTUALE');continue;}
    const appointment=istante65(r.ritiroPrevisto),start=istante65(r.ritiroEffettivo),end=istante65(r.fineEffettiva);
    if(appointment==null||a.ritiroPrevisto!==appointment||b.ritiroPrevisto!==appointment){counter(excl,'APPUNTAMENTO_NON_COMUNE');continue;}
    if(Math.max(A.gen,B.gen)>=appointment||start!=null&&Math.max(A.gen,B.gen)>=start||end!=null&&Math.max(A.gen,B.gen)>=end){counter(excl,'SNAPSHOT_NON_PREVISIONALE');continue;}
    pairs++;if(r.esito==='completato')completati++;
    if(start!=null){ritiriNoti++;if(start>appointment+tolleranzaMin*60000)ritardiOsservati++;}
    if(start!=null&&a.inizioPrevisto!=null&&b.inizioPrevisto!=null){ritardiConPredizioni++;if(a.inizioPrevisto>appointment+tolleranzaMin*60000)ritardiPrevistiA++;if(b.inizioPrevisto>appointment+tolleranzaMin*60000)ritardiPrevistiB++;}
    add(scores.ritiroMin,a.inizioPrevisto,b.inizioPrevisto,start,60000);
    add(scores.fineMin,a.finePrevista,b.finePrevista,end,60000);
    add(scores.vuotoMin,a.minutiVuotoPrevisti,b.minutiVuotoPrevisti,r.minutiVuoto);
    const before=scores.compensoCents.n;
    add(scores.compensoCents,a.compensoPrevistoCents,b.compensoPrevistoCents,r.compensoCents);
    if(scores.compensoCents.n>before){compensoOsservato+=r.compensoCents;compensoPrevistoA+=a.compensoPrevistoCents;compensoPrevistoB+=b.compensoPrevistoCents;}
  }
  const metrics=Object.fromEntries(Object.entries(scores).map(([k,v])=>[k,summary(v)]));
  const full=q.report.stato==='DATI_AMMISSIBILI_DA_COLLAUDARE'&&universoCoperto&&pairs===eligible&&eligible>0&&Object.values(metrics).every(v=>v.n===pairs);
  return {stato:full?'CONFRONTO_OSSERVAZIONALE_COMPLETO_NON_CAUSALE':'COPERTURA_LIMITATA_NON_CAUSALE',tipoDati:q.manifest.tipoDati,qualita:q.report,piani:{a:A.id,b:B.id,universoIdentico,universoCoperto,richiesteA:keysA.size,richiesteB:keysB.size},tolleranzaMin,eligible,assegnazioneA,assegnazioneB,pairs,esclusioni:excl,esitiComuni:{completati,ritiriNoti,ritardiOsservati,ritardiConPredizioni,ritardiPrevistiA,ritardiPrevistiB},metriche:metrics,compensiComuni:scores.compensoCents.n?{n:scores.compensoCents.n,osservato:compensoOsservato,previstoA:compensoPrevistoA,previstoB:compensoPrevistoB}:null,rilascio:'NON_DETERMINABILE_DA_CONFRONTO_OSSERVAZIONALE'};
}
