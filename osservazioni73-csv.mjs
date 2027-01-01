/** Strict CSV: fixed schema, no guessing, no spreadsheet evaluation.
 * Export only records accepted by audit, with safe aliases/enums/timestamps. */
import {CAMPI73,auditOsservazioni73} from './osservazioni73.mjs';
const numberFields=new Set(['pausaPrimaMin','pausaDopoMin','pausaTransitoMin']);
export function parseOsservazioni73CSV(source){
 if(typeof source!=='string'||source.length>8*1024*1024)throw Error('CSV non valido o troppo grande');
 const s=source.replace(/^\uFEFF/,''),rows=[];let row=[],field='',quoted=false,closed=false;
 const cell=()=>{row.push(field);field='';closed=false;};const line=()=>{cell();if(row.some(v=>v!==''))rows.push(row);row=[];if(rows.length>10001)throw Error('Troppe righe CSV');};
 for(let i=0;i<s.length;i++){const c=s[i];if(quoted){if(c==='"'&&s[i+1]==='"'){field+='"';i++;}else if(c==='"'){quoted=false;closed=true;}else field+=c;continue;}
  if(closed&&![';','\n','\r'].includes(c))throw Error('CSV: caratteri dopo virgolette');
  if(c==='"'){if(field.length||closed)throw Error('CSV: virgolette inattese');quoted=true;}else if(c===';')cell();else if(c==='\n'||c==='\r'){if(c==='\r'&&s[i+1]==='\n')i++;line();}else field+=c;
 }
 if(quoted)throw Error('CSV: virgolette non chiuse');if(field.length||row.length||closed)line();
 const header=rows.shift();if(!header||header.length!==CAMPI73.length||new Set(header).size!==header.length||!CAMPI73.every(k=>header.includes(k)))throw Error('CSV: intestazione non riconosciuta');
 return rows.map(a=>{if(a.length!==header.length)throw Error('CSV: numero colonne non valido');return Object.fromEntries(header.map((k,i)=>{const v=a[i].trim();if(v==='')return[k,null];if(numberFields.has(k)&&/^\d+$/.test(v)&&Number.isSafeInteger(Number(v)))return[k,Number(v)];if(k==='verificato'&&['true','false'].includes(v.toLowerCase()))return[k,v.toLowerCase()==='true'];return[k,v];}));});
}
export function esportaOsservazioni73CSV(dataset){
 const a=auditOsservazioni73(dataset);if(a.report.invalidi)throw Error('Correggere righe in quarantena prima di esportarle');
 const cell=v=>v==null?'':String(v).replace(/"/g,'""'),head=CAMPI73.join(';');
 // Audit accepted records have no free text; defensive reject formula
 // prefixes despite spreadsheet quoting having no security guarantee.
 const safe=v=>{const s=cell(v);if(/^[=+@-]/.test(s))throw Error('Valore CSV non sicuro');return /[;"\r\n]/.test(s)?'"'+s+'"':s;};
 return '\uFEFF'+head+'\r\n'+a.righe.map(r=>CAMPI73.map(k=>safe(r[k])).join(';')).join('\r\n')+'\r\n';
}
