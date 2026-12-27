/** Fase 14: pilot a giorni effettivi. Nessun accesso al Registro, assegnazione
 * o certificazione legale. Confronti appaiati, denominatori espliciti. */
import {alias65,data65,istante65,dataIt65} from './qualita65.mjs';
import {basePortoFasce} from './real.js';
export const GIORNATE_PILOTA73=14;
export const CAMPI_GIORNO73=Object.freeze(['data','autistiAttesi','riferimentoOrganico','richiesteTotali','richiesteAssegnate','riferimentoRichieste']);
export const CAMPI_TURNO73=Object.freeze(['data','autista','disponibilita','riferimento','pianoId','pianoIl','inizioTurno','previsti','completatiPrevisti','aggiuntivi','appuntamentiValutabili','puntuali','kmVuotoPrevisti','kmVuotoEffettivi','compensoPrevistoCents','compensoEffettivoCents','verificaVincoli','portoMattina','portoPomeriggio','portoCents','trasferteCents','extraCents']);
const integer=(x,max=100000)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
const opt=(x,max)=>x===null||integer(x,max);
const keys=(r,fields)=>r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).length===fields.length&&fields.every(k=>Object.hasOwn(r,k));
const has=a=>a!==null&&a!=='';
function validateDay(d,now){
 if(!keys(d,CAMPI_GIORNO73)||!data65(d.data)||d.data>dataIt65(now)||!Array.isArray(d.autistiAttesi)||d.autistiAttesi.length>100||!d.autistiAttesi.length||!d.autistiAttesi.every(alias65)||new Set(d.autistiAttesi).size!==d.autistiAttesi.length||!alias65(d.riferimentoOrganico))return 'GIORNATA_O_ORGANICO_NON_VALIDO';
 if(!opt(d.richiesteTotali,100000)||!opt(d.richiesteAssegnate,100000))return 'RICHIESTE_NON_VALIDE';
 if(d.richiesteTotali===null||d.richiesteAssegnate===null){if(d.richiesteTotali!==null||d.richiesteAssegnate!==null||d.riferimentoRichieste!=='')return 'UNIVERSO_RICHIESTE_INCOMPLETO';}
 else if(d.richiesteAssegnate>d.richiesteTotali||!alias65(d.riferimentoRichieste))return 'UNIVERSO_RICHIESTE_NON_DOCUMENTATO';
 return null;
}
function validateTurn(t,d,now){
 if(!keys(t,CAMPI_TURNO73)||!d||!d.autistiAttesi.includes(t.autista)||!alias65(t.autista)||!alias65(t.riferimento)||!['intera','parziale','assente','ignota'].includes(t.disponibilita)||!['da_verificare','anomalia','controllo_documentato'].includes(t.verificaVincoli))return 'TURNO_O_IDENTITA_NON_VALIDI';
 if(!['si','no','ignota'].includes(t.portoMattina)||!['si','no','ignota'].includes(t.portoPomeriggio)||!['portoCents','trasferteCents','extraCents'].every(k=>opt(t[k],10000000)))return 'DETTAGLIO_COMPENSI_NON_VALIDO';
 const nums=['previsti','completatiPrevisti','aggiuntivi','appuntamentiValutabili','puntuali','kmVuotoPrevisti','kmVuotoEffettivi','compensoPrevistoCents','compensoEffettivoCents'];
 if(nums.some(k=>!opt(t[k],k.includes('compenso')?10000000:100000)))return 'VALORE_NON_VALIDO';
 const p=['previsti','kmVuotoPrevisti','compensoPrevistoCents'].some(k=>t[k]!==null);
 if(p||[t.pianoId,t.pianoIl].some(has)){
  const start=istante65(t.inizioTurno),plan=istante65(t.pianoIl);
  if(!alias65(t.pianoId)||start===null||plan===null||plan>=start||start>now||dataIt65(start)!==t.data)return 'PIANO_NON_CONGELATO_PRIMA_TURNO';
 }else if(t.inizioTurno!==''&&(istante65(t.inizioTurno)===null||istante65(t.inizioTurno)>now||dataIt65(istante65(t.inizioTurno))!==t.data))return 'INIZIO_TURNO_NON_VALIDO';
 if(t.completatiPrevisti!==null&&(t.previsti===null||t.completatiPrevisti>t.previsti))return 'COMPLETATI_NON_RICONCILIATI';
 if((t.puntuali===null)!==(t.appuntamentiValutabili===null)||t.puntuali!==null&&t.puntuali>t.appuntamentiValutabili)return 'PUNTUALITA_NON_RICONCILIATA';
 // Absence excludes all metrics; never count as zero earning or performance.
 if(t.disponibilita==='assente'&&(nums.some(k=>t[k]!==null)||t.inizioTurno!==''||t.pianoId!==''||t.pianoIl!==''||t.verificaVincoli!=='da_verificare'||t.portoMattina!=='ignota'||t.portoPomeriggio!=='ignota'||['portoCents','trasferteCents','extraCents'].some(k=>t[k]!==null)))return 'ASSENZA_CON_ATTIVITA';
 return null;
}
const sum=(a,k)=>a.reduce((s,r)=>s+r[k],0),round=n=>Math.round(n*100)/100;
function paired(rows,a,b){const valid=rows.filter(r=>r[a]!==null&&r[b]!==null);return {n:valid.length,attesi:rows.length,previsto:valid.length?sum(valid,a):null,effettivo:valid.length?sum(valid,b):null,delta:valid.length?sum(valid,b)-sum(valid,a):null};}
function ratio(rows,num,den){const z=rows.filter(r=>r[num]!==null&&r[den]!==null),d=sum(z,den),n=sum(z,num);return {n:z.length,attesi:rows.length,numeratore:z.length?n:null,denominatore:z.length?d:null,percentuale:d?round(n/d*100):null};}
// The tariff refers to bands, not movement count. Saturday extras stay explicit.
function mix(t){
 const atteso=basePortoFasce(t.portoMattina,t.portoPomeriggio);
 const baseConfrontabile=atteso!==null&&t.portoCents!==null;
 const totaleConfrontabile=['portoCents','trasferteCents','extraCents','compensoEffettivoCents'].every(k=>t[k]!==null);
 return {autista:t.autista,data:t.data,portoAttesoCents:atteso,portoRegistratoCents:t.portoCents,trasferteCents:t.trasferteCents,extraCents:t.extraCents,totaleRegistratoCents:t.compensoEffettivoCents,baseConfrontabile,totaleConfrontabile,baseDifforme:baseConfrontabile&&atteso!==t.portoCents,totaleDifforme:totaleConfrontabile&&t.portoCents+t.trasferteCents+t.extraCents!==t.compensoEffettivoCents};
}
export function collaudoCampo73({tipoDati, giornate=[],turni=[],now=Date.now()}){
 if(!['osservati','sintetici'].includes(tipoDati)||!Array.isArray(giornate)||giornate.length>GIORNATE_PILOTA73||!Array.isArray(turni)||turni.length>1400||!Number.isFinite(now))throw Error('Lotto pilota non valido');
 const days=new Map(),warnings=[],dateCounts=new Map(),counts=new Map();
 for(const d of giornate)dateCounts.set(d?.data,(dateCounts.get(d?.data)??0)+1);
 for(const d of giornate){const m=dateCounts.get(d?.data)>1?'GIORNATA_DUPLICATA':validateDay(d,now);if(m)warnings.push({data:d?.data??null,motivo:m});else days.set(d.data,d);}
 const key=t=>JSON.stringify([t?.data,t?.autista]);for(const t of turni)counts.set(key(t),(counts.get(key(t))??0)+1);
 const accepted=[];for(const t of turni){const m=counts.get(key(t))>1?'TURNO_DUPLICATO':validateTurn(t,days.get(t?.data),now);if(m)warnings.push({data:t?.data??null,autista:t?.autista??null,motivo:m});else accepted.push(t);}
 const byDate=[...days.values()].sort((a,b)=>a.data.localeCompare(b.data)).map(d=>{
 const t=accepted.filter(r=>r.data===d.data),known=t.filter(r=>r.disponibilita!=='ignota'),a=known.filter(r=>r.disponibilita!=='assente');
 const mancano=d.autistiAttesi.filter(x=>!known.some(r=>r.autista===x)),completion=ratio(a,'completatiPrevisti','previsti'),punctuality=ratio(a,'puntuali','appuntamentiValutabili'),km=paired(a,'kmVuotoPrevisti','kmVuotoEffettivi'),gain=paired(a,'compensoPrevistoCents','compensoEffettivoCents');
 const vincoli={documentati:a.filter(r=>r.verificaVincoli==='controllo_documentato').length,anomalie:a.filter(r=>r.verificaVincoli==='anomalia').length,daVerificare:a.filter(r=>r.verificaVincoli==='da_verificare').length};
 const dettagli=a.map(mix),mixCompensi={baseVerificabile:dettagli.filter(x=>x.baseConfrontabile).length,totaleVerificabile:dettagli.filter(x=>x.totaleConfrontabile).length,difformi:dettagli.filter(x=>x.baseDifforme||x.totaleDifforme).length};
 const completo=!mancano.length&&a.length>0&&[completion,punctuality,km,gain].every(x=>x.n===a.length)&&a.every(r=>r.aggiuntivi!==null)&&vincoli.daVerificare===0&&d.richiesteTotali!==null&&d.richiesteAssegnate===completion.denominatore;
 // Cross-check assignment manifest only against total planned counts, not substitutions.
 const coverage=completo&&d.richiesteAssegnate!==null&&d.richiesteTotali>0?round(d.richiesteAssegnate/d.richiesteTotali*100):null;
 return {data:d.data,attesi:d.autistiAttesi.length,registrati:t.length,assenze:known.length-a.length,disponibili:a.length,parziali:a.filter(r=>r.disponibilita==='parziale').length,mancano,completion,punctuality,km,gain,vincoli,mixCompensi,coperturaAssegnazioni:coverage,completo:completo&&!warnings.some(w=>w.data===d.data),riferimentoOrganico:d.riferimentoOrganico};
 });
 const available=accepted.filter(t=>['intera','parziale'].includes(t.disponibilita)),gains=available.filter(t=>t.compensoEffettivoCents!==null);
 const autisti=[...new Set(available.map(t=>t.autista))].sort().map(id=>{const a=available.filter(r=>r.autista===id),g=a.filter(r=>r.compensoEffettivoCents!==null);return {autista:id,giorniDisponibili:a.length,giorniConCompenso:g.length,giorniParziali:a.filter(r=>r.disponibilita==='parziale').length,totaleRegistratoCents:g.length?sum(g,'compensoEffettivoCents'):null,mediaCents:g.length?round(sum(g,'compensoEffettivoCents')/g.length):null};});
 return {tipoDati,ambito:'organico_dichiarato_non_certifica_flotta',flottaCompletaVerificata:false,attese:GIORNATE_PILOTA73,giornate:byDate,complete:byDate.filter(d=>d.completo).length,turniAccettati:accepted.length,warnings,autisti,dettagliCompensi:available.map(mix),confronti:{completamento:ratio(available,'completatiPrevisti','previsti'),puntualita:ratio(available,'puntuali','appuntamentiValutabili'),kmVuoto:paired(available,'kmVuotoPrevisti','kmVuotoEffettivi'),compensi:paired(available,'compensoPrevistoCents','compensoEffettivoCents'),compensoRegistratoCents:gains.length?sum(gains,'compensoEffettivoCents'):null},stato:tipoDati==='sintetici'?'SOLO_SIMULAZIONE':byDate.length===14&&byDate.every(d=>d.completo)&&!warnings.length?'PILOTA_DA_REVISIONARE':'RACCOLTA_INCOMPLETA',autorizzaRilascio:false,certificaVincoli:false,aggiornaMotore:false};
}
