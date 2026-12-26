/** Fase 10.3: controprova isolata per una navetta andata/ritorno SCT.
 * Non è un nuovo tipo viaggio, non crea booking e non assegna autisti.
 * Tutti i riferimenti e i tempi esterni al blocco SCT sono fixture esplicite.
 * Il tempo interno di ciascuna operazione resta deliberatamente ignoto. */
import {dayIndex,dayToDate,parseTime,DEFAULTS} from './engine.js';
import {conCalendarioTerminal73} from './calendarioTerminal73.mjs';
import {stimaVisitaSct73} from './tempiTerminal73.mjs';
import {controllaSequenza72} from './disponibilita72.mjs';
import {isOpen,festivi} from './terminals.js';
const txt=x=>typeof x==='string'&&x.trim().length>0;
const time=x=>typeof x==='string'&&/^\d{2}:\d{2}$/.test(x)?parseTime(x):null;
const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const dur=x=>Number.isSafeInteger(x)&&x>0&&x<=720;
const fail=(motivo,extra={})=>({stato:'non_compatibile',motivo,assegna:false,compensoCents:null,...extra});
const unknown=(motivo,extra={})=>({stato:'da_verificare',motivo,assegna:false,compensoCents:null,...extra});
const validMov=(m,ops)=>m&&txt(m.id)&&txt(m.container)&&ops.includes(m.operazione)&&txt(m.compagnia)&&txt(m.formato)&&txt(m.riferimento)&&m.verificato===true&&m.fonte==='fixture sintetica'&&time(m.apertura)!=null&&time(m.cutoff)!=null&&time(m.apertura)<=time(m.cutoff);
const interval=(loc,a,b)=>{for(let m=a;m<=b;m++){const v=isOpen(loc,m);if(v.noData||!v.ok)return false;}return true;};
const overlap=(a,b,x,y)=>a<y&&x<b;
/** Only the operator's declared city-to-city corridor average, not a
 * verified door-to-door truck route or a measured percentile. No historical
 * November replay. A separate +25% stress is purely synthetic. */
export const PERCORRENZA_NAPOLI_SALERNO73=Object.freeze({fonte:'dichiarazione operatore',dal:'2026-12-25',andataMin:60,ritornoMin:60,osservazioniMisurate:0});
export function stimaPercorrenzaNavettaSct73({data,corridoio,profilo='dichiarato'}={}){
 const d=dayIndex(data);if(d==null||dayToDate(d)!==data||data<PERCORRENZA_NAPOLI_SALERNO73.dal||corridoio!=='napoli_salerno'||!['dichiarato','stress25'].includes(profilo))return null;
 const n=profilo==='stress25'?75:60;
 return {andataMin:n,ritornoMin:n,profilo,fonte:profilo==='stress25'?'stress sintetico +25%':'dichiarazione operatore',stimaDaVerificarePercorsoPuntuale:true};
}

/** Declared handling times in the Naples yard. Waiting and yard opening
 * were not confirmed. Stress adds a hypothetical queue, not a measured mean. */
export const TEMPI_PIAZZALE73=Object.freeze({fonte:'dichiarazione operatore',dal:'2026-12-25',caricoMin:5,scaricoMin:5,attesaConfermata:false,osservazioniMisurate:0});
export function stimaPiazzaleNavetta73({data,citta,profilo='dichiarato'}={}){
 const d=dayIndex(data);if(d==null||dayToDate(d)!==data||data<TEMPI_PIAZZALE73.dal||citta!=='Napoli'||!['dichiarato','attesa10'].includes(profilo))return null;
 const attesa=profilo==='attesa10'?10:0;
 return {caricoMin:5,scaricoMin:5,attesaAggiuntivaIpotesiMin:attesa,preparazioneMin:5+attesa,consegnaMin:5+attesa,attesaConfermata:false,profilo,fonte:profilo==='attesa10'?'stress sintetico: 10 min attesa per movimento':'dichiarazione operatore'};
}

/** Ordinary hours for the specifically mapped Naples yard; not for other depots.
 * Sunday, holidays, exceptions and any earlier historical dates are unconfirmed. */
