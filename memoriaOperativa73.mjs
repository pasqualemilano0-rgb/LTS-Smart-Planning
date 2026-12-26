/** F13.5 — lettura locale, nessuna scrittura o modifica al planner.
 * F8 eventi, F12.2 note e identificazione esplicita, senza deduzioni. */
import {alias65,istante65,data65,dataIt65} from './qualita65.mjs';
import {auditOsservazioni73,misuraEvento73,SOGLIE73} from './osservazioni73.mjs';
import {auditPermanenze73} from './permanenzeCliente73.mjs';
import {festivi} from './terminals.js';
export const CAMPI_CONTESTO73=Object.freeze(['tipoDati','idEvento','idViaggio','autista','data','tipo','sito','operazione','da','a','cliente','servizio','riferimento','pianoId','pianoRegistratoIl','previstoMin']);
const bounds={aggiornaMotore:false,aggiornaProfilo:false,assegna:false,modificaCompensi:false};
const str=(v)=>v==null?'':v;
const idFields=['idEvento','idViaggio','autista','tipo','sito','operazione','da','a','data','tipoDati'];
const timeFmt=new Intl.DateTimeFormat('it-IT',{timeZone:'Europe/Rome',hour:'2-digit',hourCycle:'h23'});
const groupDay=d=>festivi(+d.slice(0,4))[d]?'festivo':new Date(d+'T00:00:00Z').getUTCDay()===6?'sabato':new Date(d+'T00:00:00Z').getUTCDay()===0?'domenica':'feriale';
const round=n=>Math.round(n*100)/100;
function stats(values){
 const a=values.slice().sort((x,y)=>x-y),n=a.length;
 return {n,media:n?round(a.reduce((s,x)=>s+x,0)/n):null,mediana:n>=SOGLIE73.medianaMin?round((a[Math.floor((n-1)/2)]+a[Math.ceil((n-1)/2)])/2):null,p90:n>=SOGLIE73.campioneMin?round(a[Math.ceil(n*.9)-1]):null};
}
export function parseContesti73CSV(csv){
 if(typeof csv!=='string'||csv.length>4*1024*1024)throw Error('CSV contesti troppo grande');
 const lines=csv.replace(/^\uFEFF/,'').split(/\r?\n/);if(lines.at(-1)==='')lines.pop();
 if(lines.shift()!==CAMPI_CONTESTO73.join(';')||lines.length>10000)throw Error('Intestazione contesti non riconosciuta');
 return lines.map(line=>{const cells=line.split(';');if(cells.length!==CAMPI_CONTESTO73.length||cells.some(c=>/[\x00-\x1f\x7f"]/u.test(c)||/^[=+@-]/.test(c)))throw Error('Riga contesto non valida (solo alias e valori espliciti)');
 return Object.fromEntries(CAMPI_CONTESTO73.map((k,i)=>[k,k==='previstoMin'&&/^\d+$/.test(cells[i])?Number(cells[i]):cells[i]]));});
}
export function templateContesti73(){return '\uFEFF'+CAMPI_CONTESTO73.join(';')+'\r\n';}
function contestoValido(c,r,v){
 if(!c||Object.keys(c).length!==CAMPI_CONTESTO73.length||!CAMPI_CONTESTO73.every(k=>Object.hasOwn(c,k)))return 'CONTESTO_ASSENTE_O_SCHEMA';
 if(!idFields.every(k=>str(r[k])===str(c[k]))||![c.cliente,c.servizio,c.riferimento].every(alias65))return 'CONTESTO_NON_COINCIDENTE';
 const hasPlan=[c.pianoId,c.pianoRegistratoIl,c.previstoMin].some(x=>x!==''&&x!=null);
 if(hasPlan&&(!alias65(c.pianoId)||istante65(c.pianoRegistratoIl)==null||istante65(c.pianoRegistratoIl)>=v.start||!Number.isSafeInteger(c.previstoMin)||c.previstoMin<=0||c.previstoMin>2880))return 'PIANO_NON_DOCUMENTATO_PRIMA_EVENTO';
 return null;
}
export function memoriaOperativa73({tipoDati,righe=[],note=[],contesti=[],now=Date.now()}){
 if(!['osservati','sintetici'].includes(tipoDati)||!Array.isArray(contesti)||contesti.length>10000||!Array.isArray(note)||note.length>1000||!Number.isFinite(now))throw Error('Lotto non valido');
 if(note.some(r=>r?.tipoDati!==tipoDati)||contesti.some(r=>r?.tipoDati!==tipoDati)||righe.some(r=>r?.tipoDati!==tipoDati))throw Error('Origine mista: separare dati osservati e sintetici');
 const a=auditOsservazioni73({tipoDati,righe,now}),na=auditPermanenze73(note,{now});
 const cs=new Map(),warnings=[],groups=new Map(),events=[],historical=[];
 for(const c of contesti){const rows=cs.get(c.idEvento)??[];rows.push(c);cs.set(c.idEvento,rows);}
 const idsF8=new Set(righe.map(r=>r.idEvento)),idsNote=new Set(note.map(r=>r.idEvento));
 for(const {riga:r,esito:z} of na.accettate){
  if(idsF8.has(r.idEvento)){warnings.push({idEvento:r.idEvento,motivo:'DOPPIO_CANALE_STESSO_EVENTO'});continue;}
  if(data65(r.data)&&r.data>dataIt65(now)){warnings.push({idEvento:r.idEvento,motivo:'NOTA_FUTURA'});continue;}
  // Notes only: F12 four instants must be captured in F8 with trip/driver context.
  if(r.tipoFonte!=='nota_storica'){warnings.push({idEvento:r.idEvento,motivo:'QUATTRO_ISTANTI_USARE_F8_CON_CONTESTO'});continue;}
  historical.push({idEvento:r.idEvento,cliente:r.cliente,sede:r.sede,servizio:r.servizio,operazione:r.operazione,data:r.data,categoria:z.categoria,riferimento:r.riferimento,minutiRiferiti:z.notaMin,totaleConfermatoMin:z.stressMin,misurato:false});
 }
 for(const r of a.righe){
  const v=misuraEvento73(r,{tipoDati,now}),c=cs.get(r.idEvento);
  let motivo=idsNote.has(r.idEvento)?'DOPPIO_CANALE_STESSO_EVENTO':!v.utilizzabile?'EVENTO_NON_COMPLETO_O_NON_CONFERMATO':c?.length!==1?'CONTESTO_ASSENTE_O_DUPLICATO':contestoValido(c[0],r,v);
  // A complete measured service must have positive duration.
  if(!motivo&&r.tipo!=='transito'&&v.misure.servizioMin<=0)motivo='SERVIZIO_NON_POSITIVO';
  if(motivo){warnings.push({idEvento:r.idEvento,motivo});continue;}
  const ctx=c[0],anomaly=v.warnings.some(w=>w.startsWith('CALENDARIO_'))?'calendario_da_verificare':'ordinario_o_non_terminal';
  const scope={tipo:r.tipo,cliente:ctx.cliente,sede:r.sito??null,servizio:ctx.servizio,operazione:r.operazione,da:r.da??null,a:r.a??null,giorno:groupDay(r.data),fascia:Number(timeFmt.format(v.start))<12?'prima_12':'dopo_12',fonte:r.fonte,contesto:anomaly};
  const tempo=r.tipo==='transito'?v.misure.transitoLordoMin:v.misure.permanenzaMin;
  const e={idEvento:r.idEvento,idViaggio:r.idViaggio,autista:r.autista,data:r.data,scope,misure:v.misure,riferimento:ctx.riferimento,pianoId:ctx.pianoId||null,previstoMin:ctx.previstoMin||null,effettivoMin:tempo,scostamentoMin:ctx.previstoMin?round(tempo-ctx.previstoMin):null};
  events.push(e);const key=JSON.stringify(scope),g=groups.get(key)??{scope,events:[]};g.events.push(e);groups.set(key,g);
 }
 for(const [id] of cs)if(!idsF8.has(id))warnings.push({idEvento:id,motivo:'CONTESTO_SENZA_EVENTO'});
 const profili=[...groups.values()].map(({scope,events:e})=>{
 const giorni=new Set(e.map(x=>x.data)).size,autisti=new Set(e.map(x=>x.autista)).size,viaggi=new Set(e.map(x=>x.idViaggio)).size;
 const metriche=Object.fromEntries([...new Set(e.flatMap(x=>Object.keys(x.misure)))].map(k=>[k,stats(e.map(x=>x.misure[k]).filter(Number.isFinite))]));
 const suff=e.length>=SOGLIE73.campioneMin&&giorni>=SOGLIE73.dateMin&&autisti>=SOGLIE73.autistiMin&&viaggi>=SOGLIE73.viaggiMin;
 return {scope,n:e.length,giorni,autisti,viaggi,dal:e.map(x=>x.data).sort()[0],al:e.map(x=>x.data).sort().at(-1),metriche,scostamenti:stats(e.map(x=>x.scostamentoMin).filter(Number.isFinite)),stato:tipoDati==='sintetici'?'SOLO_SIMULAZIONE':suff&&scope.contesto!=='calendario_da_verificare'&&!a.report.invalidi&&!na.quarantena.length&&!warnings.length?'CAMPIONE_DA_REVISIONARE':'CAMPIONE_LIMITATO_O_DA_VERIFICARE'};
 });
 return {...bounds,tipoDati,righeF8:righe.length,righeNote:note.length,invalidiF8:a.report.invalidi,invalidiNote:na.quarantena.length,duplicatiF8:a.report.duplicati,warnings,events,noteStoriche:historical,profili,confronti:events.filter(x=>x.scostamentoMin!==null).length,verificaFonteIndipendente:false};
}
