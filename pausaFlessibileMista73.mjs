/** Fase 11.4: pausa flessibile solo con specifica attestazione di tempo libero
 * nel piazzale sotto stress. Il nominale e il suo appuntamento restano fissi.
 * Mai dedurre riposo da inattività o attesa, terminal, guida o lavoro.
 */
import {revisioneAnticipoMista73 as previous} from './anticipoMista73.mjs';
import {profiloStressMista73} from './robustaMista73.mjs';
import {valutaGiornataMista73 as v} from './giornataMista73.mjs';
import {parseTime} from './engine.js';
const hm=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const time=s=>hm(s)?parseTime(s):null;
const fmt=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
function prova(x,o){
 return o?.fonte==='fixture sintetica'&&o.verificato===true&&typeof o.riferimento==='string'&&o.riferimento.trim()&&o.profilo==='stress25'&&o.flessibile===true
 &&o.soloGapPiazzale===true&&o.liberoDaCompiti===true&&o.noGuida===true&&o.noCaricoScarico===true&&o.noAttesaServizio===true&&o.noObblighi===true
 &&o.viaggio===x.viaggio.id&&o.uid===x.viaggio.uid&&o.navetta===x.navetta.id&&o.autista===x.driver.id&&o.data===x.viaggio.data&&o.sede===x.viaggio.destinazione&&o.piazzale===x.navetta.piazzale&&o.ordine===x.ordine&&o.appuntamento===x.viaggio.ora&&o.partenza===x.navetta.partenza
 &&hm(o.da)&&hm(o.a)&&parseTime(o.a)-parseTime(o.da)>=45;
}
export function revisionePausaFlessibileMista73(x,opzioni=[],ordine=null,partenze=[],liberta=null){
 const base=previous(x,opzioni,ordine,partenze),out={...base,pausaFlessibile:null,esitoPausa:'non_necessaria'};
 if(base.priorita!=='solo_nominale')return out;
 if(base.motivoStress!=='PAUSA_NON_COMPATIBILE73')return {...out,esitoPausa:'altro_vincolo'};
 // F11.3 supplies necessary geometric bounds only. They are NOT evidence
 // of liberty; the separately attested window below is mandatory.
 const d=base.diagnosiAnticipo;
 if(!d||!x.pausa||!prova(x,liberta))return {...out,esitoPausa:'liberta_da_verificare'};
 const prima=x.ordine==='navetta_cliente',inizio=time(prima?d.stressNavettaFine:d.stressClienteRientro),fine=time(prima?d.stressClienteInizio:x.navetta.partenza);
 if(inizio==null||fine==null)return {...out,esitoPausa:'gap_da_verificare'};
 const a=Math.max(inizio,time(liberta.da)),b=Math.min(fine,time(liberta.a)),min=Math.max(45,x.cfg?.breakMin??45);
 if(b-a<min)return {...out,esitoPausa:'gap_libero_insufficiente',pausaFlessibile:{disponibiliMin:Math.max(0,b-a),richiestiMin:min}};
 const start=Math.min(Math.max(time(x.pausa.da),a),b-min),end=start+min;
 const sx=profiloStressMista73(x);
 if(!sx)return {...out,esitoPausa:'gap_da_verificare'};
 const z=v({...sx,pausa:{...x.pausa,da:fmt(start),a:fmt(end),riferimento:liberta.riferimento}});
 if(z.stato!=='compatibile_stima')return {...out,esitoPausa:'stress_non_compatibile',motivoPausa:z.motivo};
 const rest=z.timeline.filter(s=>s.k==='pausa');
 if(rest.length!==1||rest[0].da!==fmt(start)||rest[0].aOra!==fmt(end)||z.pausaMin<min)return {...out,esitoPausa:'gap_da_verificare'};
 return {...out,priorita:'robusta',motivoStress:null,revisione:{...base.revisione,nominale:base.baseNominale,stress:z,robusta:true,quotaStressDaVerificare:z.compensoCents==null},esitoPausa:'robusta',
 pausaFlessibile:{fonte:'fixture sintetica',riferimento:liberta.riferimento,nominale:{da:x.pausa.da,a:x.pausa.a},stress:{da:fmt(start),a:fmt(end)},disponibiliMin:b-a,richiestiMin:min}};
}
