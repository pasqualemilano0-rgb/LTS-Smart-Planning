/** Fase 11.2: confronta preventivamente i due ordini già autorizzati.
 * Non assegna, non rimuove il nominale, non cambia prove/driver/tariffa.
 * I motivi sono quelli effettivi del valutatore, non diagnosi indovinate.
 */
import {revisioneRobustaMista73 as r} from './robustaMista73.mjs';
import {parseTime} from './engine.js';
const compat=x=>x?.stato==='compatibile_stima';
const hm=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
function autorizzata(x,a){
 const alt=x.ordine==='navetta_cliente'?'cliente_navetta':'navetta_cliente',m=alt==='navetta_cliente';
 return a?.fonte==='fixture sintetica'&&a.verificato===true&&typeof a.riferimento==='string'&&a.riferimento.trim()
 &&a.viaggio===x.viaggio.id&&a.uid===x.viaggio.uid&&a.navetta===x.navetta.id&&a.autista===x.driver.id&&a.data===x.viaggio.data&&a.sede===x.viaggio.destinazione&&a.piazzale===x.navetta.piazzale
 &&a.ordine===alt&&a.ordineConfermato===true&&a.appuntamentoConfermato===true&&a.pausaConfermata===true&&a.partenzaConfermata===true&&a.liberoDaCompiti===true
 &&a.partenza===(m?'07:00':'12:00')&&a.fascia===(m?'M':'P')&&hm(a.ora)&&hm(a.da)&&hm(a.a)&&parseTime(a.a)-parseTime(a.da)===45;
}
export function confrontoMista73(x,opzioni=[],alternativa=null){
 const iniziale=r(x,opzioni),base=iniziale.base;
 const out={baseNominale:base,revisione:iniziale,priorita:iniziale.robusta?'robusta':compat(base)?'solo_nominale':'non_compatibile',motivoStress:iniziale.robusta?null:iniziale.stressBase?.motivo??null,alternativaOrdine:null,esitoAlt:'non_offerta',assegna:false,includeNelPiano:false};
 if(!compat(base)||iniziale.robusta||!x?.pausa)return out;
 if(alternativa==null)return out;
 if(!autorizzata(x,alternativa))return {...out,esitoAlt:'non_autorizzata'};
 const a=alternativa;
 const q={...x,ordine:a.ordine,navetta:{...x.navetta,partenza:a.partenza,fascia:a.fascia},
   viaggio:{...x.viaggio,ora:a.ora},provaCliente:{...x.provaCliente,appuntamento:a.ora},
   pausa:{...x.pausa,da:a.da,a:a.a,riferimento:a.riferimento}};
 const z=r(q,a.opzioni??[]);
 if(!compat(z.base))return {...out,esitoAlt:'nominale_non_compatibile',motivoAlt:z.base.motivo};
 if(z.base.compensoCents!==base.compensoCents||z.base.compensoNavettaCents!==base.compensoNavettaCents||z.base.trasfertaCents!==base.trasfertaCents)return {...out,esitoAlt:'quota_nominale_diversa'};
 if(!z.robusta)return {...out,esitoAlt:'stress_non_compatibile',motivoAlt:z.stressBase?.motivo??null};
 return {...out,revisione:z,priorita:'robusta',motivoStress:null,alternativaOrdine:{riferimento:a.riferimento,ordine:a.ordine},esitoAlt:'robusta'};
}
