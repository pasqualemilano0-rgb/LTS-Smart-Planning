/** Fase 8: registrazione esplicita di eventi osservati. Offline, solo dati
 * del chiamante. Nessuna deduzione da timestamp di stato o dal calendario.
 * Nessun salvataggio, nessuna modifica automatica del motore. */
import {alias65,data65,dataIt65,istante65} from './qualita65.mjs';
import {festivi} from './terminals.js';
import {CALENDARIO_TERMINAL73,calendario73,verificaCalendarioTerminal73} from './calendarioTerminal73.mjs';
export const CAMPI73=Object.freeze(['tipoDati','idEvento','idViaggio','autista','data','tipo','sito','operazione','da','a','arrivo','inizioServizio','fineServizio','uscita','partenza','arrivoTransito','statoPause','pausaPrimaMin','pausaDopoMin','pausaTransitoMin','fonte','rilevatoIl','verificato']);
export const FONTI73=Object.freeze(['operatore','documento','telemetria_documentata','fixture']);
export const OP73=Object.freeze(Object.fromEntries(Object.entries({terminal:['ritiro_pieno','ritiro_vuoto','consegna_pieno','consegna_vuoto','scarico_pieno','scarico_vuoto'],cliente:['carico_merce','scarico_merce'],magazzino:['carico_merce','scarico_merce','ritiro_pieno','ritiro_vuoto','consegna_pieno','consegna_vuoto'],transito:['vuoto','carico']}).map(([k,v])=>[k,Object.freeze(v)])));
export const SOGLIE73=Object.freeze({campioneMin:20,dateMin:5,autistiMin:3,viaggiMin:20,medianaMin:5});
const validOrigin=v=>['osservati','sintetici'].includes(v),present=v=>v!=null&&v!=='',stamp=v=>present(v)?istante65(v):null;
const timeFields=['arrivo','inizioServizio','fineServizio','uscita','partenza','arrivoTransito'];
const numFields=['pausaPrimaMin','pausaDopoMin','pausaTransitoMin'],diff=(a,b)=>a==null||b==null?null:(b-a)/60000;
const inc=(o,k)=>{o[k]=(o[k]??0)+1;};
const localParts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const localHM=t=>localParts.format(new Date(t)).slice(-5);
const localPartsSeconds=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const localDateTime=t=>localPartsSeconds.format(new Date(t)).replace(' ','T');
export function stampLocale73(v,offset){
 if(!v)return null;
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(v)||!['+01:00','+02:00'].includes(offset))throw Error('Indicare data, ora e offset Italia esplicito');
 const local=v.length===16?v+':00':v,s=local+offset,t=istante65(s);if(t==null||localDateTime(t)!==local)throw Error('Ora inesistente o offset non coerente con Europe/Rome');
 return s;
}
export function misuraEvento73(raw,{tipoDati,now=Date.now()}={}){
 const errors=[],warnings=[],bad=k=>errors.push(k),r=Object.fromEntries(CAMPI73.map(k=>[k,present(raw?.[k])?raw[k]:null]));
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!CAMPI73.includes(k)))bad('SCHEMA_NON_VALIDO');
 if(!validOrigin(tipoDati)||r.tipoDati!==tipoDati)bad('ORIGINE_INCOERENTE');
 for(const k of ['idEvento','idViaggio','autista'])if(!alias65(r[k]))bad('ALIAS_NON_VALIDO:'+k);
 if(!data65(r.data))bad('DATA_NON_VALIDA');
 if(!Object.hasOwn(OP73,r.tipo)||!OP73[r.tipo]?.includes(r.operazione))bad('OPERAZIONE_NON_VALIDA');
 if(r.tipo==='terminal'&&!calendario73(r.sito)||['cliente','magazzino'].includes(r.tipo)&&!alias65(r.sito))bad('SITO_NON_VALIDO');
 if(r.tipo==='transito'?r.sito!=null||!alias65(r.da)||!alias65(r.a)||r.da===r.a:r.da!=null||r.a!=null)bad('TRATTA_NON_VALIDA');
 if(!FONTI73.includes(r.fonte)||tipoDati==='sintetici'&&r.fonte!=='fixture'||tipoDati==='osservati'&&r.fonte==='fixture'||typeof r.verificato!=='boolean'||stamp(r.rilevatoIl)==null)bad('EVIDENZA_NON_VALIDA');
 const obs=stamp(r.rilevatoIl);if(obs!=null&&(!Number.isFinite(now)||obs>now||data65(r.data)&&r.data>dataIt65(obs)))bad('OSSERVAZIONE_FUTURA');
 const times=Object.fromEntries(timeFields.map(k=>[k,stamp(r[k])]));for(const k of timeFields){if(r[k]!=null&&times[k]==null)bad('ORARIO_NON_VALIDO:'+k);if(times[k]!=null&&obs!=null&&times[k]>obs)bad('EVENTO_DOPO_RILEVAZIONE');}
 const trans=r.tipo==='transito',fields=trans?['partenza','arrivoTransito']:['arrivo','inizioServizio','fineServizio','uscita'];
 if(timeFields.some(k=>!fields.includes(k)&&r[k]!=null))bad('CAMPO_NON_APPLICABILE');
 const sequence=fields.map(k=>times[k]).filter(t=>t!=null),start=times[fields[0]],end=times[fields.at(-1)];
 if(sequence.some((t,i)=>i>0&&t<sequence[i-1]))bad('CRONOLOGIA_INVERTITA');
 if(start!=null&&dataIt65(start)!==r.data)bad('DATA_INIZIO_INCOERENTE');
 if(start!=null&&end!=null&&(end<=start||end-start>48*3600000))bad('INTERVALLO_NON_VALIDO');
 const complete=fields.every(k=>times[k]!=null),stato=r.statoPause;
 if(!['ignote','nessuna','registrate'].includes(stato))bad('STATO_PAUSE_NON_VALIDO');
 const applies=trans?['pausaTransitoMin']:['pausaPrimaMin','pausaDopoMin'];
 for(const k of numFields){
  const n=r[k];if(n!=null&&(!Number.isSafeInteger(n)||n<0||n>2880))bad('PAUSA_NON_VALIDA:'+k);
  if(!applies.includes(k)&&n!=null||stato!=='registrate'&&n!=null)bad('PAUSA_NON_APPLICABILE:'+k);
 }
 const lordo=diff(start,end),prima=diff(times.arrivo,times.inizioServizio),servizio=diff(times.inizioServizio,times.fineServizio),dopo=diff(times.fineServizio,times.uscita);
 const limiti={pausaPrimaMin:prima,pausaDopoMin:dopo,pausaTransitoMin:lordo};
 if(stato==='registrate')for(const k of applies){if(complete&&r[k]==null)bad('PAUSA_MANCANTE:'+k);if(r[k]!=null&&limiti[k]!=null&&r[k]>limiti[k])bad('PAUSA_OLTRE_INTERVALLO:'+k);}
 const p=k=>stato==='nessuna'?0:stato==='registrate'?r[k]:null,pa=p('pausaPrimaMin'),pd=p('pausaDopoMin'),pt=p('pausaTransitoMin');
 const misure=trans?{transitoLordoMin:lordo,transitoEsclusaPausaMin:lordo==null||pt==null?null:lordo-pt,pausaDichiarataMin:pt}:{attesaPrimaLordaMin:prima,servizioMin:servizio,attesaDopoLordaMin:dopo,attesaLordaMin:prima==null||dopo==null?null:prima+dopo,attesaNettaMin:prima==null||dopo==null||pa==null||pd==null?null:prima+dopo-pa-pd,permanenzaMin:lordo,pausaDichiarataMin:pa==null||pd==null?null:pa+pd};
 if(stato==='ignote')warnings.push('PAUSE_DA_VERIFICARE');
 if(r.tipo==='terminal'&&start!=null&&end!=null){
  if(dataIt65(start)!==dataIt65(end))warnings.push('CALENDARIO_INTERVALLO_MULTIGIORNO_DA_VERIFICARE');
  else {const cat=calendario73(r.sito),op=r.operazione==='consegna_pieno'&&cat?.operazioni.includes('scarico_pieno')?'scarico_pieno':r.operazione==='consegna_vuoto'&&cat?.operazioni.includes('scarico_vuoto')?'scarico_vuoto':r.operazione;
   const check=verificaCalendarioTerminal73({id:r.sito,operazione:op,data:r.data,ingresso:localHM(start),uscita:localHM(end)});
   if(check.stato!=='compatibile_orario_ordinario')warnings.push('CALENDARIO_'+check.motivo);
  }
 }
 if(!complete)warnings.push('EVENTO_INCOMPLETO');if(r.verificato!==true)warnings.push('NON_VERIFICATO');
 return {r,errors:[...new Set(errors)],warnings,complete,utilizzabile:errors.length===0&&complete&&r.verificato===true,start,end,misure};
}
const rank=(a,p)=>a[Math.max(0,Math.ceil(a.length*p)-1)];
const median=a=>a.length%2?a[(a.length-1)/2]:(a[a.length/2-1]+a[a.length/2])/2;
const groupKey=v=>{const {r,start}=v,d=new Date(r.data+'T00:00:00Z').getUTCDay();return [r.tipo,r.tipo==='transito'?r.da:r.sito,r.tipo==='transito'?r.a:null,r.operazione,festivi(Number(r.data.slice(0,4)))[r.data]?'festivo':d===6?'sabato':d===0?'domenica':'feriale',Number(localHM(start).slice(0,2))<12?'prima_12':'dopo_12',v.warnings.some(w=>w.startsWith('CALENDARIO_'))?'calendario_da_verificare':'ordinario_o_non_terminal'];};
const stat=xs=>{
 const a=xs.map(x=>x.valore).sort((a,b)=>a-b),giorni=new Set(xs.map(x=>x.r.data)).size,autisti=new Set(xs.map(x=>x.r.autista)).size,viaggi=new Set(xs.map(x=>x.r.idViaggio)).size;
 const ammissibile=a.length>=SOGLIE73.campioneMin&&giorni>=SOGLIE73.dateMin&&autisti>=SOGLIE73.autistiMin&&viaggi>=SOGLIE73.viaggiMin;
 const dates=xs.map(x=>x.r.data).sort();
 return {n:a.length,giorni,autisti,viaggi,dal:dates[0]??null,al:dates.at(-1)??null,p50Min:a.length>=SOGLIE73.medianaMin?median(a):null,p90Min:a.length>=SOGLIE73.campioneMin?rank(a,.9):null,stato:ammissibile?'CAMPIONE_DA_VALUTARE':'CAMPIONE_LIMITATO'};
};
/** Contradictory duplicate IDs and overlapping intervals of the same
 * pseudonymous driver are quarantined. No pooling directions/sites/day types. */
