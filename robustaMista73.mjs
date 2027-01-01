/** Fase 11.1 – revisione di robustezza solo sintetica, non modifica il piano. */
import {valutaGiornataMista73 as v} from './giornataMista73.mjs';
import {parseTime} from './engine.js';
const ok=r=>r?.stato==='compatibile_stima';
const hm=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
function autorizzata(x,o){
 return o?.fonte==='fixture sintetica'&&o.verificato===true&&typeof o.riferimento==='string'&&o.riferimento.trim()
 &&o.viaggio===x.viaggio.id&&o.uid===x.viaggio.uid&&o.autista===x.driver.id&&o.data===x.viaggio.data&&o.sede===x.viaggio.destinazione&&o.ordine===x.ordine
 &&hm(o.ora)&&hm(o.da)&&hm(o.a)&&parseTime(o.a)-parseTime(o.da)===45
 &&(o.ora===x.viaggio.ora||o.appuntamentoAlternativoConfermato===true)
 &&(o.da===x.pausa.da&&o.a===x.pausa.a||o.pausaAlternativaConfermata===true)
 &&o.liberoDaCompiti===true&&o.sito===x.navetta.piazzale;
}
export function profiloStressMista73(x){
 const pairs=[[x.navetta.piazzale,x.viaggio.ritiro],[x.viaggio.ritiro,x.viaggio.destinazione],[x.viaggio.destinazione,x.viaggio.riconsegna],[x.viaggio.riconsegna,x.navetta.piazzale]],tt={...x.env.tt};
 for(const [a,b] of pairs){if(!Number.isSafeInteger(tt[a]?.[b]))return null;tt[a]={...tt[a],[b]:Math.ceil(tt[a][b]*1.25)};}
 return {...x,env:{...x.env,tt},navetta:{...x.navetta,profiloPercorrenza:'stress25'}};
}
export function revisioneRobustaMista73(x,opzioni=[]){
 const base=v(x),sx=ok(base)&&x?.navetta?.profiloPercorrenza==='dichiarato'&&x?.navetta?.profiloPiazzale==='dichiarato'?profiloStressMista73(x):null;
 const s=sx?v(sx):null,out={base,stressBase:s,nominale:base,stress:s,alternativa:null,assegna:false,includeNelPiano:false,robusta:ok(base)&&ok(s)};
 if(!ok(base)||!sx||out.robusta||!x.pausa||!Array.isArray(opzioni)||opzioni.length>12)return out;
 for(const o of opzioni){
  if(!autorizzata(x,o))continue;
  const q={...x,viaggio:{...x.viaggio,ora:o.ora},provaCliente:{...x.provaCliente,appuntamento:o.ora},
   pausa:{...x.pausa,da:o.da,a:o.a,riferimento:o.riferimento}};
  const n=v(q);if(!ok(n)||n.compensoCents!==base.compensoCents||n.compensoNavettaCents!==base.compensoNavettaCents||n.trasfertaCents!==base.trasfertaCents)continue;
  const z=v(profiloStressMista73(q));if(!ok(z))continue;
  return {...out,nominale:n,stress:z,robusta:true,alternativa:{riferimento:o.riferimento,ora:o.ora,da:o.da,a:o.a},quotaStressDaVerificare:z.compensoCents==null};
 }
 return out;
}
