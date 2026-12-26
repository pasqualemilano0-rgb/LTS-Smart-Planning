/** V7.3 Fase 12.2 — note retrospettive e quattro istanti, senza promozione al motore. */
import {alias65,data65,dataIt65,istante65} from './qualita65.mjs';
export const CAMPI_PERMANENZE73=Object.freeze(['tipoDati','idEvento','cliente','sede','servizio','operazione','data','tipoFonte','riferimento','nota','categoria','minutiDichiarati','semanticaConfermata','arrivo','inizioScarico','fineScarico','uscita','rilevatoIl']);
const MAX=1000, cats=['ambigua','attesa_prima','servizio','permanenza_totale'];
const alias=s=>typeof s==='string'&&s.length<=120&&s===s.trim()&&/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(s);
// Deliberately no interpretation of the text. CSV is semicolon-delimited and
// quotes every cell; reject spreadsheet formulas and control characters.
const note=s=>typeof s==='string'&&s.length<=500&&s===s.trim()&&!/[\x00-\x1f\x7f]/.test(s)&&!/^\s*[=+@-]/.test(s);
const common={assegna:false,includeNelPiano:false,aggiornaMotore:false,aggiornaProfilo:false,compensoCents:null,robusta:false};
const no=motivo=>({...common,stato:'da_verificare',motivo,misure:null,notaMin:null,stressMin:null,misurato:false});
const fields=['arrivo','inizioScarico','fineScarico','uscita','rilevatoIl'];
const empty=v=>v==='';
/** Category explicitly asserted by operator; historical totals remain reported
 * estimates, not decomposed observations. No duration extracted from text. */
export function valutaPermanenza73(r,{now=Date.now()}={}){
 if(!r||Object.keys(r).length!==CAMPI_PERMANENZE73.length||!CAMPI_PERMANENZE73.every(k=>Object.hasOwn(r,k))||!alias65(r.idEvento)||![r.cliente,r.sede,r.servizio,r.riferimento].every(alias)||r.operazione!=='scarico'||!data65(r.data)||!['sintetici','osservati'].includes(r.tipoDati)||!note(r.nota)||!Number.isFinite(now))return no('IDENTITA_O_FONTE_DA_VERIFICARE73');
 const storico=r.tipoFonte==='nota_storica';
 if(storico){
  if(!r.nota||!cats.includes(r.categoria)||typeof r.semanticaConfermata!=='boolean'||!fields.every(k=>empty(r[k])))return no('NOTA_E_ORARI_NON_MESCOLARE73');
  const min=r.minutiDichiarati===''?null:Number(r.minutiDichiarati);
  if(min!==null&&(!/^[1-9][0-9]{0,3}$/.test(r.minutiDichiarati)||!Number.isSafeInteger(min)||min>1440))return no('DURATA_DA_VERIFICARE73');
  const confermata=r.semanticaConfermata&&r.categoria!=='ambigua';
  return {...common,stato:confermata&&min!==null?'nota_confermata':'nota_riferimento',motivo:confermata&&min!==null?'DURATA_RIFERITA_NON_MISURATA73':'SEMANTICA_O_DURATA_DA_VERIFICARE73',misurato:false,misure:null,notaMin:min,categoria:confermata?r.categoria:'ambigua',stressMin:confermata&&r.categoria==='permanenza_totale'?min:null,attesaPrimaMin:null,servizioMin:null,attesaDopoMin:null,permanenzaMin:null};
 }
 if(r.tipoFonte!=='quattro_istanti'||r.categoria!==''||r.minutiDichiarati!==''||r.semanticaConfermata!==true)return no('FONTE_ISTANTI_DA_VERIFICARE73');
 const s=fields.map(k=>istante65(r[k]));
 if(s.some(t=>t==null||t>now)||s.slice(0,4).some(t=>dataIt65(t)!==r.data)||s[0]>s[1]||s[1]>=s[2]||s[2]>s[3]||s[3]>s[4])return no('ORDINE_O_DATA_ISTANTI_DA_VERIFICARE73');
 const [a,b,c,d]=s,m={attesaPrimaMin:(b-a)/60000,servizioMin:(c-b)/60000,attesaDopoMin:(d-c)/60000,permanenzaMin:(d-a)/60000};
 return {...common,stato:'osservazione_separata',motivo:'QUATTRO_ISTANTI_DISTINTI73',misurato:r.tipoDati==='osservati',misure:m,notaMin:null,stressMin:null};
}
export function auditPermanenze73(righe,opts){
 if(!Array.isArray(righe)||righe.length>MAX)throw Error('Lotto non valido');
 const counts=new Map(),types=new Set(righe.map(r=>r?.tipoDati));for(const r of righe)if(alias65(r?.idEvento))counts.set(r.idEvento,(counts.get(r.idEvento)??0)+1);
 const accettate=[],quarantena=[];righe.forEach((r,i)=>{const z=types.size>1?no('DATI_SINTETICI_E_OSSERVATI_SEPARATI73'):counts.get(r?.idEvento)>1?no('ID_EVENTO_DUPLICATO73'):valutaPermanenza73(r,opts);(z.stato==='da_verificare'?quarantena:accettate).push({indice:i+1,riga:{...r},esito:z});});
 return {...common,accettate,quarantena};
}
/** Compute a descriptive scenario only for one exact confirmed scope, no
 * future appointment, no quantile/calibration, and no added 240 min. */