export const ORARI_PIAZZALE73=Object.freeze({fonte:'dichiarazione operatore',dal:'2026-12-25',feriali:Object.freeze([420,1080]),sabato:Object.freeze([420,780])});
export function stimaOrarioPiazzale73({data}={}){
 const d=dayIndex(data);if(d==null||dayToDate(d)!==data||data<ORARI_PIAZZALE73.dal||festivi(Number(data.slice(0,4)))[data])return null;
 const dow=new Date(data+'T00:00:00Z').getUTCDay();if(dow===0)return null;
 const [da,a]=dow===6?ORARI_PIAZZALE73.sabato:ORARI_PIAZZALE73.feriali;
 return {da:hm(da),a:hm(a),fonte:ORARI_PIAZZALE73.fonte,ordinario:true};
}

export function valutaNavettaSct73({richiesta:r,driver,env,calendario,cfg=DEFAULTS,disponibilita=[],storico=[],impegni=[],fasce}={}){
 if(r?.modalita!=='simulazione')return unknown('SOLO_SIMULAZIONE73');
 const day=dayIndex(r.data),partenza=time(r.partenza),a=r.consegna,b=r.ritiro;
 if(day==null||dayToDate(day)!==r.data||partenza==null||!txt(r.id)||r.stessaVisita!==true||!txt(r.autista)||driver?.id!==r.autista||!txt(r.piazzale)||!txt(r.terminal)||r.piazzale===r.terminal)return unknown('DATI_NAVETTA73');
 if(!validMov(a,['scarico_pieno','scarico_vuoto'])||!validMov(b,['ritiro_pieno','ritiro_vuoto'])||a.stato!=='accettato'||b.stato!=='rilasciato'||a.id===b.id||a.container===b.container||a.data!==r.data||b.data!==r.data||a.terminal!==r.terminal||b.terminal!==r.terminal)return unknown('PROVE_MOVIMENTI_DISTINTE73');
 if(!Array.isArray(driver.formati)||!Array.isArray(driver.compagnie)||![a,b].every(m=>driver.formati.includes(m.formato)&&driver.compagnie.includes(m.compagnia)))return fail('COMPATIBILITA_AUTISTA73');
 if(!Array.isArray(calendario?.associazioni)||!Array.isArray(calendario?.magazzini)||!calendario.magazzini.includes(r.piazzale)||!calendario.associazioni.some(x=>x.id===r.terminal&&x.calendario==='sct'))return unknown('IDENTITA_SCT73');
 let e;try{e=conCalendarioTerminal73(env,calendario);}catch{return unknown('IDENTITA_SCT73');}
 const terminal=env.loc[r.terminal],yard=env.loc[r.piazzale];
 for(const m of [a,b]){const carrier=env.carr?.[m.compagnia],op=m.operazione;if(terminal.compagnie?.length&&!terminal.compagnie.includes(m.compagnia)||terminal.formati?.length&&!terminal.formati.includes(m.formato)||terminal.operazioni?.length&&!terminal.operazioni.includes(op)||yard.formati?.length&&!yard.formati.includes(m.formato)||carrier?.formati?.length&&!carrier.formati.includes(m.formato)||op.startsWith('ritiro')&&carrier?.ritiro?.length&&!carrier.ritiro.includes(r.terminal)||op.startsWith('scarico')&&carrier?.riconsegna?.length&&!carrier.riconsegna.includes(r.terminal))return fail('COMPATIBILITA_TERMINAL73');}
 const profilo=r.profiloPercorrenza??'fixture';
 const percorso=profilo==='fixture'?null:stimaPercorrenzaNavettaSct73({data:r.data,corridoio:r.corridoio,profilo});
 if(profilo!=='fixture'&&(!percorso||yard.citta!=='Napoli'))return unknown('CORRIDOIO_DA_VERIFICARE73');
 const profiloPiazzale=r.profiloPiazzale??'fixture',sito=profiloPiazzale==='fixture'?null:stimaPiazzaleNavetta73({data:r.data,citta:yard.citta,profilo:profiloPiazzale});
 if(profiloPiazzale!=='fixture'&&(!sito||yard.tipo!=='deposito'))return unknown('PIAZZALE_DA_VERIFICARE73');
 const calPiazzale=r.calendarioPiazzale??'fixture';
 if(!['fixture','dichiarato'].includes(calPiazzale))return unknown('IDENTITA_PIAZZALE73');
 if(calPiazzale==='dichiarato'&&(calendario.piazzaleDichiarato!==r.piazzale||yard.tipo!=='deposito'||yard.citta!=='Napoli'))return unknown('IDENTITA_PIAZZALE73');
 const orario=calPiazzale==='dichiarato'?stimaOrarioPiazzale73({data:r.data}):null;
 if(calPiazzale==='dichiarato'&&!orario)return unknown('CALENDARIO_PIAZZALE_DA_VERIFICARE73');
 const andata=percorso?.andataMin??env.tt?.[r.piazzale]?.[r.terminal],ritorno=percorso?.ritornoMin??env.tt?.[r.terminal]?.[r.piazzale],prep=sito?.preparazioneMin??r.preparazioneMin,scar=sito?.consegnaMin??r.consegnaPiazzaleMin;
 if(![andata,ritorno,prep,scar].every(dur)||r.fontePercorsi!=='fixture sintetica')return unknown('PERCORSI_O_PIAZZALE73');
 // No implicit driving rest: wait-inclusive terminal dwell counts as work.
 if(andata+ritorno>cfg.breakAfter)return fail('GUIDA_CONTINUA73');
 const ingresso=partenza+prep+andata,uscita=ingresso+180,fine=uscita+ritorno+scar;
 if(fine>1440)return fail('OLTRE_GIORNATA73');
 const stima=stimaVisitaSct73({data:r.data,ingresso:hm(ingresso),consegna:a.operazione,ritiro:b.operazione,stessaVisita:true});
 const timeline=[{tipo:'preparazione',da:hm(partenza),a:hm(partenza+prep),minuti:prep},{tipo:'andata',da:hm(partenza+prep),a:hm(ingresso),minuti:andata},{tipo:'visita_sct',da:hm(ingresso),a:hm(uscita),minuti:180},{tipo:'ritorno',da:hm(uscita),a:hm(uscita+ritorno),minuti:ritorno},{tipo:'consegna_piazzale',da:hm(uscita+ritorno),a:hm(fine),minuti:scar}];
 const info={timeline,partenza:hm(partenza),ingresso:hm(ingresso),uscita:hm(uscita),fine:hm(fine),minutiSct:180,intermedio:null,attesaInclusa:true,guidaMin:andata+ritorno,impegnoMin:fine-partenza,...(percorso?{percorrenza:percorso}:{}),...(sito?{piazzale:sito}:{}),...(orario?{orarioPiazzale:orario}:{})};
 if(stima.stato!=='compatibile_orario_ordinario')return (stima.stato==='fuori_orario'?fail:unknown)('ORARIO_SCT73',info);
 // Whole gate interval covered by both windows: conservative since individual completion times are unknown.
 if([a,b].some(m=>ingresso<time(m.apertura)||uscita>time(m.cutoff)))return fail('FINESTRA_MOVIMENTI73',info);
 const base=day*1440;
 if(orario&&(partenza<time(orario.da)||partenza+prep>time(orario.a)||uscita+ritorno<time(orario.da)||fine>time(orario.a)))return fail('CALENDARIO_PIAZZALE_FUORI_ORARIO73',info);
 for(const m of [a,b]){const v=e.calendarioTerminal73.check(r.terminal,m.operazione,base+ingresso,base+uscita,m);if(v)return fail(v.code,info);}
 if(!interval(env.loc[r.piazzale],base+partenza,base+partenza+prep)||!interval(env.loc[r.piazzale],base+uscita+ritorno,base+fine))return unknown('ORARIO_PIAZZALE73',info);
 if(!Array.isArray(impegni)||impegni.some(x=>!txt(x.autista)||dayIndex(x.data)==null||time(x.da)==null||time(x.a)==null||time(x.da)>=time(x.a)||x.verificato!==true))return unknown('IMPEGNI_DA_VERIFICARE73',info);
 if(impegni.some(x=>x.autista===driver.id&&x.data===r.data&&overlap(partenza,fine,time(x.da),time(x.a))))return fail('SOVRAPPOSIZIONE_IMPEGNI73',info);
 if(cfg.divieti?.some(x=>x.data===r.data&&((time(x.da)==null||time(x.a)==null)||overlap(partenza+prep,ingresso,time(x.da),time(x.a))||overlap(uscita,uscita+ritorno,time(x.da),time(x.a)))))return fail('DIVIETO_CIRCOLAZIONE73',info);
 const seg=timeline.map(x=>({k:['andata','ritorno'].includes(x.tipo)?'guida-carico':'servizio',from:base+time(x.da),to:base+(x.a==='24:00'?1440:time(x.a))}));
 let h;try{h=controllaSequenza72(driver,{ok:true,duties:[{start:base+partenza,end:base+fine}],seg},{cfg,disponibilita,storico});}catch{return unknown('ORE_DA_VERIFICARE73',info);}
 if(!h.fattibile)return fail(h.blocchi[0]?.codice??'ORE_NON_COMPATIBILI73',info);
 const f=fasce?.[r.fascia],da=time(f?.da),to=time(f?.a);
 const quotaOrdinaria=['M','P'].includes(r.fascia)&&da!=null&&to!=null&&da<to&&partenza>=da&&fine<=to;
 // Operator explicitly confirmed the 07:00–12:10 morning shuttle as €15.
 // Scope is that exact compatible nominal, mapped Naples–SCT itinerary:
 // no universal ten-minute grace, retroactive changes or automatic second band.
 const quotaMattinaConfermata=r.quotaMattinaSct==='confermata'&&r.fascia==='M'&&da!=null&&to!=null&&da<to&&da<=420&&to===720&&partenza===420&&fine===730&&orario?.da==='07:00'&&profilo==='dichiarato'&&profiloPiazzale==='dichiarato'&&a.operazione==='scarico_pieno'&&b.operazione==='ritiro_vuoto';
 const quota=quotaOrdinaria||quotaMattinaConfermata;
 return {stato:'compatibile_stima',motivo:null,assegna:false,compensoCents:quota?1500:null,fascia:quota?r.fascia:null,quotaDaVerificare:!quota,...(quotaMattinaConfermata?{quotaFonte:'conferma operatore 2026-12-25, navetta 07:00–12:10'}:{}),extraSabatoDaVerificare:new Date(r.data+'T00:00:00Z').getUTCDay()===6,oreDaVerificare:true,avvisi:h.avvisi.map(x=>x.codice),...info};
}
/** Only explicit alternatives. Never move a fixed appointment. No writes. */
export function scegliNavettaSct73(input){
 const r=input?.richiesta,originale=valutaNavettaSct73(input);if(originale.stato==='compatibile_stima'||r?.flessibile!==true)return {originale,proposta:originale,spostata:false};
 if(!Array.isArray(r.alternative)||r.alternative.length>6||r.alternative.some(x=>time(x)==null))return {originale,proposta:originale,spostata:false};
 const options=[...new Set(r.alternative)].filter(x=>x!==r.partenza).sort((a,b)=>Math.abs(time(a)-time(r.partenza))-Math.abs(time(b)-time(r.partenza))||time(a)-time(b));
 for(const partenza of options){const p=valutaNavettaSct73({...input,richiesta:{...r,partenza}});if(p.stato==='compatibile_stima'&&p.compensoCents!=null)return {originale,proposta:p,spostata:true};}
 return {originale,proposta:originale,spostata:false};
}
/** Fixed base allowance per band. Only successfully reviewed simulation rows.
 * Do not interpret one overlapping operation as a second band or an actual payment. */
