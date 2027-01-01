/** Fase 6.5 — qualità delle osservazioni. Puro, offline, zero persistenza.
 * Alias espliciti in una coorte; mai inferire orari operativi da createdAt,
 * updatedAt, tsIn/tsFine (transizioni di stato) o da date contabili. */
const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const STAMP=/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;
const present=v=>v!==null&&v!==undefined&&v!=='';
export const data65=s=>typeof s==='string'&&DAY.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(Date.parse(s+'T00:00:00Z')).toISOString().slice(0,10)===s;
export function istante65(s){
  const m=typeof s==='string'?STAMP.exec(s):null;
  if(!m||!data65(m[1])||+m[2]>23||+m[3]>59||+m[4]>59)return null;
  if(m[6]!=='Z'){const h=+m[6].slice(1,3),n=+m[6].slice(4,6);if(h>14||n>59||h===14&&n!==0||m[6]==='-00:00')return null;}
  const t=Date.parse(s);return Number.isFinite(t)?t:null;
}
const itDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'});
export const dataIt65=t=>Number.isFinite(t)?itDay.format(new Date(t)):null;
export const alias65=x=>typeof x==='string'&&ID.test(x);
const safeInt=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=100;
export const CAMPI65=Object.freeze(['idViaggio','autista','data','esito','ritiroPrevisto','ritiroEffettivo','fineEffettiva','minutiVuoto','minutiCarico','minutiAttesa','minutiServizio','compensoCents','fonte','rilevatoIl','verificato']);
const times=['ritiroPrevisto','ritiroEffettivo','fineEffettiva'];
const mins=['minutiVuoto','minutiCarico','minutiAttesa','minutiServizio'];
const esiti=new Set(['completato','non_completato','annullato','non_assegnato']);
const origine=new Set(['osservati','sintetici']);
const count=(o,k)=>{o[k]=(o[k]??0)+1;};
const ordered=o=>Object.fromEntries(CAMPI65.map(k=>[k,o[k]??null]));
export function validaManifest65(m){
  if(m?.versione!==1||!origine.has(m.tipoDati)||!alias65(m.cohorte)||!data65(m.dal)||!data65(m.al)||m.al<m.dal||!text(m.fonte)||istante65(m.estrattoIl)==null||!(m.universoRichiesteCompleto===true||m.universoRichiesteCompleto===false)||!(m.autistiAttesi===null||safeInt(m.autistiAttesi,1000)&&m.autistiAttesi>0))throw Error('Manifest operativo non valido');
  if(m.universoRichiesteCompleto&&(!text(m.evidenzaUniverso)||!safeInt(m.richiesteAttese,100000)||m.al>dataIt65(istante65(m.estrattoIl))))throw Error('Universo completo senza evidenza o conteggio');
  return {versione:1,tipoDati:m.tipoDati,cohorte:m.cohorte,dal:m.dal,al:m.al,fonte:m.fonte,estrattoIl:m.estrattoIl,universoRichiesteCompleto:m.universoRichiesteCompleto,autistiAttesi:m.autistiAttesi,richiesteAttese:m.universoRichiesteCompleto?m.richiesteAttese:null};
}
/** Valid rows may contain missing fields, but a missing field is never 0.
 * A contradictory duplicate quarantines that ID completely. */
