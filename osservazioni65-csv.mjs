/** Strict semicolon CSV importer. No evaluation of cells, no date guessing,
 * no unknown headers. Empty cells stay null, zero stays explicit. */
import {CAMPI65} from './qualita65.mjs';
const numberFields=new Set(['minutiVuoto','minutiCarico','minutiAttesa','minutiServizio','compensoCents']);
export function parseOsservazioni65CSV(source){
  if(typeof source!=='string'||source.length>64*1024*1024)throw Error('CSV non valido o troppo grande');
  const text=source.replace(/^\uFEFF/,'');let rows=[],row=[],field='',quoted=false,closed=false;
  const cell=()=>{row.push(field);field='';closed=false;};
  const line=()=>{cell();if(row.some(v=>v!==''))rows.push(row);row=[];if(rows.length>100001)throw Error('Troppe righe CSV');};
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c==='"'&&text[i+1]==='"'){field+='"';i++;}else if(c==='"'){quoted=false;closed=true;}else field+=c;continue;}
    if(closed&&c!==';'&&c!=='\n'&&c!=='\r')throw Error('CSV: caratteri dopo virgolette');
    if(c==='"'){if(field.length||closed)throw Error('CSV: virgolette inattese');quoted=true;}
    else if(c===';')cell();else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;line();}else field+=c;
  }
  if(quoted)throw Error('CSV: virgolette non chiuse');if(field.length||row.length||closed)line();
  const header=rows.shift();
  if(!header||header.length!==CAMPI65.length||new Set(header).size!==header.length||!CAMPI65.every(k=>header.includes(k)))throw Error('CSV: intestazione non riconosciuta');
  return rows.map(a=>{
    if(a.length!==header.length)throw Error('CSV: numero colonne non valido');
    return Object.fromEntries(header.map((k,i)=>{
      const v=a[i].trim();if(v==='')return [k,null];if(numberFields.has(k)&&/^\d+$/.test(v)&&Number.isSafeInteger(Number(v)))return [k,Number(v)];
      if(k==='verificato'&&['true','false'].includes(v.toLowerCase()))return [k,v.toLowerCase()==='true'];
      return [k,v];
    }));
  });
}