export function auditOsservazioni73({tipoDati,righe,now=Date.now()}){
 if(!validOrigin(tipoDati)||!Array.isArray(righe)||righe.length>10000||!Number.isFinite(now))throw Error('Dataset non valido o troppo grande');
 const byId=new Map(),errori={},quarantena=[],validi=[];let duplicati=0,invalidi=0;
 const quarantine=(v,reasons)=>{invalidi++;for(const k of reasons)inc(errori,k);quarantena.push({idEvento:alias65(v.r.idEvento)?v.r.idEvento:null,motivi:reasons});};
 for(const raw of righe){const v=misuraEvento73(raw,{tipoDati,now});if(!alias65(v.r.idEvento)){quarantine(v,v.errors);continue;}const a=byId.get(v.r.idEvento)??[];a.push(v);byId.set(v.r.idEvento,a);}
 for(const rows of byId.values()){
  if(new Set(rows.map(v=>JSON.stringify(v.r))).size!==1||rows.length>1&&rows.some(v=>v.errors.length)){for(const v of rows)quarantine(v,['ID_CONFLITTUALE',...v.errors]);continue;}
  const v=rows[0];duplicati+=rows.length-1;if(v.errors.length){quarantine(v,v.errors);continue;}validi.push(v);
 }
 const gs=new Map(),conflicts=new Set();for(const v of validi)if(v.start!=null&&v.end!=null){const a=gs.get(v.r.autista)??[];a.push(v);gs.set(v.r.autista,a);}
 for(const a of gs.values()){a.sort((x,y)=>x.start-y.start||x.end-y.end);let max=null;for(const v of a){if(max&&v.start<max.end){conflicts.add(max.r.idEvento);conflicts.add(v.r.idEvento);}if(!max||v.end>max.end)max=v;}}
 const kept=validi.filter(v=>{if(!conflicts.has(v.r.idEvento))return true;quarantine(v,['EVENTI_AUTISTA_SOVRAPPOSTI']);return false;});
 const groups=new Map(),warnings={};let completi=0,utilizzabili=0;
 for(const v of kept){for(const x of v.warnings)inc(warnings,x);if(v.complete)completi++;if(!v.utilizzabile)continue;utilizzabili++;
  const key=groupKey(v),k=JSON.stringify(key),g=groups.get(k)??{key,metriche:new Map()};for(const [nome,valore] of Object.entries(v.misure)){const a=g.metriche.get(nome)??[];if(valore!=null)a.push({r:v.r,valore});g.metriche.set(nome,a);}groups.set(k,g);
 }
 const report=[...groups.values()].map(g=>({tipo:g.key[0],sitoODa:g.key[1],a:g.key[2],operazione:g.key[3],giorno:g.key[4],fascia:g.key[5],contesto:g.key[6],metriche:Object.fromEntries([...g.metriche].map(([k,a])=>[k,stat(a)]))})).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 const candidati=tipoDati==='osservati'&&invalidi===0?report.filter(g=>g.contesto!=='calendario_da_verificare').flatMap(g=>Object.entries(g.metriche).filter(([k,s])=>s.stato==='CAMPIONE_DA_VALUTARE'&&['attesaNettaMin','servizioMin','transitoLordoMin'].includes(k)).map(([metrica,s])=>({tipo:g.tipo,sitoODa:g.sitoODa,a:g.a,operazione:g.operazione,giorno:g.giorno,fascia:g.fascia,contesto:g.contesto,metrica,...s,soloRevisione:true}))):[];
 return {tipoDati,righe:kept.map(v=>v.r),report:{input:righe.length,validi:kept.length,invalidi,duplicati,completi,utilizzabili,quarantena,errori,warnings,gruppi:report,candidati,stato:candidati.length?'CAMPIONI_DA_REVISIONARE':'DATI_INSUFFICIENTI_O_SINTETICI',aggiornaMotore:false}};
}
export {CALENDARIO_TERMINAL73};