export function auditOperativo65(manifest,righe){
  const m=validaManifest65(manifest);
  if(!Array.isArray(righe)||righe.length>100000)throw Error('Righe non valide o troppo numerose');
  const errori={},groups=new Map(),normal=[],campi=Object.fromEntries(CAMPI65.map(k=>[k,{noti:0,mancanti:0}]));let invalidi=0,duplicati=0,conflitti=0;
  for(const raw of righe){
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||!alias65(raw.idViaggio)){invalidi++;count(errori,'ID_NON_VALIDO');continue;}
    const r=ordered(raw);for(const q of CAMPI65)if(r[q]==='')r[q]=null;const k=r.idViaggio,a=groups.get(k)??[];
    const err=[];
    if(present(raw.tipoDati)&&raw.tipoDati!==m.tipoDati||m.tipoDati==='osservati'&&['sintetico','sintetici','stima','stimato'].includes(raw.origine))err.push('ORIGINE_INCOERENTE');
    if(!data65(r.data)||r.data<m.dal||r.data>m.al)err.push('DATA_FUORI_PERIODO');
    if(!esiti.has(r.esito))err.push('ESITO_NON_VALIDO');
    if(r.verificato!==true||!text(r.fonte)||istante65(r.rilevatoIl)==null)err.push('EVIDENZA_NON_VERIFICATA');
    if(!alias65(r.autista)&&!(r.autista===null&&['non_assegnato','annullato'].includes(r.esito)))err.push('AUTISTA_NON_VALIDO');
    if(r.esito==='non_assegnato'&&(r.autista!==null||present(r.ritiroEffettivo)||present(r.fineEffettiva)||mins.some(q=>present(r[q]))||present(r.compensoCents)))err.push('NON_ASSEGNATO_CON_ESECUZIONE');
    for(const q of times)if(present(r[q])&&istante65(r[q])==null)err.push('ORARIO_NON_VALIDO:'+q);
    for(const q of mins)if(present(r[q])&&!safeInt(r[q],10080))err.push('DURATA_NON_VALIDA:'+q);
    if(present(r.compensoCents)&&!safeInt(r.compensoCents,1000000000))err.push('COMPENSO_NON_VALIDO');
    const start=istante65(r.ritiroEffettivo),end=istante65(r.fineEffettiva),observed=istante65(r.rilevatoIl);
    if(start!=null&&end!=null&&end<start)err.push('CRONOLOGIA_INVERTITA');
    if(start!=null&&end!=null&&end>=start&&['minutiCarico','minutiAttesa','minutiServizio'].filter(q=>safeInt(r[q],10080)).reduce((n,q)=>n+r[q],0)>(end-start)/60000+3)err.push('DURATE_OLTRE_INTERVALLO');
    if(observed!=null&&observed>istante65(m.estrattoIl))err.push('OSSERVAZIONE_DOPO_ESTRAZIONE');
    if(observed!=null&&[start,end].some(x=>x!=null&&x>observed))err.push('OSSERVAZIONE_ANTECEDENTE_EVENTO');
    // planned timestamp is an explicit appointment and must use the declared service date.
    if(istante65(r.ritiroPrevisto)!=null&&dataIt65(istante65(r.ritiroPrevisto))!==r.data)err.push('DATA_APPUNTAMENTO_INCOERENTE');
    // null vs 0 is intentionally preserved; empty strings are normalized only as missing.
    const record={r,err};a.push(record);groups.set(k,a);
  }
  for(const a of groups.values()){
    const distinct=new Set(a.map(x=>JSON.stringify(x.r)));
    if(distinct.size>1||a.some(x=>x.err.length)&&a.length>1){
      conflitti++;invalidi+=a.length;count(errori,'ID_CONFLITTUALE');for(const x of a)for(const e of x.err)count(errori,e);continue;
    }
    const {r,err}=a[0];duplicati+=a.length-1;
    if(err.length){invalidi++;for(const e of err)count(errori,e);continue;}
    normal.push(Object.freeze(r));for(const q of CAMPI65)campi[q][present(r[q])?'noti':'mancanti']++;
  }
  normal.sort((a,b)=>a.idViaggio.localeCompare(b.idViaggio,'en'));
  const autisti=new Set(normal.map(r=>r.autista).filter(alias65)).size;
  const esitiR={};for(const r of normal)count(esitiR,r.esito);
  const assegnati=normal.filter(r=>r.autista!=null&&['completato','non_completato'].includes(r.esito));
  const completi=assegnati.filter(r=>times.every(q=>present(r[q]))&&mins.every(q=>present(r[q]))&&present(r.compensoCents));
  const coperturaUniverso=m.universoRichiesteCompleto&&invalidi===0&&normal.length===m.richiesteAttese;
  const coperturaFlotta=m.autistiAttesi!=null&&autisti===m.autistiAttesi;
  const pronto=m.tipoDati==='osservati'&&coperturaUniverso&&coperturaFlotta&&assegnati.length>0&&completi.length===assegnati.length;
  return {manifest:m,righe:normal,report:{tipoDati:m.tipoDati,righeInput:righe.length,righeUtilizzabili:normal.length,invalidi,duplicati,conflitti,autisti,autistiAttesi:m.autistiAttesi,esiti:esitiR,campi,errori,assegnati:assegnati.length,operativamenteCompleti:completi.length,coperturaUniverso,coperturaFlotta,stato:pronto?'DATI_AMMISSIBILI_DA_COLLAUDARE':'DATI_INSUFFICIENTI_O_SINTETICI'}};
}
/** Summaries of local source shapes only: no IDs, notes, or raw observations.
 * State-button timestamps deliberately do not qualify as actual pickup. */
export function inventarioSorgenti65({registro=[],planning=[],memoria=[]}={}){
  if(![registro,planning,memoria].every(Array.isArray))throw Error('Fonti non valide');
  const valid=(r,k)=>present(r?.[k]);
  return {registro:{righe:registro.length,date:registro.filter(r=>data65(r?.date)).length,tariffe:registro.filter(r=>safeInt(r?.fareCents,1000000000)).length,timestampRegistrazione:registro.filter(r=>valid(r,'createdAt')||valid(r,'updatedAt')).length,orariOperativiDedotti:0},planning:{righe:planning.length,transizioniStato:planning.filter(r=>finiteState(r?.tsIn)&&finiteState(r?.tsFine)&&r.tsFine>=r.tsIn).length,orariOperativiDedotti:0},memoria:{righe:memoria.length,percorrenzeDichiarate:memoria.filter(r=>r?.tipo==='percorrenza'&&r.origine==='reale'&&Number.isFinite(r.effettivi)&&r.effettivi>0&&!r.annullata).length,verificaEsplicita:memoria.filter(r=>r?.tipo==='percorrenza'&&r.origine==='reale'&&Number.isFinite(r.effettivi)&&r.effettivi>0&&r.verificato===true&&text(r.fonte)&&istante65(r.rilevatoIl)!=null&&!r.annullata).length}};
}
const finiteState=x=>Number.isSafeInteger(x)&&x>0;
