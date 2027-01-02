/** Guardie operative #38. Solo stime di pianificazione; mai modifica degli importi
 * originari, dello storico LTS o del tachigrafo. Il mezzogiorno è un confine
 * provvisorio per la simulazione, non un'attestazione di lavoro effettivo. */
import {isOpen} from './terminals.js';
export const porto38=t=>!!t&&!t.merged&&t.esec!=='completato'&&(
 t.servizio==='Lavorato Porto'||t.regimePorto38==='porto'||t.regimePorto38==='navetta');
const blank=v=>v==null||v==='';
const band=(a,b)=>{
 if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a)return null;
 const d=Math.floor(a/1440),s=a-d*1440,e=b-d*1440;
 return s>=0&&e<=720?'M':s>=720&&e<=1440?'P':null;
};
/** Estimates for explicit port operations only. A trip spanning both bands or
 * an ordinary trip in the same band needs manual reconciliation. Never add
 * an estimate beside a manually entered port tariff in the same driver-day. */
export function compensiPorto38(trips,per,seg,{driver=null,storico=[]}={}){
 const by=new Map(trips.map(t=>[t.id,t])),groups=new Map();
 for(const p of per){
  const t=by.get(p.id);if(!t)continue;
  const first=seg.find(x=>x.trip===p.id)?.from??p.begin,d=Math.floor(p.begin/1440);
  const a=first,b=p.end;const g=groups.get(d)??[];
  g.push({p,t,band:Math.floor(a/1440)===d?band(a,b):null,a,b});groups.set(d,g);
 }
 let total=0;
 for(const [d,g] of groups){
  const targets=g.filter(x=>porto38(x.t)&&blank(x.t.valore));
  if(!targets.length)continue;
  const explicit=g.some(x=>porto38(x.t)&&!blank(x.t.valore))||storico.some(x=>x.giorno===d&&(!x.autista||x.autista===driver));
  const unknown=targets.some(x=>!x.band||x.t.vlts||x.t.tfirma);
  for(const x of targets){
   const lo=d*1440+(x.band==='P'?720:0),hi=lo+720;
   const overlap=[...groups.values()].flat().some(y=>!porto38(y.t)&&y.a<hi&&y.b>lo);
   if(explicit||unknown||overlap){x.p.porto38Incerto=true;continue;}
  }
  for(const f of ['M','P']){
   const rows=targets.filter(x=>x.band===f);
   if(rows.some(x=>x.p.porto38Incerto)){for(const x of rows)x.p.porto38Incerto=true;continue;}
   rows.sort((a,b)=>a.a-b.a||String(a.p.id).localeCompare(String(b.p.id)));
   rows.forEach((x,i)=>{x.p.porto38Fascia=f;x.p.porto38Euro=i?0:15;total+=x.p.porto38Euro;});
  }
 }
 return total;
}
/** Covered interval [start,end). Entry limit applies only to initial access.
 * Known split intervals/closures must cover the whole operation, not just
 * its beginning. Unknown calendar stays unknown, not closed or confirmed. */
export function finestraServizio38(loc,a,b){
 if(!loc||!(Number.isFinite(a)&&Number.isFinite(b)&&b>=a))return {ok:false,why:'intervallo non valido'};
 if(b===a)return isOpen(loc,a);
 const start=isOpen(loc,a);if(!start.ok)return start;
 // Fast exact check at every interval boundary (and midnight), not every minute.
 const cuts=new Set([a,b]);
 for(let d=Math.floor(a/1440);d<=Math.floor((b-1e-8)/1440);d++){
  const z=d*1440,date=new Date(d*86400000).toISOString().slice(0,10),dow=String((d+3)%7);
  cuts.add(z);cuts.add(z+1440);
  const intervals=loc.straordinarie?.find(x=>x.data===date)?.intervalli??loc.orari?.[dow]??loc.orari?.['*'];
  for(const [lo,hi] of intervals??[]){cuts.add(z+lo);cuts.add(z+hi);}
  for(const c of loc.chiusure??[]){if(c.data===date){cuts.add(z+(c.da??0));cuts.add(z+(c.a??1440));}}
 }
 const sorted=[...cuts].filter(x=>x>=a&&x<=b).sort((x,y)=>x-y),withoutEntry={...loc,ultimoIngresso:undefined};let noData=!!start.noData;
 for(let i=1;i<sorted.length;i++){
  const r=isOpen(withoutEntry,(sorted[i-1]+sorted[i])/2);if(!r.ok)return r;noData||=!!r.noData;
 }
 return {ok:true,...(noData?{noData:true}:{})};
}
/** Planned breaks are constraints, not evidence that a driver was free.
 * The approval guard asks for human confirmation if any break is conditional. */
export const pauseDaVerificare38=plan=>(plan?.byDriver??[]).flatMap(b=>(b.ev?.seg??[]).filter(s=>s.k==='pausa'&&s.daVerificare38).map(s=>({driver:b.driver.id,from:s.from,to:s.to,sede:s.a})));

/** Confirmation is for the exact proposed list only, not a declaration of
 * actual completed breaks. Regeneration always yields a new unconfirmed plan. */
export function firmaPause38(plan){return JSON.stringify(pauseDaVerificare38(plan));}
export const pauseConfermate38=plan=>typeof plan?.pause38Conferma==='string'&&plan.pause38Conferma===firmaPause38(plan);
/** UI locale: lista delle pause con esatto intervallo e sede; conferma esplicita
 * solo della proposta. Il motore e la registrazione effettiva restano separati. */
export function renderPause38(plan,{tbl,esc,hd,dayToDate,locName,drivers}){
 const pause=pauseDaVerificare38(plan);if(!pause.length)return '';
 const rows=pause.map(x=>`<tr><td>${esc(drivers.find(d=>d.id===x.driver)?.nome??x.driver)}</td><td>${esc(dayToDate(Math.floor(x.from/1440)))} ${hd(x.from)}–${hd(x.to)}</td><td>${esc(locName(x.sede))}</td></tr>`);
 return `<section class="card"><h2>Pause da verificare</h2><p class="note">Proposte, non riposi effettuati. Verifica libertà da compiti e luogo di sosta per ciascuna pausa; ore pregresse da controllare sul tachigrafo.</p>${tbl(['Autista','Intervallo','Sede'],rows)}<button class="btn alt" id="pausa38-ok">${pauseConfermate38(plan)?'Revoca conferma pause':'Conferma disponibilità per queste pause'}</button></section>`;
}
export function legaPause38({p,button,revoca,render,conferma}){
 if(!button||!p)return;
 button.onclick=()=>{
  if(pauseConfermate38(p)){delete p.pause38Conferma;revoca();render();return;}
  if(conferma('Confermi che in tutti gli intervalli indicati i conducenti potranno essere liberi da guida, carico, scarico e altri compiti, in un luogo adatto? Sono pause previste, non ancora effettuate.')){
   p.pause38Conferma=firmaPause38(p);revoca();render();
  }
 };
}
