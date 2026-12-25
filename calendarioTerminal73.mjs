/** Orari ordinari dichiarati dall'operatore il 25/12/2026.
 * Solo per la bozza V7.3: non confermano aperture festive, cutoff nave,
 * numero di contenitori, disponibilità o autorizzazioni al ritiro.
 * Nessuna scrittura o modifica automatica del catalogo esistente. */
import {pt, festivi} from './terminals.js';
const weekdays = ['0','1','2','3','4'];
const schedule = (feriale,sabato) => Object.freeze(Object.fromEntries([...weekdays.map(d=>[d,feriale]),...(sabato?[['5',sabato]]:[])]));
const rec=(id,nome,tipo,feriale,sabato,operazioni,compagnia=null)=>Object.freeze({id,nome,tipo,orari:schedule(feriale,sabato),operazioni:Object.freeze(operazioni),compagnia});
export const FONTE_CALENDARIO73=Object.freeze({tipo:'dichiarazione operatore',data:'2026-12-25',fuso:'Europe/Rome',validita:'orario ordinario; festivi e variazioni da verificare'});
export const CALENDARIO_TERMINAL73=Object.freeze([
 rec('conateco','CONATECO','porto','06:30-20:00','07:00-12:00',['consegna_pieno','ritiro_pieno']),
 rec('tfg','TFG','porto','07:00-12:00','07:00-12:00',['consegna_pieno']),
 rec('conateco-dryport','CONATECO DRYPORT','dryport','08:00-18:00',null,['scarico_pieno']),
 rec('tfg-dryport','TFG DRYPORT','dryport','07:00-18:00','08:00-12:00',['consegna_pieno','ritiro_vuoto']),
 rec('intercarrier','Intercarrier','terminal_vuoti','08:00-17:00',null,[]),
 rec('miele','Miele','terminal_vuoti','08:00-17:00',null,[],'MSC'),
 rec('trasco','Trasco','terminal_vuoti','08:00-17:00',null,[],'MSC'),
 rec('nct','NCT','terminal_vuoti','08:00-17:00',null,[]),
]);
// Explicit catalog key, never inferred from generic port or fuzzy name.
export function calendario73(id){return CALENDARIO_TERMINAL73.find(t=>t.id===id)??null;}
export function verificaCalendarioTerminal73({id,operazione,data,ingresso,uscita}){
 const t=calendario73(id),date=new Date(data+'T00:00:00Z'),a=pt(ingresso),b=pt(uscita);
 if(!t||!/^\d{4}-\d{2}-\d{2}$/.test(data??'')||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==data||a==null||b==null||b<a||a>=1440)return {stato:'da_verificare',motivo:'DATI_NON_VALIDI'};
 const giorno=String((date.getUTCDay()+6)%7),orario=t.orari[giorno]??null;
 if(!orario)return {stato:'da_verificare',motivo:'GIORNO_NON_INDICATO'};
 if(festivi(date.getUTCFullYear())[data])return {stato:'da_verificare',motivo:'FESTIVITA_NON_CONFERMATA',orario};
 const [da,fine]=orario.split('-').map(pt);
 if(a<da||b>fine)return {stato:'fuori_orario',motivo:'USCITA_O_INGRESSO_FUORI_ORARIO',orario};
 if(!t.operazioni.includes(operazione))return {stato:'da_verificare',motivo:'OPERAZIONE_NON_INDICATA',orario};
 return {stato:'compatibile_orario_ordinario',orario};
}