export function confrontaNote73(righe,ambito,opts){
 const a=auditPermanenze73(righe,opts);if(a.quarantena.length)return {...common,stato:'da_verificare',n:0};
 const v=a.accettate.filter(({riga:r,esito:z})=>z.stato==='nota_confermata'&&z.stressMin!==null&&['cliente','sede','servizio','operazione'].every(k=>ambito?.[k]===r[k])).map(({esito:z})=>z.stressMin).sort((a,b)=>a-b);
 const n=v.length;return {...common,stato:n?'descrittivo_non_calibrato':'da_verificare',n,min:n?v[0]:null,max:n?v[n-1]:null,media:n?v.reduce((s,x)=>s+x,0)/n:null,mediana:n?(v[Math.floor((n-1)/2)]+v[Math.ceil((n-1)/2)])/2:null,aggiuntaMin:0,misurato:false};
}
const quote=s=>'"'+String(s).replaceAll('"','""')+'"';
export function esportaPermanenze73CSV(righe,opts){const a=auditPermanenze73(righe,opts);if(a.quarantena.length)throw Error('Correggere la quarantena');return '\uFEFF'+CAMPI_PERMANENZE73.join(';')+'\r\n'+a.accettate.map(({riga})=>CAMPI_PERMANENZE73.map(k=>quote(riga[k])).join(';')).join('\r\n')+(a.accettate.length?'\r\n':'');}
export function parsePermanenze73CSV(s){
 if(typeof s!=='string'||s.length>2*1024*1024)throw Error('CSV non valido');const lines=s.replace(/^\uFEFF/,'').split(/\r\n|\n/);if(lines.at(-1)==='')lines.pop();if(lines.shift()!==CAMPI_PERMANENZE73.join(';')||lines.length>MAX)throw Error('Intestazione CSV permanenze non riconosciuta');
 return lines.map(line=>{const cells=[];let i=0;while(i<line.length){if(line[i++]!=='"')throw Error('Cella CSV non valida');let cell='',closed=false;while(i<line.length){const c=line[i++];if(c==='"'){if(line[i]==='"'){cell+='"';i++;}else{closed=true;break;}}else cell+=c;}if(!closed||!note(cell))throw Error('Cella CSV non valida');cells.push(cell);if(i===line.length)break;if(line[i++]!==';'||i===line.length)throw Error('Separatore CSV non valido');}if(cells.length!==CAMPI_PERMANENZE73.length||!['true','false'].includes(cells[12]))throw Error('Riga CSV non valida');return Object.fromEntries(CAMPI_PERMANENZE73.map((k,i)=>[k,k==='semanticaConfermata'?cells[i]==='true':cells[i]]));});
}
