/** F13.3 — verified free waiting only; no clock changes, no automatic
 * incident recovery by moving booked appointments. Synthetic shadow mode. */
import {verificaRiposiIntermedi73} from './conformitaLavoro73.mjs';
const id=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$/.test(s);
const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
const proof=p=>p?.fonte==='fixture sintetica'&&p.verificato===true&&p.confermato===true&&id(p.riferimento);
const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const legal=z=>verificaRiposiIntermedi73(z.corretto.timeline).ok&&verificaRiposiIntermedi73(z.stress.timeline).ok;
const eligible=(p,opt)=>proof(p)&&p.tipo==='pausa_libera'&&p.candidato===opt.x.id&&p.data===opt.x.data&&p.autista===opt.x.driver.id&&p.offerta===opt.offerta&&id(p.sede)&&id(p.task)&&int(p.da,0,1439)&&int(p.a,1,1440)&&p.a-p.da>=15&&['liberoDaCompiti','noGuida','noAttesaServizio','noObblighi','sostaSicura','attesaSeparata'].every(k=>p[k]===true);
function replace(t,p,x){
 const i=t.findIndex(s=>s.k==='servizio'&&s.site===p.sede&&s.task===p.task&&s.from<=p.da&&p.a<=s.to&&
  (s.label==='Attesa piazzale non qualificata'||s.label==='Attesa non qualificata (non pausa)'||
   (s.label==='Disponibilità operativa porto attestata (fixture)'&&s.site==='P'&&p.rilascioOperativo===true&&x.porto.some(t=>t.id===s.task&&t.incargo?.disponibilitaOperativaPiazzale===true))||
   (x.cliente?.nome==='Action'&&x.cliente.id===s.task&&x.cliente.durate?.semantica==='totale_attesa_scarico'&&s.label==='Action · permanenza scenario, non misura')));
 if(i<0)return null;
 const s=t[i],pieces=[];
 const part=(from,to,k,label)=>{if(to>from)pieces.push({...s,k,from,to,da:hm(from),aOra:hm(to),minuti:to-from,label});};
 part(s.from,p.da,'servizio',s.label);part(p.da,p.a,'pausa','Pausa libera attestata in attesa separata');part(p.a,s.to,'servizio',s.label);
 return [...t.slice(0,i),...pieces,...t.slice(i+1)];
}
/** Original schedules already checked by the operational evaluator; this
 * transformation changes only a separately evidenced wait, never travel,
 * timing, gates, pay or the existing 45-minute break. */
export function recuperaPausa73(opt,attestazioni=[]){
 if(!opt?.z?.robusta||legal(opt.z))return null;
 const ids=new Set();
 for(const p of Array.isArray(attestazioni)?attestazioni:[]){
  if(!eligible(p,opt)||ids.has(p.riferimento))continue;
  ids.add(p.riferimento);
  const a=replace(opt.z.corretto.timeline,p,opt.x),b=replace(opt.z.stress.timeline,p,opt.x);
  if(!a||!b)continue;
  const z={...opt.z,corretto:{...opt.z.corretto,timeline:a,pausaMin:opt.z.corretto.pausaMin+p.a-p.da},stress:{...opt.z.stress,timeline:b,pausaMin:opt.z.stress.pausaMin+p.a-p.da}};
  if(legal(z))return {...opt,z,pausaAttestata:p.riferimento,intervalloPausa:[p.da,p.a]};
 }
 return null;
}
export function verificaIncidenti73(data,incidenti){
 if(!Array.isArray(incidenti))return false;
 const ids=new Set();
 for(const i of incidenti){if(!proof(i)||i.data!==data||ids.has(i.riferimento)||!['chiusura_terminale','ritardo_operativo','risorsa_indisponibile'].includes(i.tipo)||!int(i.da,0,1439)||!int(i.a,1,1440)||i.da>=i.a||!(i.tipo==='risorsa_indisponibile'?id(i.risorsa):id(i.sede)))return false;ids.add(i.riferimento);}
 return true;
}
export function incidentiSuOpzione73(opt,incidenti){
 const y=opt.x,rs=[y.mezzo.risorsa,...y.porto.flatMap(t=>t.risorse.map(r=>r.risorsa)),...(y.cliente?.risorse??[]).map(r=>r.risorsa)];
 return incidenti.filter(i=>[opt.z.corretto.timeline,opt.z.stress.timeline].some(t=>t.some(s=>s.from<i.a&&i.da<s.to&&(i.tipo==='risorsa_indisponibile'?rs.includes(i.risorsa):s.site===i.sede)))).map(i=>i.riferimento);
}