export function quoteNavetteSct73(rows){
 const keys=new Set(),ids=new Set(),movimenti=new Set(),containers=new Set(),byDriver=new Map();let ignote=0;
 for(const {richiesta:r,esito:e} of rows){
  if(e?.stato!=='compatibile_stima')continue;
  const k=[r.autista,r.data].join('|'),prev=byDriver.get(k)??[],s=time(e.partenza),t=e.fine==='24:00'?1440:time(e.fine);
  const c=[r.consegna.container,r.ritiro.container].map(x=>r.data+'|'+x),m=[r.consegna.id,r.ritiro.id];
  if(ids.has(r.id)||m.some(x=>movimenti.has(x))||c.some(x=>containers.has(x))||prev.some(([a,b])=>overlap(s,t,a,b)))return {ok:false,compensoCents:null,stato:'conflitto_proposte'};
  ids.add(r.id);m.forEach(x=>movimenti.add(x));c.forEach(x=>containers.add(x));prev.push([s,t]);byDriver.set(k,prev);
  if(e.compensoCents===1500&&['M','P'].includes(e.fascia))keys.add(k+'|'+e.fascia);else ignote++;
 }
 return {ok:true,compensoCents:keys.size*1500,fasce:keys.size,quoteDaVerificare:ignote,totaleCompleto:ignote===0,assegna:false};
}
