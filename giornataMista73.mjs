/** Fase 11: controlled, synthetic whole-shift review. No assignment, no
 * dispatch, no proof of compliance, no writes. One SCT shuttle and one
 * distinct direct customer trip, with explicit return to the same yard. */
import {dayIndex,dayToDate,parseTime,normalizeTrip,validateTrip,evaluate,DEFAULTS} from './engine.js';
import {valutaNavettaSct73,stimaOrarioPiazzale73} from './navettaSct73.mjs';
import {conCalendarioTerminal73} from './calendarioTerminal73.mjs';
import {conTempiTerminal73} from './tempiTerminal73.mjs';
import {controllaSequenza72} from './disponibilita72.mjs';
import {roles} from './flow.js';
import {isOpen} from './terminals.js';
const txt=x=>typeof x==='string'&&x.trim().length>0;
const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const time=x=>typeof x==='string'&&/^\d{2}:\d{2}$/.test(x)?parseTime(x):null;
const valid=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const stop=(motivo,stato='da_verificare',extra={})=>({stato,motivo,assegna:false,includeNelPiano:false,compensoCents:null,...extra});
const proof=x=>x?.verificato===true&&x.fonte==='fixture sintetica'&&txt(x.riferimento);
const dayOK=d=>dayIndex(d)!=null&&dayToDate(dayIndex(d))===d;
const overlap=(a,b,c,d)=>a<d&&c<b;
const open=(l,a,b)=>{for(let m=a;m<=b;m++){const q=isOpen(l,m);if(q.noData||!q.ok)return false;}return true;};
const gateProof=(p,t,sito,op)=>proof(p)&&p.viaggio===t.id&&p.container===t.container&&p.sito===sito&&p.operazione===op&&p.data===t.data&&time(p.da)!=null&&time(p.a)!=null&&time(p.da)<time(p.a);
const noFit=(motivo,extra)=>stop(motivo,'non_compatibile',extra);
export function valutaGiornataMista73({navetta:r,viaggio:raw,provaCliente:p,ordine,pausa,driver,env,calendario,cfg=DEFAULTS,disponibilita=[],storico=[],impegni=[],fasce}={}){
 try{
 if(r?.modalita!=='simulazione'||!proof(p)||p.modalita!=='simulazione'||p.percorrenzeFonte!=='fixture sintetica'||p.rientroPiazzale!==true||!['navetta_cliente','cliente_navetta'].includes(ordine))return stop('SOLO_SIMULAZIONE_MISTA73');
 if(!raw||!dayOK(r.data)||raw.data!==r.data||raw.autista&&raw.autista!==driver?.id||driver?.id!==r.autista||driver.base!==r.piazzale||calendario?.piazzaleDichiarato!==r.piazzale||r.calendarioPiazzale!=='dichiarato'||!txt(raw.id)||!txt(raw.container)||!txt(raw.cliente)||!txt(raw.uid)||raw.tipo!=='diretto'||!['carico','scarico'].includes(raw.operazione)||raw.servizio==='Lavorato Porto'||raw.esec&&!['da_ritirare','pronto','programmato'].includes(raw.esec)||['porto73','mag64','deposito68','recupero','dh','merged','attesaExtra','ritardoFine','accettazione'].some(k=>raw[k])||raw.via?.length||raw.extra||raw.extras||!txt(p.viaggio)||p.viaggio!==raw.id||p.uid!==raw.uid||p.data!==raw.data||p.container!==raw.container||p.autista!==driver.id||p.piazzale!==r.piazzale)return stop('IDENTITA_CLIENTE73');
 // No reuse/street-turn inference: three different boxes and distinct IDs.
 if([r.id,r.consegna?.id,r.ritiro?.id].includes(raw.id)||[r.consegna?.container,r.ritiro?.container].includes(raw.container))return stop('CONTAINER_O_ID_DUPLICATO73');
 if(!valid(p.servizioMin,1,720)||p.sede!==raw.destinazione||p.cliente!==raw.cliente||p.servizio!==raw.tipo||time(raw.ora)==null||p.appuntamento!==raw.ora)return stop('SERVIZIO_CLIENTE_DA_VERIFICARE73');
 const t=normalizeTrip(raw),rr=roles(t),yard=env.loc[r.piazzale],startDay=dayIndex(r.data)*1440;
 if(env.adj||env.term||!yard||yard.tipo!=='deposito'||yard.citta!=='Napoli'||env.loc[t.destinazione]?.tipo!=='cliente'||new Set([r.piazzale,t.ritiro,t.destinazione,t.riconsegna]).size<3||[t.ritiro,t.destinazione,t.riconsegna].includes(r.piazzale)||t.ritiro===t.destinazione||t.destinazione===t.riconsegna)return stop('PERCORSO_CLIENTE_DA_VERIFICARE73');
 if(!gateProof(p.ritiro,t,t.ritiro,rr.ritiro.op)||p.ritiro.stato!=='rilasciato'||!gateProof(p.riconsegna,t,t.riconsegna,rr.riconsegna.op)||p.riconsegna.stato!=='accettato'||p.ritiro.riferimento===p.riconsegna.riferimento)return stop('PROVE_CLIENTE73');
 // Exact directed matrix; no fallback to reverse or coordinates.
 const pairs=[[r.piazzale,t.ritiro],[t.ritiro,t.destinazione],[t.destinazione,t.riconsegna],[t.riconsegna,r.piazzale]];
 if(pairs.some(([a,b])=>!valid(env.tt?.[a]?.[b],1,720)))return stop('PERCORSO_CLIENTE_DA_VERIFICARE73');
 const c=conCalendarioTerminal73(env,calendario),e=conTempiTerminal73({...c,dwell:()=>({min:p.servizioMin,source:'fixture sintetica esplicita'})},calendario);
 if(validateTrip(t,e).length)return noFit('VIAGGIO_CLIENTE_NON_VALIDO73');
 for(const [id,op] of [[t.ritiro,rr.ritiro.op],[t.riconsegna,rr.riconsegna.op]])if(!valid(e.tempiTerminal73.stima(id,op,t.start)?.minuti,1,720))return stop('TEMPI_GATE_CLIENTE_DA_VERIFICARE73');
 // Appointment is fixed here, zero tolerance. No automatic remuneration
 // for empty cross-port repositioning. No implicit engine-inserted pause.
 const ev=evaluate(driver,[t],e,{...cfg,tolerance:0,navettaValue:0});
 if(!ev.ok)return noFit(ev.code??'CLIENTE_NON_COMPATIBILE73');
 if(ev.duties.length!==1||ev.per.length!==1||ev.seg.some(s=>s.k==='pausa'))return stop('PAUSA_CLIENTE_DA_VERIFICARE73');
 const customer=ev.per[0],pick=ev.seg.find(s=>s.k==='servizio'&&s.a===t.ritiro),ret=ev.seg.findLast(s=>s.k==='servizio'&&s.a===t.riconsegna),dwell=ev.seg.find(s=>s.k==='servizio'&&s.a===t.destinazione);
 if(!pick||!ret||!dwell||pick.from!==customer.begin||ret.to!==customer.end||dwell.to-dwell.from!==p.servizioMin||!open(e.loc[t.destinazione],dwell.from,dwell.to))return noFit('SERVIZIO_CLIENTE_ORARIO73');
 for(const [q,s] of [[p.ritiro,pick],[p.riconsegna,ret]])if(s.from<startDay+time(q.da)||s.to>startDay+time(q.a))return noFit('FINESTRA_CLIENTE73');
 const clientStart=ev.duties[0].start,clientEnd=customer.end+env.tt[t.riconsegna][r.piazzale];
 const nav=valutaNavettaSct73({richiesta:r,driver,env,calendario,cfg,disponibilita,storico,impegni,fasce});
 if(nav.stato!=='compatibile_stima')return stop(nav.motivo,nav.stato,{navetta:nav});
 const nStart=startDay+time(nav.partenza),nEnd=startDay+time(nav.fine),orario=stimaOrarioPiazzale73({data:r.data});
 if(!orario||clientStart<startDay+time(orario.da)||clientEnd>startDay+time(orario.a)||!open(yard,clientStart,clientStart)||!open(yard,clientEnd,clientEnd))return noFit('RIENTRO_PIAZZALE_CLIENTE73');
 const [first,second]=ordine==='navetta_cliente'?[[nStart,nEnd],[clientStart,clientEnd]]:[[clientStart,clientEnd],[nStart,nEnd]];
 if(first[1]>second[0])return noFit('SOVRAPPOSIZIONE_O_RIENTRO73',{navetta:nav});
 // Explicitly requested customer slot in the other band; the confirmed
 // morning shuttle may end at 12:10, but never overlaps the customer.
 const lato=r.fascia==='M'?'P':r.fascia==='P'?'M':null,band=fasce?.[lato];
 if(!lato||!band||time(band.da)==null||time(band.a)==null||clientStart<startDay+time(band.da)||clientEnd>startDay+time(band.a)||ordine==='navetta_cliente'&&r.fascia!=='M'||ordine==='cliente_navetta'&&r.fascia!=='P')return stop('FASCIA_CLIENTE_DA_VERIFICARE73','da_verificare',{navetta:nav});
 const ns=nav.timeline.map(s=>({k:['andata','ritorno'].includes(s.tipo)?'guida-carico':'servizio',from:startDay+time(s.da),to:startDay+time(s.a),blocco:'navetta',label:s.tipo}));
 const cs=[...ev.seg.filter(s=>s.to>s.from).map(s=>({...s,k:s.k==='attesa'?'servizio':s.k,blocco:'cliente',label:s.a??s.k})),{k:'guida-vuoto',from:customer.end,to:clientEnd,a:t.riconsegna,b:r.piazzale,blocco:'cliente',label:'rientro piazzale'}];
 const gap=[];
 if(pausa!=null){
  if(!proof(pausa)||pausa.autista!==driver.id||pausa.data!==r.data||pausa.sito!==r.piazzale||pausa.liberoDaCompiti!==true||time(pausa.da)==null||time(pausa.a)==null)return stop('PAUSA_DA_VERIFICARE73');
  const a=startDay+time(pausa.da),b=startDay+time(pausa.a);
  if(a<first[1]||b>second[0]||b-a<cfg.breakMin||!open(yard,a,b))return noFit('PAUSA_NON_COMPATIBILE73');
  if(a>first[1])gap.push({k:'servizio',from:first[1],to:a,blocco:'raccordo',label:'attesa non qualificata'});
  gap.push({k:'pausa',from:a,to:b,blocco:'raccordo',label:'pausa esplicita (simulazione)'});
  if(b<second[0])gap.push({k:'servizio',from:b,to:second[0],blocco:'raccordo',label:'attesa non qualificata'});
 }else if(first[1]<second[0])gap.push({k:'servizio',from:first[1],to:second[0],blocco:'raccordo',label:'attesa non qualificata'});
 const seg=[...ns,...cs,...gap].sort((a,b)=>a.from-b.from||a.to-b.to),inizio=first[0],fine=second[1];
 if(!seg.length||seg[0].from!==inizio||seg.at(-1).to!==fine||seg.some((s,i)=>s.to<=s.from||i>0&&seg[i-1].to!==s.from))return stop('SEQUENZA_NON_CONTIGUA73');
 if(!Array.isArray(impegni)||impegni.some(x=>!txt(x.autista)||!dayOK(x.data)||time(x.da)==null||time(x.a)==null||time(x.da)>=time(x.a)||x.verificato!==true))return stop('IMPEGNI_DA_VERIFICARE73');
 if(impegni.some(x=>x.autista===driver.id&&x.data===r.data&&overlap(inizio,fine,startDay+time(x.da),startDay+time(x.a))))return noFit('SOVRAPPOSIZIONE_IMPEGNI73');
 let guida=0,continua=0,lavoro=0,pause=0;
 for(const s of seg){const m=s.to-s.from;if(s.k.startsWith('guida-')){
  if(cfg.divieti?.some(v=>v.data===r.data&&(time(v.da)==null||time(v.a)==null||overlap(s.from,s.to,startDay+time(v.da),startDay+time(v.a)))))return noFit('DIVIETO_CIRCOLAZIONE73');
  guida+=m;continua+=m;lavoro+=m;if(continua>cfg.breakAfter)return noFit('GUIDA_CONTINUA_TURNO73');
 }else if(s.k==='pausa'){pause+=m;continua=0;}else lavoro+=m;}
 // Conservative mixed-shift proof: waiting is never a certified rest.
 if(pause<cfg.breakMin)return stop('PAUSA_TURNO_DA_VERIFICARE73');
 // Conserve legal engine bounds; unknown historical time remains warning.
 const check=controllaSequenza72(driver,{ok:true,duties:[{start:inizio,end:fine}],seg},{cfg,disponibilita,storico});
 if(!check.fattibile)return noFit(check.blocchi[0]?.codice??'ORE_NON_COMPATIBILI73');
 const tariffa=p.tariffa,tariffaOk=proof(tariffa)&&tariffa.viaggio===t.id&&tariffa.uid===t.uid&&tariffa.cliente===t.cliente&&tariffa.sede===t.destinazione&&tariffa.servizio===t.tipo&&tariffa.data===t.data&&valid(tariffa.cents,0,10000000)&&Number.isFinite(t.valore)&&Math.round(t.valore*100)===tariffa.cents;
 const transfer=tariffaOk?tariffa.cents:null,quota=nav.compensoCents;
 const total=transfer==null||quota==null?null:transfer+quota;
 return {stato:'compatibile_stima',motivo:null,assegna:false,includeNelPiano:false,ordine,autista:driver.id,data:r.data,navetta:nav,viaggio:t.id,cliente:t.cliente,inizio:hm(inizio-startDay),fine:hm(fine-startDay),guidaMin:guida,lavoroMin:lavoro,pausaMin:pause,impegnoMin:fine-inizio,vuotoMin:ev.empty+env.tt[t.riconsegna][r.piazzale],compensoNavettaCents:quota,trasfertaCents:transfer,compensoCents:total,quotaDaVerificare:total==null,extraSabatoDaVerificare:new Date(r.data+'T00:00:00Z').getUTCDay()===6,oreDaVerificare:true,avvisi:check.avvisi.map(x=>x.codice),timeline:seg.map(s=>({...s,da:hm(s.from-startDay),aOra:hm(s.to-startDay),minuti:s.to-s.from}))};
 }catch{return stop('DATI_MISTA_NON_VALIDI73');}
}
