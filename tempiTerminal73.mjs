/** Fase 10. Medie dichiarate dall'operatore (non campioni misurati).
 * La permanenza comprende già l'attesa; non è una durata garantita,
 * né una pausa legale né una misura di servizio puro. */
import {verificaCalendarioTerminal73} from './calendarioTerminal73.mjs';
import {dayIndex,dayToDate,parseTime} from './engine.js';
import {roles} from './flow.js';
export const TEMPI_DICHIARATI73=Object.freeze({
 fonte:'dichiarazione operatore',data:'2026-12-25',misura:'permanenza_attesa_compresa',
 conateco:Object.freeze({consegna_pieno:30,ritiro_pieno:60}),
 tfg:Object.freeze({consegna_pieno:30}),
 'conateco-dryport':Object.freeze({scarico_pieno:30}),
 'tfg-dryport':Object.freeze({consegna_pieno:30,ritiro_vuoto:60}),
 depositi_vuoti:Object.freeze({terminali:Object.freeze(['intercarrier','miele','trasco','nct']),min:15,max:20,nominale:20}),
 sct:Object.freeze({consegna_e_ritiro_stessa_visita:180,consegna_sola:null,ritiro_solo:null}),
 osservazioniMisurate:0
});
const giorno=dayIndex(TEMPI_DICHIARATI73.data);
const valido=data=>dayIndex(data)!=null&&dayToDate(dayIndex(data))===data&&dayIndex(data)>=giorno;
export function stimaPermanenza73({terminal,operazione,data,profilo='esteso',scenarioDepositi='prudenziale'}={}){
 if(!valido(data))return {minuti:null,stato:'data_non_calibrabile'};
 if(!['esteso','fase10'].includes(profilo)||!['prudenziale','favorevole'].includes(scenarioDepositi))throw Error('Profilo tempi non valido');
 const deposito=profilo==='esteso'&&TEMPI_DICHIARATI73.depositi_vuoti.terminali.includes(terminal)&&['ritiro_vuoto','riconsegna_vuoto','scarico_vuoto'].includes(operazione);
 const op=terminal==='conateco-dryport'&&operazione==='consegna_pieno'?'scarico_pieno':operazione;
 let m=null;
 if(terminal==='conateco')m=TEMPI_DICHIARATI73.conateco[op];
 else if(terminal==='sct'&&op==='consegna_e_ritiro_stessa_visita')m=180;
 else if(profilo==='esteso'&&['tfg','conateco-dryport','tfg-dryport'].includes(terminal))m=TEMPI_DICHIARATI73[terminal][op];
 else if(deposito)m=scenarioDepositi==='favorevole'?15:20;
 return Number.isSafeInteger(m)?{minuti:m,stato:deposito?'intervallo_dichiarato':'media_dichiarata',attesaInclusa:true,fonte:TEMPI_DICHIARATI73.fonte,dal:TEMPI_DICHIARATI73.data,...(deposito?{intervalloMin:Object.freeze([15,20]),scenario:scenarioDepositi,direzioneConfermata:true,autorizzazioneSingoloMovimentoDaVerificare:true}:{})}:{minuti:null,stato:'da_verificare'};
}
/** Apply only to exact local IDs already validated by calendar binding.
 * SCT single operations deliberately remain uncalibrated; no inferred split.
 * No global change to portService or existing congestion model. */
export function conTempiTerminal73(env,calendario,{profilo='esteso',scenarioDepositi='prudenziale'}={}){
 if(!env?.calendarioTerminal73||!Array.isArray(calendario?.associazioni)||!['esteso','fase10'].includes(profilo)||!['prudenziale','favorevole'].includes(scenarioDepositi))throw Error('Calendario esplicito richiesto prima dei tempi dichiarati');
 const map=new Map(calendario.associazioni.map(a=>[a.id,a.calendario]));
 const stima=(id,op,at)=>stimaPermanenza73({terminal:map.get(id),operazione:op,data:Number.isSafeInteger(at)?dayToDate(Math.floor(at/1440)):null,profilo,scenarioDepositi});
 return {...env,tempiTerminal73:Object.freeze({stima,terminal:id=>map.get(id)??null})};
}
const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
/** A combined SCT visit is a single 180-minute estimated occupancy block.
 * Both operations must be expressly requested, not inferred from proximity
 * of two trips. The intermediate times are unknown; no trip assignment or
 * proof that the booking/cutoff will be met is produced. */
export function stimaVisitaSct73({data,ingresso,consegna,ritiro,stessaVisita}={}){
 const drop=['scarico_pieno','scarico_vuoto'],pick=['ritiro_pieno','ritiro_vuoto'],a=parseTime(ingresso);
 if(!valido(data)||stessaVisita!==true||!drop.includes(consegna)||!pick.includes(ritiro)||a==null)return {stato:'da_verificare',minuti:null,assegna:false};
 const b=a+180;
 if(b>1440)return {stato:'fuori_orario',minuti:180,uscitaStimata:null,attesaInclusa:true,assegna:false};
 const uscita=hm(b),esiti=[consegna,ritiro].map(operazione=>verificaCalendarioTerminal73({id:'sct',operazione,data,ingresso:hm(a),uscita}));
 const stato=esiti.some(e=>e.stato==='fuori_orario')?'fuori_orario':esiti.every(e=>e.stato==='compatibile_orario_ordinario')?'compatibile_orario_ordinario':'da_verificare';
 return {stato,minuti:180,attesaInclusa:true,ingresso:hm(a),uscitaStimata:uscita,intermedio:null,booking:'da_verificare',assegna:false,esiti};
}

/** Explicitly label the coverage of the proposed plan, not actual observations.
 * Even when an uncalibrated legacy estimate remains feasible, it is visible. */
export function coperturaTempi73(piano,env){
 const out=[];if(!env?.tempiTerminal73)return out;
 for(const g of piano?.byDriver??[])for(const t of g.trips){
  const per=g.ev.per.find(p=>p.id===t.id),rr=roles(t),lp=t.porto73;
  const gates=[{id:t.ritiro,op:lp?'ritiro_'+lp.pienoVuoto:rr.ritiro?.op,at:per?.begin}];
  if(t.tipo==='diretto'&&!lp)gates.push({id:t.riconsegna,op:rr.riconsegna?.op,at:per?.end});
  for(const a of gates){const terminal=env.tempiTerminal73.terminal(a.id);if(!terminal||!a.op)continue;
   const s=env.tempiTerminal73.stima(a.id,a.op,a.at);out.push({viaggio:t.id,terminal,operazione:a.op,minutiDichiarati:s.minuti,stato:s.stato,daVerificare:s.minuti==null});
  }
 }
 return out;
}
