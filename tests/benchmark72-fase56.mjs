/** V7.2 Fase 5.5: confronto appaiato con Fase 5.4 su holdout sintetico. Node, senza dipendenze/CI/cloud.
 * Usage: node tests/benchmark72-fase55.mjs --v70 /clone/f9bd365 --previous /clone/c1c95c1/piano72.mjs --network 0 --out /dir/result.json
 * Development only: --dev (different seeds, two cases). One result per network. */
import { writeFileSync, readFileSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULTS, rng, makeEnv, normalizeTrip, dayIndex, dayToDate, weekKey } from '../engine.js';
import { applyCalibration } from '../calibration.js';
import { isOpen } from '../terminals.js';
import { verify } from './verify.mjs';
import { creaBase71, piano72 } from '../piano72-fase56.mjs';
import { creaBase72 } from '../base72-54.mjs';
import { candidatiRotazioni, abbinaRotazioni } from '../rotazioni72.mjs';
export const protocol={version:7,base:'fe29ae07a92248095d1e226408893b9dd3165cfb',learned:'f9bd3652d8a6cbb2e3c6ac67e95a66b5324aa4b5',candidate:'Fase 5.6 identificata dal sourceHash',previous:'2736a7be2785f8eba784f681da26c8fffa18e1f4',previousHash:'84b90b04f21f48fc9c0ed1ffae70758c3f3baf54fd992b842ff513408eebf8d3',previousBaseHash:'d44c3974009374cd81856940f685a25edaa7a1f39e12cf0f3d6bfbc0e1241dee',previousEconomiaHash:'b4cdd229704ef39c314641f79c931270898ec01e3115a50a1e92f676a2493354',sourceHash:'5f781147084cb4579e8a017b32d74da612d6058abb6db13e6930b1f8b5914e22',baseHash:'d44c3974009374cd81856940f685a25edaa7a1f39e12cf0f3d6bfbc0e1241dee',planHash:'ae8414175cb66c1cc76cb74d4eb34b055961e69558126ced1997486ad5e6f838',economiaHash:'b4cdd229704ef39c314641f79c931270898ec01e3115a50a1e92f676a2493354',holdoutNetworkBase:74700,devNetworkBase:74620,networks:40,cases:25,drivers:25,tempoMs:5000,maxTentativi:250,maxVuotoAggiuntivoMin:0,bootstrapSeed:725641,bootstrapReplicates:2000};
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
  const cfg=applyCalibration({...DEFAULTS,navettaValue:10});
  const drivers=Array.from({length:25},(_,d)=>({id:'D'+String(d+1).padStart(2,'0'),nome:'Sintetico '+(d+1),base:d%5===0?'NA':'DEP',formati:d%4===0?['20','40']:['20','40','40HC'],compagnie:d%5===0?CARR.slice(0,2):[...CARR],semirimorchio:(d+i)%5===0,indisponibile:[]}));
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
  for(let k=1;k<=10;k++){
    const c='C'+k,cliente='Cliente '+k,mode=['singole','unica_stesso_autista','unica_anche_autisti_diversi'][(k+i+j)%3];modeByClient[cliente]=mode;
    const base=range(r,2500,4800),extra=range(r,0,5)*100;
    const navRule={id:`${c}-navetta`,cliente,sede:c,servizio:'navetta',trasfertaCents:null,extraCents:0,navettaCents:800+100*(k%3),...meta};tariffe.push(navRule);
    for(const data of days){
      const b=new Date(data+'T00:00:00Z').getUTCDay()===6?base+range(r,800,2300):base;
      for(const s of ['sgancio','aggancio','diretto','drop_hook','navetta']){
        const v={id:`${c}-${s}-${data}`,cliente,sede:c,servizio:s,dal:data,al:data,trasfertaCents:s==='navetta'?null:b,extraCents:s==='navetta'?0:extra+(s==='aggancio'?100:0),navettaCents:s==='navetta'?800+100*(k%3):null,...meta};truthRates.push(v);
        if(s!=='navetta'&&!(strato==='imprevisti'&&keyrand(seed,'tariffa-'+v.id)<.04))tariffe.push(v);
      }
      regole.push({id:`rot-${c}-${data}`,cliente,sede:c,servizio:'rotazione',modo:mode,attribuzione:'sgancio',dal:data,al:data,...meta});
    }
  }
  const rates=new Map(truthRates.map(v=>[[v.cliente,v.sede,v.servizio,v.dal].join('|'),v])),known=new Set(tariffe.map(v=>v.id));
  function add(raw){const rate=rates.get(kRate(raw));raw.valore=known.has(rate.id)?(rate.trasfertaCents+rate.extraCents)/100:null;T.push(raw);return raw;}
  let ix=0;const next=()=>`V${String(++ix).padStart(4,'0')}`;
  for(const data of days){
    const n=strato==='rotazioni'?range(r,24,28):strato==='sabato'?range(r,26,32):range(r,32,40);
    for(let k=0;k<n;k++){
      const c='C'+range(r,1,10),cli='Cliente '+c.slice(1),imp=r()<.5,p=pick(r,['NA','SA']),format=pick(r,['20','40','40','40HC']),comp=pick(r,CARR),pairChance=strato==='rotazioni'?.55:.18;
      const drop=r()<(strato==='rotazioni'?.62:.35),dh=!drop&&r()<.08,tip=drop?'sgancio':'diretto',orig=imp?p:'DEP',dest=imp?'DEP':pick(r,['NA','SA']);
      let m=range(r,28,58)*15;const canPair=drop&&r()<pairChance;if(canPair)m=range(r,28,38)*15;
      const t=add({id:next(),cliente:cli,data,ora:hm(m),tipo:tip,operazione:imp?'scarico':'carico',ritiro:orig,destinazione:c,riconsegna:drop?'':dest,formato:format,compagnia:comp,...(dh?{dh:true}:{}),priorita:k%7===0?'alta':'normale'});
      if(!drop&&!dh&&strato==='scarichi_lunghi'&&r()<.6)t.attesaExtra=Math.max(0,pick(r,[240,300,360])-W.dwell(t).min);
      if(!drop&&!imp&&strato==='porti'&&r()<.35)t.accettazione={apertura:data+'T06:00',cutoff:data+'T'+hm(range(r,48,80)*15)};
      if(strato==='imprevisti'&&r()<.025)opEx.push({id:t.id,code:'SEDE_RIMOSSA',reason:'esclusione operativa sintetica'});
      if(canPair){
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
function freezeTruth(R){const loc=R.sc.env.locations;for(const a of loc)for(const b of loc)if(a.id!==b.id)R.vero.viaggio(a.id,b.id,0);for(const c of loc.filter(l=>l.tipo==='cliente'))for(const op of ['carico','scarico'])for(const m of [30,420,780,1140])R.vero.sosta(c.id,op,m);for(const p of ['NA','SA'])for(const dir of ['import','export'])R.vero.porto(p,dir,600);}
const windowKnown=(S,d,date)=>{const a=S.disponibilita.find(x=>x.autista===d&&x.data===date);if(!a)return null;if(a.stato==='assente')return [];if(a.stato==='parziale'){const [x,y]=a.finestre[0].map(v=>{const [h,m]=v.split(':').map(Number);return h*60+m;});return [x,y];}return [0,1440];};
function windowsOK(S,d,a,b,hidden=false){for(let k=Math.floor(a/1440);k<=Math.floor(Math.max(a,b-1)/1440);k++){
  const w=hidden?S.hiddenWindows.get(d+'|'+dayToDate(k)):windowKnown(S,d,dayToDate(k));if(w==null)continue;if(!w.length||Math.max(a,k*1440)<k*1440+w[0]||Math.min(b,(k+1)*1440)>k*1440+w[1])return false;
}return true;}
function planChecks(P,S,env){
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
function replay(P,S,R){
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
    const nav=actualMode?executedNav:plannedNav,credited=new Set();for(const n of nav){const k=n.autista+'|'+n.data;if(credited.has(k))continue;credited.add(k);const t=M.get(n.trip),f=S.rates.get(kRate(t,'navetta',n.data));add(n.autista,f?.navettaCents??(800+100*(Number(site(t).slice(1))%3))); /* formula sintetica identica anche fuori data */}
    const rates=S.drivers.filter(d=>S.days.some(x=>windowKnown(S,d.id,x)?.length!==0)).map(d=>pay.get(d.id)/Math.max(1,S.days.filter(x=>windowKnown(S,d.id,x)?.length!==0).length));
    return {total:sum([...pay.values()]),rot,legamiDiversi,nav:credited.size,disp:std(rates),min:rates.length?Math.min(...rates):0};
  };
  const a=ledgers(false),b=ledgers(true);O.nettoProgrammatoCents=a.total;O.rotazioniProposte=a.rot;O.dispersione=a.disp;O.minimo=a.min;O.nettoEseguitoCents=b.total;O.rotazioniEffettive=b.rot;O.navetteEseguite=b.nav;O.legamiDiversiProgrammati=a.legamiDiversi;O.legamiDiversiEseguiti=b.legamiDiversi;
  if(O.assegnati+O.nonAssegnati!==O.richieste||sum(Object.values(O.esiti))!==O.richieste)throw Error('Partizione esiti non valida');return O;
}
function evaluateCase(S,R,agganci,solo,creaBasePrecedente){
  const {cfg}=S,envA=makeEnv(S.loc,R.sc.env.tt,{dwell:R.mem.dwellHook(),adj:R.mem.etaCtx(.8),term:R.mem.termHook()}),envB=makeEnv(S.loc,R.sc.env.tt,agganci(R.IA,{quando:dayIndex(S.oggi)*1440,servizio:cfg.serviceDiretto}));
  const baseArgs={trips:S.trips,drivers:S.drivers,cfg,oggi:S.oggi,esclusioniOperative:S.opEx,tuttiViaggi:[]};
  const args={...baseArgs,env:envB,disponibilita:S.disponibilita,storico:S.storico,statoNumero:S.numero,economia:S.economia,tempoMs:protocol.tempoMs,maxTentativi:protocol.maxTentativi,maxVuotoAggiuntivoMin:protocol.maxVuotoAggiuntivoMin};
  // Fixed initial order, different networks/scenarios. No result-based retuning.
  let t=performance.now();const A=creaBase71({...baseArgs,env:envA}),msA=performance.now()-t;
  t=performance.now();const B=creaBase71({...baseArgs,env:envB}),msB=performance.now()-t;
  t=performance.now();const baseC=creaBase72({...baseArgs,env:envB,snapshotPuro:true}),msBaseC=performance.now()-t;
  const B2=baseC.piano;if(JSON.stringify(B2)!==JSON.stringify(B))throw Error('Base ottimizzata non identica alla base V7.0');
  t=performance.now();const baseP=creaBasePrecedente({...baseArgs,env:envB,snapshotPuro:true}),msBaseP=performance.now()-t;
  const BP=baseP.piano;if(JSON.stringify(BP)!==JSON.stringify(B))throw Error('Base precedente non identica alla base V7.0');
  // Bind only known customer links that the input plan can represent with coherent times.
  const owner=new Map(B.byDriver.flatMap(g=>g.trips.map(t=>[t.id,g.driver.id]))),times=new Map(B.byDriver.flatMap(g=>g.ev.per.map(p=>[p.id,p])));
  const note=S.legami; // Customer association survives an unassigned/schedule-incoherent base; it is not an approval.
  args.economia={...args.economia,rotazioniNote:note};
  t=performance.now();const C=piano72({...args,pianoBase:B2,ricercaSnapshotPuro:true}),msC=performance.now()-t;
  t=performance.now();const D=solo({...args,pianoBase:BP,ricercaSnapshotPuro:true}),msD=performance.now()-t;
  // Sensitivity: keep the exact scenario, rotate only the two unique-transfer policies.
  const flip=m=>m==='unica_stesso_autista'?'unica_anche_autisti_diversi':m==='unica_anche_autisti_diversi'?'unica_stesso_autista':m;
  const S2={...S,modeByClient:Object.fromEntries(Object.entries(S.modeByClient).map(([k,v])=>[k,flip(v)]))};
  const args2={...args,economia:{...args.economia,regoleRotazione:args.economia.regoleRotazione.map(r=>({...r,modo:flip(r.modo)}))}};
  t=performance.now();const C2=piano72({...args2,pianoBase:B2,ricercaSnapshotPuro:true}),msC2=performance.now()-t;
  t=performance.now();const D2=solo({...args2,pianoBase:BP,ricercaSnapshotPuro:true}),msD2=performance.now()-t;
  const cand=candidatiRotazioni(S.trips.filter(t=>!S.opEx.some(x=>x.id===t.id)),S.drivers,args).filter(c=>c.stato==='da_programmare'),maximumLibero=abbinaRotazioni(cand).length,noted=new Set(note.flatMap(r=>[r.sgancio,r.aggancio])),maximum=abbinaRotazioni(cand.filter(c=>!noted.has(c.sgancio)&&!noted.has(c.aggancio))).length+note.filter(n=>cand.some(c=>c.sgancio===n.sgancio&&c.aggancio===n.aggancio)).length;
  const row={network:S.network,i:S.i,j:S.j,seed:S.seed,strato:S.strato,autisti:S.drivers.length,richieste:S.trips.length,numeriMancanti:Object.values(S.numero).filter(x=>x!=='comunicato').length,tariffeMancanti:S.trips.filter(t=>t.valore==null).length,maximum,maximumLibero,legamiCliente:S.legami.length,legamiRappresentati:note.length,baseParity:true,baseLegacyMs:msB,basePrecedenteMs:msBaseP,baseOttimizzataMs:msBaseC,baseCache:baseC.cache,planCache:baseC.planCache,basePhases:baseC.tempi,previousBasePhases:baseP.tempi,modelInputHash:SHA(JSON.stringify({trips:S.trips,drivers:S.drivers,disponibilita:S.disponibilita,storico:S.storico,tariffe:S.economia.tariffe,regole:S.economia.regoleRotazione,legami:S.legami,offerte:S.economia.offerteResidue,maturato:S.economia.maturato,obiettivi:S.economia.obiettiviPerAutista,calendari:S.economia.calendari,loc:S.loc,locTrue:S.locTrue,hidden:[...S.hiddenWindows],release:Object.entries(S.release).map(([k,v])=>[k,Number.isFinite(v)?v:null]),seed:S.seed}))};
  for(const [name,p,env,ms,detail,s] of [['v71',A,envA,msA,null,S],['v70',B,envB,msB,null,S],['v72',C.piano,envB,msBaseC+msC,C,S],['v7255',D.piano,envB,msBaseP+msD,D,S],['v71alt',A,envA,msA,null,S2],['v70alt',B,envB,msB,null,S2],['v72alt',C2.piano,envB,msBaseC+msC2,C2,S2],['v7255alt',D2.piano,envB,msBaseP+msD2,D2,S2]]){
    const checks=planChecks(p,s,env),o=replay(p,s,R);row[name]={...o,...checks,ms,ricercaMs:detail?.tempoRicercaMs??null,stato:detail?.stato??'legacy',motivo:detail?.motivo??null,baseRiparata:detail?.baseRiparata??false,riparazioneEsaurita:detail?.riparazioneEsaurita??false,legamiDaVerificare:detail?.metriche?.legamiEconomiciDaVerificare??null,valutazioniEffettive:detail?.valutazioniEffettive??null,tentativi:detail?.tentativi??null,moves:detail?.moves??null,riusoSequenze:detail?.riusoSequenze??null,scartiRicerca:detail?.scartiRicerca??null,diagnosiRotazioni:detail?.diagnosiRotazioni??null,mosseVuoto:detail?.mosseVuoto??null,scadenza:detail?.tempoEsaurito??false,alternativa:detail?.alternativaDaValutare?.motivo??null,nettoMotoreNoto:detail?detail.metriche?.nettoCents!=null:null};
  }
  return row;
}
async function main(){
  const a=process.argv.slice(2),read=k=>a[a.indexOf(k)+1];if(!a.includes('--v70')||!a.includes('--previous')||!a.includes('--network')||!a.includes('--out'))throw Error('argomenti richiesti');
  const v70=resolve(read('--v70')),i=Number(read('--network')),out=resolve(read('--out')),dev=a.includes('--dev'),reg=a.includes('--regression'),previous=reg?JSON.parse(readFileSync(resolve(read('--regression'),i+'.json'),'utf8')):null;if(reg&&dev)throw Error('regressione e sviluppo incompatibili');if(!dev)throw Error('Fase 5.6 diagnostica: holdout non autorizzato nel protocollo di sviluppo');if(!Number.isInteger(i)||i<0||i>=40)throw Error('network invalido');
  const {rete}=await import(pathToFileURL(resolve(v70,'tests/piani70.mjs'))),{agganci}=await import(pathToFileURL(resolve(v70,'intelligenza70-piani.mjs')));
  // Previous engine is loaded from its own pinned worktree; never substitute
  // the candidate economic resolver into the comparator.
  const source=readFileSync(new URL('../piano72-fase56.mjs',import.meta.url),'utf8'),previousSource=readFileSync(resolve(read('--previous')),'utf8');
  if(SHA(source)!==protocol.sourceHash||SHA(previousSource)!==protocol.previousHash||SHA(readFileSync(resolve(dirname(resolve(read('--previous'))),'economia72.mjs')))!==protocol.previousEconomiaHash||SHA(readFileSync(new URL('../economia72.mjs',import.meta.url)))!==protocol.economiaHash||SHA(readFileSync(new URL('../base72-54.mjs',import.meta.url)))!==protocol.baseHash||SHA(readFileSync(new URL('../plan-base72-55.mjs',import.meta.url)))!==protocol.planHash||SHA(readFileSync(resolve(dirname(resolve(read('--previous'))),'base72-54.mjs')))!==protocol.previousBaseHash)throw Error('Candidato o comparatore diverso dal protocollo congelato');
  {const {piano72:solo}=await import(pathToFileURL(resolve(read('--previous'))));const {creaBase72:creaBasePrecedente}=await import(pathToFileURL(resolve(dirname(resolve(read('--previous'))),'base72-54.mjs')));const R=await rete((reg?72700:dev?protocol.devNetworkBase:protocol.holdoutNetworkBase)+i);freezeTruth(R);R.IA.addestra();const rows=[], js=reg?previous.rows.filter(r=>r.v72.stato==='no_go').map(r=>r.j):dev?[2,7,10,13,16,19]:Array.from({length:25},(_,j)=>j);
    for(const j of js){const row=evaluateCase(scenario(R,i,j,dev,reg),R,agganci,solo,creaBasePrecedente);if(reg&&row.modelInputHash!==previous.rows.find(r=>r.j===j)?.modelInputHash)throw Error('Regressione: fingerprint scenario diverso');rows.push(row);console.log(JSON.stringify({i,j,strato:row.strato,ms:Math.round(row.v72.ms),v72:row.v72.assegnati,hard:row.v72.hard,errors:row.v72.engineErrors,righe:rows.length}));}
    const result={protocol,dev,regression:reg,sourceHash:SHA(source),previousHash:SHA(previousSource),rows};writeFileSync(out+'.tmp',JSON.stringify(result));renameSync(out+'.tmp',out);
  }
}
if(import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main();
