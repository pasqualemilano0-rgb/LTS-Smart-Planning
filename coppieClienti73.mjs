/** Fase 12.1: scheda coppia esplicita, separata dal CSV storico singoli eventi.
 * Offline, nessuna persistenza, nessuna assegnazione o modifica automatica.
 * Una riga = esattamente due eventi dichiarati; niente associazioni per prossimità.
 */
import {configuraProfiloCliente73,misuraCoppiaCliente73} from './profiloCliente73.mjs';
import {alias65, data65, dataIt65, istante65} from './qualita65.mjs';
export const CAMPI_COPPIE73=Object.freeze(['tipoDati','idCoppia','idEventoSgancio','idEventoAggancio','profilo','cliente','sedeProfilo','ambitoCoppia','geometriaCoppia','sedeSgancio','sedeAggancio','data','arrivoSgancio','uscitaSgancio','arrivoAggancio','uscitaAggancio','rilevatoIlSgancio','rilevatoIlAggancio','fonte','riferimento','verificato']);
const MAX=1000;
const alias=x=>typeof x==='string'&&x.length<=120&&x===x.trim()&&/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(x);
const no=motivo=>({stato:'da_verificare',motivo,assegna:false,includeNelPiano:false,compensoCents:null,aggiornaMotore:false});
const ids=['idCoppia','idEventoSgancio','idEventoAggancio'];
const references=['profilo','cliente','sedeProfilo','ambitoCoppia','sedeSgancio','sedeAggancio','riferimento'];
const timeFields=['arrivoSgancio','uscitaSgancio','arrivoAggancio','uscitaAggancio','rilevatoIlSgancio','rilevatoIlAggancio'];
const isRow=r=>r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).length===CAMPI_COPPIE73.length&&CAMPI_COPPIE73.every(k=>Object.hasOwn(r,k));
/** One profile must be selected by exact reference and its identity declared.
 * A CSV cannot implicitly create profiles, even if it supplies plausible IDs. */
export function registraCoppia73(r,profili,{now=Date.now()}={}){
 if(!isRow(r)||!ids.every(k=>alias65(r[k]))||!references.every(k=>alias(r[k]))||r.idEventoSgancio===r.idEventoAggancio||r.idCoppia===r.idEventoSgancio||r.idCoppia===r.idEventoAggancio||!data65(r.data)||!['osservati','sintetici'].includes(r.tipoDati)||r.fonte!==(r.tipoDati==='sintetici'?'fixture sintetica':'operatore')||r.verificato!==true||!['stessa_sede','sedi_distinte'].includes(r.geometriaCoppia))return no('RIGA_COPPIA_DA_VERIFICARE73');
 const options=Array.isArray(profili)?profili.filter(p=>p?.riferimento===r.profilo):[];
 if(options.length!==1)return no('PROFILO_COPPIA_DA_VERIFICARE73');
 const q=configuraProfiloCliente73(options[0]),p=q.profilo;
 if(q.stato!=='profilo_simulato'||p.operazione!=='coppia'||p.cliente!==r.cliente||p.sede!==r.sedeProfilo||p.ambitoCoppia!==r.ambitoCoppia||p.geometriaCoppia!==r.geometriaCoppia||p.sedeSgancio!==r.sedeSgancio||p.sedeAggancio!==r.sedeAggancio)return no('MAPPATURA_COPPIA_DA_VERIFICARE73');
 const stamps=timeFields.map(k=>istante65(r[k]));
 if(!Number.isFinite(now)||stamps.some(t=>t==null||t>now)||stamps.slice(0,4).some(t=>dataIt65(t)!==r.data))return no('DATA_COPPIA_DA_VERIFICARE73');
 const common={cliente:r.cliente,servizio:'sgancio_aggancio',ambitoCoppia:r.ambitoCoppia,geometriaCoppia:r.geometriaCoppia,verificato:true,idCoppia:r.idCoppia,tipoDati:r.tipoDati,fonte:r.fonte,riferimento:r.riferimento};
 const eventi=[{...common,idEvento:r.idEventoSgancio,sede:r.sedeSgancio,operazione:'sgancio',arrivo:r.arrivoSgancio,uscita:r.uscitaSgancio,rilevatoIl:r.rilevatoIlSgancio},{...common,idEvento:r.idEventoAggancio,sede:r.sedeAggancio,operazione:'aggancio',arrivo:r.arrivoAggancio,uscita:r.uscitaAggancio,rilevatoIl:r.rilevatoIlAggancio}];
 const esito=misuraCoppiaCliente73(options[0],eventi,{now});
 return esito.stato==='osservazione_separata'?esito:no(esito.motivo);
}
/** Batch identity uniqueness: even identical repeated rows are quarantined;
 * conflicting pairs cannot consume the same event, even with different profiles.
 * No first-row-wins, fuzzy lookup, or silent deduplication. */
export function auditCoppie73(righe,profili,{now=Date.now()}={}){
 if(!Array.isArray(righe)||righe.length>MAX)throw Error('Lotto coppie non valido o troppo grande');
 const counts=new Map();
 for(const r of righe)for(const k of ids)if(alias65(r?.[k]))counts.set(r[k],(counts.get(r[k])??0)+1);
 const accettate=[],quarantena=[],tipi=new Set(righe.map(r=>r?.tipoDati).filter(x=>['osservati','sintetici'].includes(x)));
 righe.forEach((r,i)=>{
  const collision=ids.some(k=>alias65(r?.[k])&&counts.get(r[k])>1);
  const esito=tipi.size>1?no('TIPI_COPPIA_NON_MESCOLARE73'):collision?no('IDENTITA_COPPIA_DUPLICATA73'):registraCoppia73(r,profili,{now});
  if(esito.stato==='osservazione_separata')accettate.push({indice:i+1,riga:{...r},esito});
  else quarantena.push({indice:i+1,motivo:esito.motivo});
 });
 return {accettate,quarantena,aggiornaMotore:false,assegna:false,includeNelPiano:false,compensoCents:null};
}
/** This schema deliberately accepts only a safe, unquoted, semicolon CSV.
 * Identifiers cannot contain separators, newlines or spreadsheet expressions. */
export function parseCoppie73CSV(s){
 if(typeof s!=='string'||s.length>2*1024*1024)throw Error('CSV coppie non valido o troppo grande');
 const lines=s.replace(/^\uFEFF/,'').split(/\r\n|\n/);if(lines.at(-1)==='')lines.pop();
 if(lines.shift()!==CAMPI_COPPIE73.join(';')||lines.length>MAX)throw Error('Intestazione CSV coppie non riconosciuta');
 return lines.map(line=>{const cells=line.split(';');if(cells.length!==CAMPI_COPPIE73.length||cells.some(v=>!v||/["\r\n\t]/.test(v)||/^[=+@-]/.test(v)))throw Error('Riga CSV coppie non valida');return Object.fromEntries(CAMPI_COPPIE73.map((k,i)=>[k,k==='verificato'?cells[i]==='true':cells[i]]));});
}
export function esportaCoppie73CSV(righe,profili,opts){
 const a=auditCoppie73(righe,profili,opts);if(a.quarantena.length)throw Error('Correggere le coppie in quarantena prima dell’esportazione');
 return '\uFEFF'+CAMPI_COPPIE73.join(';')+'\r\n'+a.accettate.map(({riga})=>CAMPI_COPPIE73.map(k=>String(riga[k])).join(';')).join('\r\n')+(a.accettate.length?'\r\n':'');
}
