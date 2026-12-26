/** Fase 11.3 — diagnosi delle finestre e prova soltanto di partenze anticipate
 * esplicitamente offerte. Le soglie sono aritmetiche, non nuove assegnazioni.
 * Il turno nominale e la sua quota non vengono sostituiti.
 */
import {confrontoMista73 as c} from './confrontoMista73.mjs';
import {revisioneRobustaMista73 as r} from './robustaMista73.mjs';
import {stimaOrarioPiazzale73} from './navettaSct73.mjs';
import {parseTime} from './engine.js';
const hm=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const time=s=>hm(s)?parseTime(s):null;
const fmt=m=>Number.isSafeInteger(m)&&m>=0&&m<1440?String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'):null;
const compat=z=>z?.stato==='compatibile_stima';
const preserve=(a,b)=>a.compensoCents===b.compensoCents&&a.compensoNavettaCents===b.compensoNavettaCents&&a.trasfertaCents===b.trasfertaCents;
function prova(x,o){
 return o?.fonte==='fixture sintetica'&&o.verificato===true&&typeof o.riferimento==='string'&&o.riferimento.trim()&&o.partenzaConfermata===true
 &&o.navetta===x.navetta.id&&o.viaggio===x.viaggio.id&&o.uid===x.viaggio.uid&&o.autista===x.driver.id&&o.data===x.viaggio.data&&o.sede===x.viaggio.destinazione&&o.piazzale===x.navetta.piazzale&&o.ordine===x.ordine
 &&hm(o.partenza)&&parseTime(o.partenza)<parseTime(x.navetta.partenza)&&x.navetta.flessibile===true&&Array.isArray(x.navetta.alternative)&&x.navetta.alternative.length<=6&&x.navetta.alternative.includes(o.partenza);
}
function soglie(x,base,motivo){
 if(!compat(base)||x.navetta.profiloPercorrenza!=='dichiarato'||x.navetta.profiloPiazzale!=='dichiarato'||!x.pausa)return null;
 const n=x.navetta,p=x.pausa,t=x.viaggio,orario=stimaOrarioPiazzale73({data:n.data}),partenza=time(n.partenza),a=time(p.da),b=time(p.a),ora=time(t.ora),fa=time(x.fasce?.[n.fascia]?.da),ap=time(orario?.da),ch=time(orario?.a),cut=[time(n.consegna.cutoff),time(n.ritiro.cutoff)];
 if([partenza,a,b,ora,fa,ap,ch,...cut].some(q=>q==null))return null;
 const pairs=[[n.piazzale,t.ritiro],[t.ritiro,t.destinazione],[t.destinazione,t.riconsegna],[t.riconsegna,n.piazzale]],local=pairs.map(([i,j])=>x.env.tt?.[i]?.[j]);
 if(local.some(m=>!Number.isSafeInteger(m)||m<=0))return null;
 const delta=local.map(m=>Math.ceil(m*1.25)-m),seg=base.timeline.filter(s=>s.blocco==='cliente'),rientro=time(seg.at(-1)?.aOra),gate=seg.findLast(s=>s.k==='servizio'&&s.a===t.riconsegna),fineGate=time(gate?.aOra);
 if(rientro==null||fineGate==null)return null;
 const startCliente=ora-Math.ceil(local[0]*1.25),endCliente=rientro+delta.slice(1).reduce((s,m)=>s+m,0),endGate=fineGate+delta[1]+delta[2];
 // Bound from known yard, explicit half-day policy, and declared gate closure.
 // No extension of morning €15 to stress. No claim that these necessary
 // bounds are sufficient: the exact evaluator remains the only validator.
 const durata=340,primo=n.fascia==='M',floor=Math.max(ap,fa),latest=Math.min(ch-durata,...cut.map(c=>c-260),primo?Math.min(a,startCliente-(b-a))-durata:1440),earliest=Math.max(floor,primo?0:Math.max(b,endCliente+(b-a)));
 return {tipo:'limiti_aritmetici_non_assegnabili',motivo,partenzaOriginale:n.partenza,partenzaMinPiazzaleEFascia:fmt(floor),anticipoMassimoTeoricoMin:Math.max(0,partenza-floor),partenzaMaxNecessaria:fmt(latest),partenzaMinNecessaria:fmt(earliest),anticipoNecessarioMin:Math.max(0,partenza-latest),anticipoImpossibileAperturaOFascia:latest<floor,intervalloNecessarioVuoto:latest<earliest,
  pausaOriginale:{da:p.da,a:p.a},stressNavettaFine:fmt(partenza+durata),stressClienteInizio:fmt(startCliente),stressClienteRientro:fmt(endCliente),stressRiconsegnaFine:fmt(endGate),slittamentoPausaMin:primo?Math.max(0,partenza+durata-a):Math.max(0,endCliente-a),sogliaRientroPiazzaleMin:Math.max(0,endCliente-ch),
  datiNecessari:motivo==='PAUSA_NON_COMPATIBILE73'?'Finestra di pausa effettivamente libera da compiti e alternativa di appuntamento autorizzata; misurare permanenza e rientro.':motivo==='RIENTRO_PIAZZALE_CLIENTE73'?'Orario effettivo di rientro, apertura piazzale e durata scarico/tragitto.':'Finestra di accesso/accettazione e cutoff specifico, attesa effettiva al terminal.'};
}
export function revisioneAnticipoMista73(x,opzioni=[],ordine=null,partenze=[]){
 const base=c(x,opzioni,ordine),out={...base,diagnosiAnticipo:null,alternativaPartenza:null,esitoAnticipo:'non_offerta'};
 if(base.priorita!=='solo_nominale')return out;
 out.diagnosiAnticipo=soglie(x,base.baseNominale,base.motivoStress);
 if(!Array.isArray(partenze)||partenze.length>6)return {...out,esitoAnticipo:'non_autorizzata'};
 for(const o of partenze){
  if(!prova(x,o)){out.esitoAnticipo='non_autorizzata';continue;}
  const q={...x,navetta:{...x.navetta,partenza:o.partenza}},z=r(q,opzioni);
  if(!compat(z.base)||!preserve(z.base,base.baseNominale)){out.esitoAnticipo='nominale_o_quota_non_compatibile';continue;}
  if(!z.robusta){out.esitoAnticipo='stress_non_compatibile';continue;}
  return {...out,revisione:z,priorita:'robusta',motivoStress:null,alternativaPartenza:{riferimento:o.riferimento,originale:x.navetta.partenza,partenza:o.partenza},esitoAnticipo:'robusta'};
 }
 return out;
}
