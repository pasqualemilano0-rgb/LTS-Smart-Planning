/** Generic synthetic calibrated fixture, derived from the Fase 6 local runner.
 * Profile must be supplied externally; no historical rows or identifying data. */
import { createHash } from 'node:crypto';
import { DEFAULTS, rng, makeEnv, normalizeTrip, dayIndex, dayToDate, weekKey } from '../engine.js';
import { applyCalibration } from '../calibration.js';
import { isOpen } from '../terminals.js';
import { verify } from './verify.mjs';
let PROFILE=null,FLEET=11;
export const protocol={devNetworkBase:76100,holdoutNetworkBase:null,tempoMs:5000,maxTentativi:250,maxVuotoAggiuntivoMin:0};
export function configuraProfilo61(profile,fleet){
  if(![11,25].includes(fleet)||!profile?.coverage?.active||!Array.isArray(profile.evidence?.daily)||!Array.isArray(profile.profile?.site_count_hist)||!Array.isArray(profile.profile?.fare_values))throw Error('Profilo aggregato non valido');
  PROFILE=profile;FLEET=fleet;protocol.devNetworkBase=fleet===11?76100:76200;
}
const STRATA=['ordinario','rotazioni','scarichi_lunghi','porti','sabato','imprevisti'];
const SHA=x=>createHash('sha256').update(x).digest('hex');
const hm=m=>`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
const pick=(r,a)=>a[Math.floor(r()*a.length)],range=(r,a,b)=>a+Math.floor(r()*(b-a+1));
const keyrand=(seed,key)=>rng(parseInt(SHA(seed+'|'+key).slice(0,8),16))();
const noise=(seed,key,sigma)=>Math.exp(sigma*Math.sqrt(-2*Math.log(1-keyrand(seed,key+'a')))*Math.cos(2*Math.PI*keyrand(seed,key+'b')));
const dateOf=t=>dayToDate(Math.floor(t/1440));
const sum=a=>a.reduce((n,x)=>n+x,0),std=a=>{const m=sum(a)/Math.max(1,a.length);return Math.sqrt(sum(a.map(x=>(x-m)**2))/Math.max(1,a.length));};
const CARR=['Compagnia A','Compagnia B','Compagnia C','Compagnia D'];
const meta={verificato:true,fonte:'benchmark sintetico',rilevatoIl:'2027-01-10T12:00:00Z'};
const getStratum=(i,j)=>j<5?STRATA[0]:j<10?STRATA[1]:STRATA[2+(i+j-10)%4];
const weighted=(r,items,value,weight)=>{let x=r()*items.reduce((n,a)=>n+weight(a),0);for(const item of items){x-=weight(item);if(x<0)return value(item);}return value(items.at(-1));};
const isActive=t=>t.tipo==='sgancio'||t.recupero||t.dh;
const site=t=>t.recupero?t.ritiro:t.destinazione;
const svc=t=>t.recupero?'aggancio':t.dh?'drop_hook':t.tipo==='sgancio'?'sgancio':'diretto';
const kRate=(t,s=svc(t),d=t.data)=>[t.cliente,site(t),s,d].join('|');
export function scenario(R,i,j,dev=false,reg=false){
  const network=(reg?72700:dev?protocol.devNetworkBase:protocol.holdoutNetworkBase)+i,seed=network*1009+j*37+72,r=rng(seed),strato=getStratum(i,j),W=R.sc.env;
  const days=strato==='sabato'?['2027-01-11','2027-01-12','2027-01-13','2027-01-14','2027-01-15','2027-01-16']:['2027-01-'+String(strato==='porti'?12:11+range(r,0,3)).padStart(2,'0')],oggi=days[0];
  const loc=structuredClone(W.locations);for(const l of loc)if(l.tipo==='cliente')l.orari={'*':[[360,1320]]};
  if(strato==='porti'){const p=loc.find(l=>l.id==='NA');p.chiusure=[...(p.chiusure??[]),{data:oggi,da:720,a:810,motivo:'chiusura sintetica annunciata'}];}
  const locTrue=structuredClone(loc);if(strato==='imprevisti')locTrue.find(l=>l.id==='SA').chiusure=[...(locTrue.find(l=>l.id==='SA').chiusure??[]),{data:oggi,da:600,a:780,motivo:'chiusura sintetica inattesa'}];
  const cfg=applyCalibration({...DEFAULTS,navettaValue:0});
  const drivers=Array.from({length:FLEET},(_,d)=>({id:'D'+String(d+1).padStart(2,'0'),nome:'Sintetico '+(d+1),base:d%5===0?'NA':'DEP',formati:d%4===0?['20','40']:['20','40','40HC'],compagnie:d%5===0?CARR.slice(0,2):[...CARR],semirimorchio:(d+i)%5===0,indisponibile:[]}));
  const disponibilita=[],hiddenWindows=new Map(),storico=[],maturato={},calendari={},goals={};
  for(const d of drivers){
    const worked=['2027-01-04','2027-01-05','2027-01-06','2027-01-07','2027-01-08'].slice(0,range(r,2,5));
    maturato[d.id]={autista:d.id,mese:'2027-01',totaleCents:range(r,6000,23000),finoAl:dayToDate(dayIndex(oggi)-1),giorniLavorati:worked,parziale:false,tariffeMancanti:0,...meta,fonte:'registro'};
    goals[d.id]={mensileCents:range(r,85000,110000),ferialeCents:range(r,2800,4200)};
    calendari[d.id]={calendario:Array.from({length:31-dayIndex(oggi)+dayIndex('2027-01-01')},(_,k)=>dayToDate(dayIndex(oggi)+k)).filter(x=>{const w=new Date(x+'T00:00:00Z').getUTCDay();return w>=1&&w<=5||days.includes(x)&&w===6;}),calendarioCompleto:true};
    for(const data of days){
      const x=r(),known=x<.06?'assente':x<.14?'parziale':x<.22?'ignota':'disponibile',win=known==='parziale'?[range(r,9,10)*60,range(r,16,19)*60]:[0,1440];
      if(known==='assente')d.indisponibile.push(data);
      if(known!=='ignota')disponibilita.push({autista:d.id,data,stato:known,finestre:known==='parziale'?[[hm(win[0]),hm(win[1])]]:undefined,...meta});
      hiddenWindows.set(d.id+'|'+data,known==='assente'?[]:strato==='imprevisti'&&known==='ignota'&&r()<.4?[]:known==='ignota'?[0,1440]:win);
      if(r()<.1&&known!=='assente'){const start=dayIndex(data)*1440+360;storico.push({autista:d.id,da:start,a:start+range(r,30,85),tipo:'guida',...meta});}
    }
  }
  const T=[],numero={},release={},truthRates=[],tariffe=[],regole=[],opEx=[],legami=[];
  const modeByClient={};
  if(!PROFILE)throw Error('Profilo aggregato richiesto');
  const sites=PROFILE.profile.site_count_hist.flatMap(g=>Array.from({length:g.sites},()=>g.n)).sort((a,b)=>b-a).map((w,k)=>({w,c:'C'+(1+k%10),cliente:'Cliente sintetico '+(k+1),alias:k+1}));
  const fare=()=>weighted(r,PROFILE.profile.fare_values,x=>x.cents,x=>x.n);
  for(const a of sites){
    const k=a.alias,c=a.c,cliente=a.cliente,mode=['singole','unica_stesso_autista','unica_anche_autisti_diversi'][(k+i+j)%3];modeByClient[cliente]=mode;
    const base=fare(),extra=0;
    const navRule={id:`${k}-navetta`,cliente,sede:c,servizio:'navetta',trasfertaCents:null,extraCents:0,navettaCents:0,...meta};tariffe.push(navRule);
    for(const data of days){
      const b=base;
      for(const s of ['sgancio','aggancio','diretto','drop_hook','navetta']){
        const v={id:`${k}-${s}-${data}`,cliente,sede:c,servizio:s,dal:data,al:data,trasfertaCents:s==='navetta'?null:b,extraCents:0,navettaCents:s==='navetta'?0:null,...meta};truthRates.push(v);
        if(s!=='navetta'&&!(strato==='imprevisti'&&keyrand(seed,'tariffa-'+v.id)<.04))tariffe.push(v);
      }
      regole.push({id:`rot-${k}-${data}`,cliente,sede:c,servizio:'rotazione',modo:mode,attribuzione:'sgancio',dal:data,al:data,...meta});
    }
  }
  const rates=new Map(truthRates.map(v=>[[v.cliente,v.sede,v.servizio,v.dal].join('|'),v])),known=new Set(tariffe.map(v=>v.id));
  function add(raw){const rate=rates.get(kRate(raw));raw.valore=known.has(rate.id)?(rate.trasfertaCents+rate.extraCents)/100:null;T.push(raw);return raw;}
  let ix=0;const next=()=>`V${String(++ix).padStart(4,'0')}`;
  for(const data of days){
    const weekday=new Date(data+'T00:00:00Z').getUTCDay();const observed=PROFILE.evidence.daily.filter(x=>new Date(x.day+'T00:00:00Z').getUTCDay()===weekday);const pool=observed.length?observed:PROFILE.evidence.daily.filter(x=>new Date(x.day+'T00:00:00Z').getUTCDay()!==0);const selected=pick(r,pool),n=Math.max(1,Math.round(selected.trips*FLEET/PROFILE.coverage.active)),dayStart=T.length;
    for(let k=0;T.length-dayStart<n;k++){
      const a=weighted(r,sites,x=>x,x=>x.w),c=a.c,cli=a.cliente,imp=r()<.5,p=pick(r,['NA','SA']),format=pick(r,['20','40','40','40HC']),comp=pick(r,CARR),pairChance=strato==='rotazioni'?.55:.18;
      const drop=r()<(strato==='rotazioni'?.62:.35),dh=!drop&&r()<.08,tip=drop?'sgancio':'diretto',orig=imp?p:'DEP',dest=imp?'DEP':pick(r,['NA','SA']);
      let m=range(r,28,58)*15;const canPair=drop&&r()<pairChance;if(canPair)m=range(r,28,38)*15;
      const t=add({id:next(),cliente:cli,data,ora:hm(m),tipo:tip,operazione:imp?'scarico':'carico',ritiro:orig,destinazione:c,riconsegna:drop?'':dest,formato:format,compagnia:comp,...(dh?{dh:true}:{}),priorita:k%7===0?'alta':'normale'});
      if(!drop&&!dh&&strato==='scarichi_lunghi'&&r()<.6)t.attesaExtra=Math.max(0,pick(r,[240,300,360])-W.dwell(t).min);
      if(!drop&&!imp&&strato==='porti'&&r()<.35)t.accettazione={apertura:data+'T06:00',cutoff:data+'T'+hm(range(r,48,80)*15)};
      if(strato==='imprevisti'&&r()<.025)opEx.push({id:t.id,code:'SEDE_RIMOSSA',reason:'esclusione operativa sintetica'});
      if(canPair&&T.length-dayStart<n){
        const mm=Math.ceil((m+(W.tt[orig]?.[c]??30)*1.25+cfg.serviceSgancio+70)/15)*15;if(mm>1050)continue;
        const h=add({id:next(),cliente:cli,data,ora:hm(mm),tipo:'diretto',recupero:true,ritiro:c,destinazione:dest,riconsegna:dest,operazione:imp?'scarico':'carico',formato:format,compagnia:comp});
        const communicated=r()<.85;numero[h.id]=communicated?'comunicato':'da_comunicare';if(communicated)h.container='SINT-'+seed+'-'+h.id;
        else if(strato==='imprevisti'&&r()<.55)release[h.id]=dayIndex(data)*1440+mm+range(r,10,90);else release[h.id]=Infinity;
        // Customer-linked, not an instruction to assign a specific driver.
        if(communicated&&keyrand(seed,'legame-'+h.id)<.22)legami.push({sgancio:t.id,aggancio:h.id,stato:'confermata',...meta});
      }
    }
  }
  const statoNavetta=[];for(const d of drivers)for(const data of days)statoNavetta.push({autista:d.id,data,stato:'nessuna',...meta});
  // Complete synthetic future offer book. One safe upper bound per request:
  // gross base + extras + maximum possible navetta, with no discounts assumed.
  const offerteResidue=[];for(let day=dayIndex(days.at(-1))+1;day<=dayIndex('2027-01-31');day++){
    const data=dayToDate(day),w=new Date(data+'T00:00:00Z').getUTCDay();if(w===0||w===6)continue;
    for(let k=0;k<20;k++){const format=pick(r,['20','40','40HC']),comp=pick(r,CARR),gross=range(r,2500,6000),extra=range(r,0,500);offerteResidue.push({id:`offerta-${data}-${k}`,data,massimoCents:gross+extra+1100,limiteSuperiore:true,compatibilitaCompleta:true,compatibili:drivers.filter(d=>d.formati.includes(format)&&d.compagnie.includes(comp)).map(d=>d.id),...meta});}
  }
  return {i,j,network,seed,strato,drivers,days,oggi,trips:T,cfg,loc,locTrue,disponibilita,hiddenWindows,storico,numero,release,opEx,truthRates,rates,modeByClient,legami,economia:{tariffe,regoleRotazione:regole,statoNavetta,maturato,calendari,obiettiviPerAutista:goals,offerteResidue,offerteComplete:true}};
}
// All synthetic truth factors initialized before competing plans touch them.
export function freezeTruth(R){const loc=R.sc.env.locations;for(const a of loc)for(const b of loc)if(a.id!==b.id)R.vero.viaggio(a.id,b.id,0);for(const c of loc.filter(l=>l.tipo==='cliente'))for(const op of ['carico','scarico'])for(const m of [30,420,780,1140])R.vero.sosta(c.id,op,m);for(const p of ['NA','SA'])for(const dir of ['import','export'])R.vero.porto(p,dir,600);}
const windowKnown=(S,d,date)=>{const a=S.disponibilita.find(x=>x.autista===d&&x.data===date);if(!a)return null;if(a.stato==='assente')return [];if(a.stato==='parziale'){const [x,y]=a.finestre[0].map(v=>{const [h,m]=v.split(':').map(Number);return h*60+m;});return [x,y];}return [0,1440];};
function windowsOK(S,d,a,b,hidden=false){for(let k=Math.floor(a/1440);k<=Math.floor(Math.max(a,b-1)/1440);k++){
  const w=hidden?S.hiddenWindows.get(d+'|'+dayToDate(k)):windowKnown(S,d,dayToDate(k));if(w==null)continue;if(!w.length||Math.max(a,k*1440)<k*1440+w[0]||Math.min(b,(k+1)*1440)>k*1440+w[1])return false;
}return true;}
export function planChecks(P,S,env){
  if(!P)return {errors:[],engineErrors:0,hard:0,partition:0,container:0};const T=new Map(S.trips.map(t=>[t.id,t])),errors=verify(P,S.trips,env);let hard=0,partition=0,container=0;
  const seen=new Set(),gated=new Set(S.opEx.map(x=>x.id));
  for(const b of P.byDriver){
    for(const t of b.trips){if(seen.has(t.id)||!T.has(t.id))partition++;seen.add(t.id);if(t.container!==T.get(t.id)?.container)container++;if(gated.has(t.id)||b.driver.semirimorchio&&isActive(t))hard++;}
    for(const d of b.ev.duties){if(!windowsOK(S,b.driver.id,d.start,d.end))hard++;if(S.storico.some(h=>h.autista===b.driver.id&&h.da<d.end&&d.start<h.a))hard++;}
  }
  for(const u of P.unassigned){if(seen.has(u.id)||!T.has(u.id))partition++;seen.add(u.id);}if(seen.size!==T.size)partition++;
  return {errors:errors.slice(0,8),engineErrors:errors.length,hard,partition,container};
}
/** An independent replay of observed times, one exclusive result per request.
 * Planned safety and simulated outcomes are intentionally separate metrics. */
export function replay(P,S,R){
  const M=new Map(S.trips.map(t=>[t.id,normalizeTrip(t)])),L=Object.fromEntries(S.locTrue.map(l=>[l.id,l])),actual=new Map(),executedNav=[],plannedNav=[];
  const O={richieste:M.size,assegnati:0,riusciti:0,ritardi:0,minutiRitardo:0,vuotoMin:0,attesaMin:0,esiti:{},causeNonAssegnati:{},rotazioniEffettive:0,rotazioniProposte:0,nettoProgrammatoCents:0,nettoEseguitoCents:0,dispersione:0,minimo:0,navetteEseguite:0};
  const count=(o,k)=>o[k]=(o[k]??0)+1;
  if(!P){O.nonAssegnati=M.size;O.causeNonAssegnati.NO_GO=M.size;O.esiti.non_assegnato=M.size;return O;}
  const Ttime=(a,b,t,id)=>a===b?0:Math.max(1,Math.round(R.vero.viaggio(a,b,t)*noise(S.seed,id,.08)));
  for(const g of P.byDriver){let loc=g.driver.base,end=null,cont=0,day=null,dayStart=0,drive=0,work=0;const byWeek=new Map();
    for(const n of g.ev.navs??[])if(n.credited)plannedNav.push({autista:g.driver.id,trip:n.trip,data:dayToDate(n.day)});
    for(const raw of g.trips){
      const t=M.get(raw.id),p=g.ev.per.find(v=>v.id===t.id),first=g.ev.seg.find(s=>s.trip===t.id);const wanted=first?.from??p.begin,depart=Math.max(end??-Infinity,wanted);
      O.assegnati++;let time=depart,reason=null,nav=null,arrival=null;const d0=Math.floor(depart/1440);
      if(day!==d0){day=d0;dayStart=depart;drive=0;work=0;cont=0;}else if(end!=null&&depart-end>=S.cfg.breakMin)cont=0;
      if(!windowsOK(S,g.driver.id,depart,depart+1,true)||S.storico.some(h=>h.autista===g.driver.id&&h.da<=depart&&h.a>depart))reason='indisponibilita';
      const pause=()=>{time+=S.cfg.breakMin;cont=0;O.attesaMin+=S.cfg.breakMin;};
      const spanSafe=()=>time-dayStart<=S.cfg.maxSpanReduced&&windowsOK(S,g.driver.id,depart,time,true)&&!S.storico.some(h=>h.autista===g.driver.id&&h.da<time&&depart<h.a);
      const w=weekKey(d0),wk=byWeek.get(w)??{drive:0,work:0};byWeek.set(w,wk);
      const charge=(a,b,id,empty=false)=>{if(reason)return;let v=Ttime(a,b,time,id);if(cont+v>S.cfg.breakAfter){pause();v=Ttime(a,b,time,id);}if(v>S.cfg.breakAfter||drive+v>S.cfg.maxDriveExt||wk.drive+v>S.cfg.weekDrive||wk.drive+v+(byWeek.get(w-7)?.drive??0)>S.cfg.fortnightDrive||wk.work+v>S.cfg.maxWorkWeek){reason='rischio_ore';return;}time+=v;drive+=v;work+=v;wk.drive+=v;wk.work+=v;cont+=v;if(empty)O.vuotoMin+=v;loc=b;if(!spanSafe())reason='indisponibilita_o_impegno';};
      const serve=(v)=>{if(reason)return;v=Math.max(0,Math.round(v));time+=v;work+=v;wk.work+=v;if(wk.work>S.cfg.maxWorkWeek||!spanSafe())reason='indisponibilita_o_impegno';};
      const wait=(v)=>{if(reason||v<=0)return;time+=v;O.attesaMin+=v;if(v>=S.cfg.breakMin)cont=0;if(!spanSafe())reason='indisponibilita_o_impegno';};
      const opened=(id)=>isOpen(L[id],Math.round(time)).ok;
      const po=(id,z)=>L[id].porto?R.vero.porto(id,t.operazione==='carico'?'export':'import',time)*noise(S.seed,t.id+z,.25)*(S.strato==='porti'?1.25:1):0;
      if(!reason){if(loc!==t.ritiro&&L[loc]?.porto&&L[t.ritiro]?.porto&&L[loc].porto!==L[t.ritiro].porto)nav={autista:g.driver.id,trip:t.id,data:dateOf(time)};charge(loc,t.ritiro,t.id+'a',true);arrival=time;}
      if(!reason&&t.recupero&&S.numero[t.id]!=='comunicato'){const release=S.release[t.id]??Infinity;if(!Number.isFinite(release))reason='numero_non_comunicato';else wait(Math.max(0,release-time));arrival=time;}
      if(!reason){wait(Math.max(0,t.start-time));const delay=Math.max(0,time-t.start-S.cfg.tolerance);if(delay>0){O.ritardi++;O.minutiRitardo+=delay;}
        if(!opened(t.ritiro))reason='chiusura';serve(po(t.ritiro,'p'));charge(t.ritiro,t.destinazione,t.id+'b');if(!reason&&!opened(t.destinazione))reason='chiusura';
        const svc=t.tipo==='diretto'&&!t.dh&&!t.recupero?R.vero.sosta(t.destinazione,t.operazione,time)*noise(S.seed,t.id+'s',.2):S.cfg.serviceSgancio;
        serve(svc+(t.attesaExtra??0)+(S.strato==='imprevisti'&&keyrand(S.seed,t.id+'incident')<.08?90:0));
        if(t.tipo==='diretto'){charge(t.destinazione,t.riconsegna,t.id+'c');if(!reason&&t.acc?.a!=null)wait(Math.max(0,t.acc.a-time));if(!reason&&(t.acc?.z!=null&&time>t.acc.z||!opened(t.riconsegna)))reason='chiusura_o_cutoff';serve(po(t.riconsegna,'q'));}
        if(!reason&&delay>0)reason='ritardo';
      }
      end=time;const success=!reason;actual.set(t.id,{success,autista:g.driver.id,begin:Math.max(arrival??depart,t.start),end:time,depart});count(O.esiti,reason??'riuscito');if(success){O.riusciti++;if(nav)executedNav.push(nav);}
    }
  }
  for(const u of P.unassigned){count(O.causeNonAssegnati,u.code);count(O.esiti,'non_assegnato');}O.nonAssegnati=P.unassigned.length;
  const ledgers=(actualMode)=>{
    const pay=new Map(S.drivers.map(d=>[d.id,0])),paired=new Set(),owners=new Map(P.byDriver.flatMap(g=>g.trips.map(t=>[t.id,g.driver.id]))),times=new Map(P.byDriver.flatMap(g=>g.ev.per.map(p=>[p.id,p])));let rot=0,legamiDiversi=0;
    const add=(id,v)=>pay.set(id,pay.get(id)+v);
    const included=t=>!actualMode||actual.get(t.id)?.success;
    for(const g of P.byDriver)for(const x of g.trips){const t=M.get(x.id);if(included(t)){const f=S.rates.get(kRate(t));add(g.driver.id,f.trasfertaCents+f.extraCents);}}
    const accept=(a,b,A,B,p,q,linked)=>{
      if(!A||!B||paired.has(a.id)||paired.has(b.id)||!included(a)||!included(b)||!p||!q||!a||!b||a.tipo!=='sgancio'||a.dh||!b.recupero||b.dh||a.cliente!==b.cliente||a.destinazione!==b.ritiro||a.data!==b.data||a.start>=b.start)return false;
      if(!(S.numero[b.id]==='comunicato'||actualMode&&Number.isFinite(S.release[b.id]))||p.end>q.begin||!actualMode&&p.end>b.start||dateOf(p.end)!==dateOf(q.begin)||dateOf(q.end)!==dateOf(q.begin))return false;
      if(A!==B&&!linked)return false;
      if(A===B){const g=P.byDriver.find(g=>g.driver.id===A);if(g.trips.findIndex(x=>x.id===b.id)!==g.trips.findIndex(x=>x.id===a.id)+1)return false;}
      paired.add(a.id);paired.add(b.id);if(A===B)rot++;else legamiDiversi++;
      const modo=S.modeByClient[a.cliente];if(modo==='unica_anche_autisti_diversi'||modo==='unica_stesso_autista'&&A===B)add(B,-S.rates.get(kRate(b)).trasfertaCents);return true;
    };
    // Customer-confirmed links have priority over incidental adjacency.
    for(const link of S.legami){const a=M.get(link.sgancio),b=M.get(link.aggancio);accept(a,b,owners.get(a.id),owners.get(b.id),actualMode?actual.get(a.id):times.get(a.id),actualMode?actual.get(b.id):times.get(b.id),true);}
    for(const g of P.byDriver){const A=g.trips.map(x=>M.get(x.id));for(let i=1;i<A.length;i++){const a=A[i-1],b=A[i];accept(a,b,g.driver.id,g.driver.id,actualMode?actual.get(a.id):times.get(a.id),actualMode?actual.get(b.id):times.get(b.id),false);}}
    const nav=actualMode?executedNav:plannedNav,credited=new Set();for(const n of nav){const k=n.autista+'|'+n.data;if(credited.has(k))continue;credited.add(k);const t=M.get(n.trip),f=S.rates.get(kRate(t,'navetta',n.data));add(n.autista,f?.navettaCents??0); /* formula sintetica identica anche fuori data */}
    const rates=S.drivers.filter(d=>S.days.some(x=>windowKnown(S,d.id,x)?.length!==0)).map(d=>pay.get(d.id)/Math.max(1,S.days.filter(x=>windowKnown(S,d.id,x)?.length!==0).length));
    return {total:sum([...pay.values()]),rot,legamiDiversi,nav:credited.size,disp:std(rates),min:rates.length?Math.min(...rates):0};
  };
  const a=ledgers(false),b=ledgers(true);O.nettoProgrammatoCents=a.total;O.rotazioniProposte=a.rot;O.dispersione=a.disp;O.minimo=a.min;O.nettoEseguitoCents=b.total;O.rotazioniEffettive=b.rot;O.navetteEseguite=b.nav;O.legamiDiversiProgrammati=a.legamiDiversi;O.legamiDiversiEseguiti=b.legamiDiversi;
  if(O.assegnati+O.nonAssegnati!==O.richieste||sum(Object.values(O.esiti))!==O.richieste)throw Error('Partizione esiti non valida');return O;
}
