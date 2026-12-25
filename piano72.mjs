/** V7.2 Fase 4 - orchestratore di proposte offline. Non approva, non salva,
 * non importa cloud. Un fallback è restituito solo dopo convalida effettiva. */
import { normalizeTrip, dayIndex, dayToDate, legalSummary, planTrips, legs } from './engine.js';
import { vincoliSemirimorchio, completaPiano, alla, haSemirimorchio, sganciaAggancia } from './autisti.js';
import { suggerisci, firma } from './assign53.mjs';
import { creaBase72 } from './base72-54.mjs';
import { valutaDisponibilita72, giornateUtili72, giornataDisponibile } from './disponibilita72.mjs';
import { candidatiRotazioni, abbinaRotazioni, riconosciRotazioni72, attesaRotazione72 } from './rotazioni72.mjs';
import { calcolaEconomia72, creaValutatoreEconomia72, navetteDaPiano72, fabbisogno72, raggiungibilita72 } from './economia72.mjs';
import { vincoloExtra62 } from './preferenza62.mjs';
import { configuraRischio63, valutaRischio63, miglioraRischio63 } from './rischio63.mjs';
import { creaOrdinatore64, confrontaRischio64 } from './rischio64.mjs';
import { configuraCapacita73,candidatiCapacita73,ordinaCapacita73,guardiaCapacita73 } from './capacita73.mjs';
import { configuraPosizionamenti73, candidatiPosizionamento73, metriVuoto73, rischioPosizionamenti73, saldoUguale73 } from './posizionamenti73.mjs';
import { configuraPorto73,candidatoPorto73,esclusioniPorto73,analizzaPorto73,guardiaPorto73,ritiroLP73,dipendenzeRitiroPorto73 } from './porto73.mjs';
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const order=(a,b)=>a.start-b.start||String(a.id).localeCompare(String(b.id))||cmp(a.id,b.id);
const prior={alta:0,normale:1,bassa:2};
const lookup=(o,id)=>o instanceof Map?o.get(id):Object.hasOwn(o??{},id)?o[id]:undefined;
const ids=(xs,n)=>{const m=new Map();for(const x of xs){if(typeof x?.id!=='string'||!x.id.trim()||m.has(x.id))throw Error(n+': ID mancante o duplicato');m.set(x.id,x);}return m;};
const fuori=t=>t.annullato===true||t.eliminato===true||!!t.esec&&!['da_ritirare','pronto','attesa_disp','da_verificare','programmato'].includes(t.esec);
const meta=r=>r?.verificato===true&&typeof r.fonte==='string'&&r.fonte.trim()&&typeof r.rilevatoIl==='string'&&Number.isFinite(Date.parse(r.rilevatoIl));
const validDate=d=>dayIndex(d)!=null&&dayToDate(dayIndex(d))===d;
const chiave=r=>JSON.stringify([r.sgancio,r.aggancio]);
const stesso=(a,b)=>Math.abs(a-b)<1e-8;
const budgetError=Symbol('tempo esaurito');

/** Percorso V7.1 della funzione Suggerisci, non il motore da solo.
 * Preblocchi del semirimorchio usati solo nel piano base; non sono approvazioni.
 * Se l'app ha già prodotto il proprio piano, passarlo direttamente a piano72. */
export function creaBase71({trips,drivers,env,cfg,oggi,confermati={},sost,tuttiViaggi=[],avanzato=true,esclusioniOperative=[]}){
  const T=structuredClone(trips),D=structuredClone(drivers),opts=Object.fromEntries(confermati instanceof Map?confermati:Object.entries(confermati));
  const blocked=ids(esclusioniOperative,'esclusioni operative');
  const vin=vincoliSemirimorchio(T.filter(t=>!blocked.has(t.id)),D,env,cfg,opts,sost);vin.esclusi.push(...blocked.values());
  const p=avanzato?suggerisci({trips:vin.trips,drivers:D,env,cfg,assign:{},locks:vin.locks,oggi,tuttiViaggi:structuredClone(tuttiViaggi)}).plan:planTrips(vin.trips,D,env,cfg,{locks:vin.locks});
  return completaPiano(p,vin);
}

/** Statistiche di confronto: ritardo previsto del ritiro, non puntualità reale.
 * Equità non stimata se una tariffa non è nota. I giorni assenti non entrano
 * nel denominatore; quelli ignoti sono separati (denominatore potenziale). */
function metriche(p,eco,drivers,available,rotazioni){
  const owners=new Map(p.byDriver.flatMap(g=>g.trips.map(t=>[t.id,g.driver.id]))),fisiche=rotazioni.filter(r=>r.fisica!==false&&owners.has(r.sgancio)&&owners.get(r.sgancio)===owners.get(r.aggancio));
  const counts=p.byDriver.flatMap(g=>g.ev.per.map(x=>Math.max(0,x.begin-x.start)));
  const by=new Map(drivers.map(d=>[d.id,0]));for(const r of eco.righe.filter(r=>!r.completato)){if(r.nettoCents==null)by.set(r.autista,null);else if(by.get(r.autista)!=null)by.set(r.autista,by.get(r.autista)+r.nettoCents);}
  const rates=available.map(d=>by.get(d.id)==null?null:by.get(d.id)/d.giorni.utiliPotenziali);
  const all=rates.every(x=>x!=null),mean=all&&rates.length?rates.reduce((a,b)=>a+b,0)/rates.length:null;
  return {assegnati:counts.length,nonAssegnati:p.unassigned.length,ritardi:counts.filter(x=>x>0).length,minutiRitardo:counts.reduce((a,b)=>a+b,0),vuotoMin:p.byDriver.reduce((n,g)=>n+g.ev.empty,0),attesaMin:p.byDriver.reduce((n,g)=>n+g.ev.wait,0),rotazioniProposte:fisiche.filter(r=>r.stato==='da_programmare'||r.stato==='confermata').length,rotazioniInAttesa:fisiche.filter(r=>r.stato==='in_attesa_cliente').length,legamiEconomiciAutistiDiversi:rotazioni.filter(r=>r.legameEconomico&&r.coerente&&owners.has(r.sgancio)&&owners.has(r.aggancio)&&owners.get(r.sgancio)!==owners.get(r.aggancio)).length,legamiEconomiciDaVerificare:rotazioni.filter(r=>r.legameEconomico&&r.stato==='da_verificare').length,nettoCents:eco.programmatoCents,trasferteLordeCents:eco.lordoTrasferteBozzeCents,trasferteNetteCents:eco.nettoTrasferteBozzeCents,dispersioneCents:mean==null?null:Math.sqrt(rates.reduce((n,x)=>n+(x-mean)**2,0)/rates.length),minimoGiornoCents:all&&rates.length?Math.min(...rates):null,autistiConGiorniPotenziali:available.length};
}

/** Preferenza lessicografica, non vincolo di legge o obiettivo di pagamento.
 * Guardrail prudente: nessun peggioramento del netto noto, minimo o dispersione
 * rispetto al piano convalidato; eventuale trade-off è riportato separatamente. */
// A partial subtotal never becomes a total: unknown rows and their owners stay
// bit-for-bit unchanged. Only drivers with a completely known balance may
// exchange known components; the overall economic report remains null.
function bilancio(c,available){
  const per=new Map(available.map(d=>[d.id,{id:d.id,giorni:d.giorni.utiliPotenziali,known:0,unknown:false}]));
  const ignote=[];
  for(const r of c.economia.righe.filter(r=>!r.completato)){
    const x=per.get(r.autista);
    if(r.nettoCents==null){ignote.push(r);if(x)x.unknown=true;}else if(x)x.known+=r.nettoCents;
  }
  for(const x of per.values())x.media=x.unknown?null:x.known/x.giorni;
  const known=[...per.values()].filter(x=>!x.unknown),medie=known.map(x=>x.media),mean=medie.length?medie.reduce((a,b)=>a+b,0)/medie.length:null;
  return {per,ignote:JSON.stringify(ignote),anomalie:JSON.stringify(c.economia.anomalie),
    subtotal:c.economia.programmatoNotoCents,minimo:medie.length?Math.min(...medie):null,
    dispersione:mean==null?null:Math.sqrt(medie.reduce((n,x)=>n+(x-mean)**2,0)/medie.length),noti:known.length};
}
function parziale(c,b,base,available){
  if([c,b,base].some(q=>q.economia.anomalie.length))return null;
  const X=bilancio(c,available),Y=bilancio(b,available),Z=bilancio(base,available);
  if(X.noti<2||X.ignote!==Y.ignote||X.ignote!==Z.ignote||X.subtotal<Y.subtotal||X.subtotal<Z.subtotal)return null;
  // Even known increments on an unknown driver's account cannot be scored
  // as equity: we require that driver's known subtotal to remain identical.
  if([...X.per].some(([id,x])=>x.unknown&&(x.known!==Y.per.get(id)?.known||x.known!==Z.per.get(id)?.known)))return null;
  if(X.dispersione>Z.dispersione+1e-8||X.minimo<Z.minimo-1e-8)return null;
  return {X,Y,Z};
}
function gatePreferenza(c,b,base,maxVuoto,available){
  const x=c.metriche,y=b.metriche,z=base.metriche;
  if(x.assegnati<y.assegnati||x.ritardi>y.ritardi||x.minutiRitardo>y.minutiRitardo||x.vuotoMin>z.vuotoMin+maxVuoto||x.rotazioniProposte<y.rotazioniProposte)return null;
  if(x.nettoCents!=null&&(y.nettoCents!=null&&x.nettoCents<y.nettoCents||z.nettoCents!=null&&x.nettoCents<z.nettoCents))return null;
  if(x.assegnati>y.assegnati&&(x.nettoCents==null||y.nettoCents==null||z.nettoCents==null))return {logistico:true};
  if(x.nettoCents==null||y.nettoCents==null||z.nettoCents==null){const p=parziale(c,b,base,available);return p?{parziale:p}:null;}
  if(x.dispersioneCents==null||z.dispersioneCents==null||x.dispersioneCents>z.dispersioneCents+1e-8||x.minimoGiornoCents<z.minimoGiornoCents-1e-8)return null;
  return {completo:true};
}
function migliore(c,b,gate,completa){
  const x=c.metriche,y=b.metriche;
  if(gate.logistico)return true;
  if(x.assegnati!==y.assegnati)return x.assegnati>y.assegnati;
  if(x.rotazioniProposte!==y.rotazioniProposte)return x.rotazioniProposte>y.rotazioniProposte;
  // In an equity-only move, never trade a reduced floor for a more even
  // average (or vice versa). Configured pressure breaks ties, not this floor.
  const [minA,minB,dispA,dispB,netA,netB]=gate.parziale?
    [gate.parziale.X.minimo,gate.parziale.Y.minimo,gate.parziale.X.dispersione,gate.parziale.Y.dispersione,gate.parziale.X.subtotal,gate.parziale.Y.subtotal]:
    [x.minimoGiornoCents,y.minimoGiornoCents,x.dispersioneCents,y.dispersioneCents,x.nettoCents,y.nettoCents];
  if(minA<minB-1e-8||dispA>dispB+1e-8)return false;
  if(!stesso(minA,minB)||!stesso(dispA,dispB))return true;
  completa(c);completa(b);if(c.pressioneCents!=null&&b.pressioneCents!=null&&c.pressioneCents!==b.pressioneCents)return c.pressioneCents<b.pressioneCents;
  if(netA!==netB)return netA>netB;
  return x.vuotoMin<y.vuotoMin||(x.vuotoMin===y.vuotoMin&&x.attesaMin<y.attesaMin);
}

export function piano72(input){
  const {trips,drivers,env:envOriginale,cfg:cfgOriginale,oggi,confermati={},economia={},statoNumero={},tempoMs=5000,maxTentativi=250,maxVuotoAggiuntivoMin=0,maxTempoRiparazioneMs=5000}=input;
  const now=()=>performance.now(),inizio=now(),profiloRischio63=configuraRischio63(input.scenariRischio63);
  const posConfig=configuraPosizionamenti73(input.posizionamenti73),portoConfig=configuraPorto73(economia.porto73),env=portoConfig?.regimeCompleto?{...envOriginale,porto73Attivo:true}:envOriginale;
  const cfg=portoConfig?.navettaInclusaFascia?{...cfgOriginale,navettaValue:0}:cfgOriginale,capConfig=configuraCapacita73(input.capacita73,posConfig,portoConfig);
  if(!validDate(oggi)||!Number.isFinite(tempoMs)||tempoMs<0||!Number.isSafeInteger(maxTentativi)||maxTentativi<0||!Number.isFinite(maxVuotoAggiuntivoMin)||maxVuotoAggiuntivoMin<0||!Number.isFinite(maxTempoRiparazioneMs)||maxTempoRiparazioneMs<0)throw Error('Parametri ricerca non validi');
  ids(trips,'viaggi');const D=ids(drivers,'autisti');
  const nonRiprogrammati=trips.filter(t=>fuori(t)||validDate(t.data)&&t.data<oggi).map(t=>({id:t.id,stato:t.esec??'passato',autista:t.autista??null}));
  const esclusi=new Set(nonRiprogrammati.map(t=>t.id)),T=trips.filter(t=>!esclusi.has(t.id)).map(normalizeTrip).sort(order),by=ids(T,'richieste');
  const date=[...new Set(T.map(t=>t.data).filter(validDate))].sort();
  const viaggiEseguiti= [...trips.filter(t=>['completato','in_viaggio','sganciato','pronto_agganciare','da_riconsegnare'].includes(t.esec)),...(input.viaggiEseguiti??[])];
  // Eventi ripetuti vengono deduplicati nel modulo storico; evitare di
  // importare o ripianificare viaggi effettivi dal modulo di produzione.
  const opts={...input,env,cfg,viaggiEseguiti,statoNumero};
  const available=drivers.map(d=>({id:d.id,giorni:giornateUtili72(d,date,opts)})).filter(d=>d.giorni.utiliPotenziali>0);
  const operativi=ids(input.esclusioniOperative??[],'esclusioni operative');
  if(portoConfig)for(const e of esclusioniPorto73(T,portoConfig))if(!operativi.has(e.id))operativi.set(e.id,e);

  const locks=new Map(),fixedTime=new Map();
  const fail=(motivo,detail)=>({ok:false,stato:'no_go',motivo,dettaglio:detail??null,piano:null,nonRiprogrammati,richieste:T.map(t=>t.id),daVerificare:true,bozza:true});
  for(const t of T){const l=lookup(confermati,t.id);if(t.approvato===true&&!(l??t.autista))return fail('BLOCCO_SENZA_AUTISTA',t.id);if(l!=null&&t.approvato===true&&t.autista&&t.autista!==l)return fail('BLOCCO_INCOERENTE',t.id);if(l!=null||t.approvato===true){const owner=l??t.autista;if(!D.has(owner))return fail('AUTISTA_BLOCCATO_MANCANTE',t.id);locks.set(t.id,owner);}}
  const note=economia.rotazioniNote??[],notedIds=new Set(),notePerTrip=new Map();
  if(portoConfig&&note.some(n=>[n.sgancio,n.aggancio].some(id=>candidatoPorto73(by.get(id)))))return fail('ROTAZIONE_PORTO_INCOERENTE73');
  const norm=x=>String(x??'').normalize('NFC').trim().replace(/\s+/gu,' ').toUpperCase();
  for(const r of note){const a=by.get(r.sgancio),b=by.get(r.aggancio);if(!meta(r)||!a||!b||r.sgancio===r.aggancio||notedIds.has(r.sgancio)||notedIds.has(r.aggancio)||a.dh||b.dh||a.merged||b.merged||a.tipo!=='sgancio'||a.recupero||b.tipo!=='diretto'||!b.recupero||!norm(a.cliente)||norm(a.cliente)!==norm(b.cliente)||!a.destinazione||a.destinazione!==b.ritiro||a.data!==b.data||a.start==null||b.start==null||a.start>=b.start)return fail('ROTAZIONE_NOTA_INCOERENTE');notedIds.add(r.sgancio);notedIds.add(r.aggancio);notePerTrip.set(r.sgancio,r);notePerTrip.set(r.aggancio,r);}
  // Un legame verificato attesta l'associazione cliente, non autorizza né
  // congela un autista. Le eventuali dipendenze operative sono distinte.
  const legame=(gs,n)=>{const a=gs.find(g=>g.trips.some(t=>t.id===n.sgancio)),b=gs.find(g=>g.trips.some(t=>t.id===n.aggancio)),s=a?.ev.per.find(p=>p.id===n.sgancio),h=b?.ev.per.find(p=>p.id===n.aggancio);const fisica=!!(s&&h&&a.driver.id===b.driver.id&&attesaRotazione72(a.ev,by.get(n.sgancio),by.get(n.aggancio))!=null);const coerente=!!(s&&h&&s.end<=h.start&&h.begin<=h.start&&Math.floor(h.end/1440)===Math.floor(h.start/1440)&&Math.floor(s.end/1440)===Math.floor(h.start/1440)&&(!a||!b||a.driver.id!==b.driver.id||fisica));return {a:a?.driver.id,b:b?.driver.id,coerente,fisica};};
  const dipendenzeOK=gs=>note.every(n=>{if(n.dipendenzaOperativa!==true)return true;const l=legame(gs,n);return !l.b||l.coerente;})&&dipendenzeRitiroPorto73(gs,portoConfig,T);
  let originale;
  try{const baseArgs={...input,env,cfg,...(portoConfig?{esclusioniOperative:[...operativi.values()]}:{}),trips:T,confermati:locks,tuttiViaggi:[...new Map(viaggiEseguiti.map(t=>[t.id,t])).values()]};originale=input.pianoBase??(input.baseSnapshotPuro===true&&!input.ammessoOperativo?creaBase72({...baseArgs,snapshotPuro:true}).piano:creaBase71(baseArgs));}catch(e){return fail('BASE71_NON_DISPONIBILE',String(e.message));}
  // La partizione del piano legacy deve corrispondere alle richieste. Nessuna
  // correzione silenziosa di input stantio o conti doppi.
  let baseOwner=new Map(),baseUn=new Map();
  try{
    const B=ids(originale.byDriver.map(g=>g.driver),'autisti base');if([...B.keys()].some(id=>!D.has(id)))return fail('BASE_INCOERENTE','Autista estraneo');
    for(const g of originale.byDriver)for(const t of g.trips){const raw=by.get(t.id);if(!raw||baseOwner.has(t.id))return fail('BASE_INCOERENTE','Richiesta mancante o duplicata: '+t.id);baseOwner.set(t.id,g.driver.id);if(locks.has(t.id)){if(firma(raw)!==firma(normalizeTrip(t))||raw.cliente!==t.cliente||Boolean(raw.dh)!==Boolean(t.dh)||Boolean(raw.recupero)!==Boolean(t.recupero)||portoConfig?.regimeCompleto&&(ritiroLP73(raw)||ritiroLP73(t))&&JSON.stringify(raw.porto73)!==JSON.stringify(t.porto73))return fail('VIAGGIO_BLOCCATO_MODIFICATO',t.id);const p=g.ev?.per?.find(p=>p.id===t.id);if(locks.get(t.id)!==g.driver.id||!Number.isFinite(p?.begin)||!Number.isFinite(p?.end))return fail('ORARIO_BLOCCATO_NON_VERIFICABILE',t.id);fixedTime.set(t.id,{begin:p.begin,end:p.end});}}
    baseUn=ids(originale.unassigned??[],'non assegnati base');if([...baseUn].some(([id])=>!by.has(id)||baseOwner.has(id))||baseOwner.size+baseUn.size!==T.length)return fail('BASE_INCOERENTE','Partizione non esatta');
    if([...locks].some(([id])=>!fixedTime.has(id)))return fail('BLOCCO_NON_ASSEGNATO');
  }catch(e){return fail('BASE_INCOERENTE',String(e.message));}
  const protectedIds=new Set(locks.keys());
  const riprovabili=new Set(['CAPACITA','SEMIRIMORCHIO','DA_ASSEGNARE','VINCOLI72','CAPACITA72']);
  for(const [id,u]of baseUn)if(!riprovabili.has(u.code)&&!operativi.has(id))operativi.set(id,u);
  if([...operativi].some(([id,u])=>!by.has(id)||!u.code||!u.reason))return fail('ESCLUSIONE_OPERATIVA_NON_VALIDA');
  // Verifica di una sequenza intera, inclusi avvicinamento e attività pregresse.
  const seq=(d,ts)=>{
    if(ts.some(t=>operativi.has(t.id)||input.ammessoOperativo?.(d,t)===false))return null;
    const r=valutaDisponibilita72(d,ts,opts);if(!r.fattibile)return null;
    for(const t of ts){if(locks.has(t.id)){const p=r.ev.per.find(x=>x.id===t.id),f=fixedTime.get(t.id);if(locks.get(t.id)!==d.id||!f||p?.begin!==f.begin||p?.end!==f.end)return null;}}
    // Controllo strutturale indipendente dalla dichiarazione ok del motore.
    const p=r.ev.per,s=r.ev.seg,nav=new Set();
    if(p.length!==ts.length||p.some((x,i)=>x.id!==ts[i].id||!Number.isFinite(x.begin)||!Number.isFinite(x.end)||x.end<x.begin||x.begin<ts[i].start||x.begin>ts[i].start+cfg.tolerance||i>0&&x.begin<p[i-1].end)||s.some((x,i)=>!Number.isFinite(x.from)||!Number.isFinite(x.to)||x.from>x.to||i>0&&x.from<s[i-1].to))return null;
    for(const n of r.ev.navs)if(n.credited){if(nav.has(n.day))return null;nav.add(n.day);}
    const group={driver:d,trips:ts,ev:r.ev,disponibilita:{stato:r.stato,avvisi:r.avvisi}};
    if(portoConfig&&!analizzaPorto73({cfg,byDriver:[group]},portoConfig,oggi,locks,true).ok)return null;
    return group;
  };
  const seqCache=new Map();let riusoSequenze=0;
  function valutaPiano(owner,reasons,check=()=>{},previous=null,cacheSequenze=false){
    const group=new Map(drivers.map(d=>[d.id,[]]));for(const [id,d]of owner){if(!by.has(id)||!D.has(d))return null;group.get(d).push(by.get(id));}
    if([...locks].some(([id,d])=>owner.get(id)!==d))return null;
    const old=new Map((previous?.byDriver??[]).map(g=>[g.driver.id,g]));
    const ordinati=[...drivers].sort((a,b)=>cmp(a.id,b.id));
    const jobs=ordinati.map(d=>{const ts=group.get(d.id).sort(order),prev=old.get(d.id);return {d,ts,prev,reuse:prev&&ts.length===prev.trips.length&&ts.every((t,i)=>t.id===prev.trips[i].id)};});
    const result=new Map();
    for(const {d,ts,prev,reuse}of jobs){if(reuse)result.set(d.id,prev);}
    for(const {d,ts,reuse}of jobs){if(reuse)continue;check();let g;if(cacheSequenze&&!input.ammessoOperativo){const k=JSON.stringify([d.id,ts.map(t=>t.id)]);if(seqCache.has(k)){g=seqCache.get(k);riusoSequenze++;}else{g=seq(d,ts);if(seqCache.size<4000)seqCache.set(k,g);}}else g=seq(d,ts);if(!g)return null;result.set(d.id,g);}
    const gs=ordinati.map(d=>result.get(d.id));
    if(!dipendenzeOK(gs))return null;
    const unassigned=T.filter(t=>!owner.has(t.id)).map(t=>({id:t.id,code:operativi.get(t.id)?.code??reasons.get(t.id)?.code??'CAPACITA72',reason:operativi.get(t.id)?.reason??reasons.get(t.id)?.reason??'Nessuna sequenza convalidata nella ricerca disponibile'}));
    const p={cfg,byDriver:gs,unassigned,legal:legalSummary(gs,cfg),kpi:{trips:T.length,assigned:owner.size,unassigned:unassigned.length,emptyMin:gs.reduce((n,g)=>n+g.ev.empty,0)}};
    if(portoConfig){p.porto73=analizzaPorto73(p,portoConfig,oggi,locks);if(!p.porto73.ok)return null;}
    return p;
  }
  let repaired=false,riparazioneEsaurita=false,owner=baseOwner,basePlan;
  try{
    basePlan=valutaPiano(owner,baseUn);
    if(!basePlan){
      // Conserva tutte le sequenze legacy ancora valide. Non protegge gli
      // autisti di una nota economica. Rifà solo le sequenze incompatibili.
      repaired=true;const repairStart=now();const repairCheck=()=>{if(now()-repairStart>=maxTempoRiparazioneMs)throw budgetError;};const reasons=new Map(),groups=new Map();owner=new Map();
      // Prima costruire un insieme di sequenze valide con tutti i blocchi
      // realmente approvati: questa preparazione è necessaria anche a budget 0.
      for(const d of drivers){const raw=T.filter(t=>baseOwner.get(t.id)===d.id&&(!portoConfig||!candidatoPorto73(t)||locks.has(t.id))&&(!portoConfig?.regimeCompleto||locks.has(t.id)||!T.some(x=>ritiroLP73(x)&&x.porto73.viaggioSuccessivo===t.id))).sort(order),locked=raw.filter(t=>locks.has(t.id));const g=seq(d,raw)??seq(d,locked);if(!g)return fail('BASE_CON_BLOCCHI_NON_CONVALIDABILI');groups.set(d.id,g);for(const t of g.trips)owner.set(t.id,d.id);}
      if([...locks].some(([id,d])=>owner.get(id)!==d))return fail('BASE_CON_BLOCCHI_NON_CONVALIDABILI');
      const commit=(changes)=>{for(const g of changes){groups.set(g.driver.id,g);for(const t of g.trips)owner.set(t.id,g.driver.id);}};
      const withGroups=changes=>{const m=new Map(groups);for(const g of changes)m.set(g.driver.id,g);return [...m.values()];};
      // Dipendenza realmente operativa: se non coerente, il recupero non
      // approvato viene sospeso, diversamente dal semplice legame economico.
      for(const n of note.filter(n=>n.dipendenzaOperativa===true)){const l=legame([...groups.values()],n);if(l.b&&!l.coerente&&!locks.has(n.aggancio)){const g=groups.get(l.b),newGroup=seq(g.driver,g.trips.filter(t=>t.id!==n.aggancio));if(!newGroup)return fail('BASE_CON_BLOCCHI_NON_CONVALIDABILI');owner.delete(n.aggancio);groups.set(l.b,newGroup);reasons.set(n.aggancio,{code:'DIPENDENZA_OPERATIVA72',reason:'Sgancio precedente non convalidato'});}}
      const driverOrder=id=>[...drivers].sort((a,b)=>(a.id===baseOwner.get(id)?0:1)-(b.id===baseOwner.get(id)?0:1)||cmp(a.id,b.id));
      const legOptions=t=>{if(owner.has(t.id))return [{g:groups.get(owner.get(t.id)),cost:0}];if(operativi.has(t.id))return [];const out=[];for(const d of driverOrder(t.id)){repairCheck();const g=groups.get(d.id),v=seq(d,[...g.trips,t].sort(order));if(v)out.push({g:v,cost:v.ev.empty-g.ev.empty});}return out;};
      const better=(x,y)=>!y||x.keep>y.keep||x.keep===y.keep&&(x.cost<y.cost||x.cost===y.cost&&x.fisica&&!y.fisica);
      function riparaLegame(n){
        const a=by.get(n.sgancio),b=by.get(n.aggancio);if(owner.has(a.id)&&owner.has(b.id))return;
        let best=null;const A=legOptions(a),B=legOptions(b),a0=owner.get(a.id),b0=owner.get(b.id);
        const candidate=(gs,idA,idB,cost)=>{const p=withGroups(gs),l=legame(p,n);if(!l.coerente||!dipendenzeOK(p))return;const c={gs,cost,keep:Number(idA===baseOwner.get(a.id))+Number(idB===baseOwner.get(b.id)),fisica:l.fisica};if(better(c,best))best=c;};
        for(const x of A)for(const y of B){repairCheck();if(x.g.driver.id!==y.g.driver.id)candidate([x.g,y.g],x.g.driver.id,y.g.driver.id,x.cost+y.cost);}
        if(!operativi.has(a.id)&&!operativi.has(b.id))for(const d of driverOrder(a.id)){repairCheck();if(a0&&a0!==d.id||b0&&b0!==d.id)continue;const g=groups.get(d.id),ts=[...g.trips,...[a,b].filter(t=>!g.trips.some(x=>x.id===t.id))].sort(order),v=seq(d,ts);if(v)candidate([v],d.id,d.id,v.ev.empty-g.ev.empty);}
        if(best)commit(best.gs);
      }
      const richieste=[...T].sort((a,b)=>(baseOwner.has(a.id)?0:1)-(baseOwner.has(b.id)?0:1)||(prior[a.priorita]??1)-(prior[b.priorita]??1)||order(a,b));
      const provati=new Set(),gestitiPorto=new Set();
      try{
        if(portoConfig){
          const slots=new Map();
          for(const t of T.filter(t=>candidatoPorto73(t)&&!operativi.has(t.id))){
            const e=portoConfig.prove.get(t.id),k=JSON.stringify([t.data,e.fascia,e.terminal,e.posizione]);
            const g=slots.get(k)??[];g.push(t);slots.set(k,g);gestitiPorto.add(t.id);
          }
          // Rebuild whole verified positions, retaining real locks and all
          // ordinary sequences still valid. Never independently repair one
          // container into a second driver on the same position.
          for(const jobs of slots.values()){
            repairCheck();const already=[...new Set(jobs.filter(t=>owner.has(t.id)).map(t=>owner.get(t.id)))];
            if(already.length>1)return fail('POSIZIONE_PORTO_CON_BLOCCHI_INCOERENTI73');
            const missing=jobs.filter(t=>!owner.has(t.id));if(!missing.length)continue;
            let chosen=null;for(const d of driverOrder(jobs[0].id)){
              repairCheck();if(already.length&&already[0]!==d.id)continue;
              const g=groups.get(d.id),r=seq(d,[...g.trips,...missing].sort(order));if(!r||!dipendenzeOK(withGroups([r])))continue;
              const keep=jobs.filter(t=>baseOwner.get(t.id)===d.id).length,cost=r.ev.empty-g.ev.empty;
              if(!chosen||keep>chosen.keep||keep===chosen.keep&&cost<chosen.cost)chosen={r,keep,cost};
            }
            if(chosen)commit([chosen.r]);else for(const t of missing)reasons.set(t.id,{code:'POSIZIONE_PORTO_NON_ASSEGNABILE73',reason:'Posizione intera non convalidata'});
          }
        }
        // Dare precedenza alla dipendenza operativa, non alla sola nota.
        for(const n of note.filter(n=>n.dipendenzaOperativa===true)){repairCheck();riparaLegame(n);provati.add(chiave(n));}
        for(const t of richieste){repairCheck();if(owner.has(t.id)||operativi.has(t.id)||gestitiPorto.has(t.id))continue;const n=notePerTrip.get(t.id);if(n&&!provati.has(chiave(n))){riparaLegame(n);provati.add(chiave(n));if(owner.has(t.id))continue;}
          let best=null;for(const d of driverOrder(t.id)){repairCheck();const g=groups.get(d.id),r=seq(d,[...g.trips,t].sort(order));if(!r||!dipendenzeOK(withGroups([r])))continue;const cost=r.ev.empty-g.ev.empty;if(!best||cost<best.cost)best={g:r,cost};if(d.id===baseOwner.get(t.id))break;}
          if(best)commit([best.g]);else reasons.set(t.id,{code:n?.dipendenzaOperativa===true&&t.id===n.aggancio?'DIPENDENZA_OPERATIVA72':'VINCOLI72',reason:'Nessuna assegnazione con disponibilità e sequenza convalidate'});
        }
      }catch(e){if(e!==budgetError)throw e;riparazioneEsaurita=true;for(const t of T)if(!owner.has(t.id)&&!reasons.has(t.id))reasons.set(t.id,{code:'LIMITE_RIPARAZIONE72',reason:'Riparazione interrotta: richiesta conservata, non riassegnata'});}
      // Anche se il budget è finito, il piano parziale è valido solo dopo
      // verifica completa dei veri blocchi e dipendenze. Non perderli per il timeout.
      basePlan=valutaPiano(owner,reasons);if(!basePlan)return fail('NESSUNA_BASE_CONVALIDABILE');
    }
  }catch(e){return fail(e===budgetError?'LIMITE_RIPARAZIONE_BASE':'CONVALIDA_BASE_FALLITA',e===budgetError?null:String(e.message));}
  let baseMs=0,searchStart=0;let tentativi=0,scaduto=false,errore=null;
  const check=()=>{if(now()-searchStart>=tempoMs||tentativi>=maxTentativi)throw budgetError;};
  const realLocks=Object.fromEntries(locks),economicInput=economia;
  const esclusiRotazioni=portoConfig?new Set([...notedIds,...T.filter(candidatoPorto73).map(t=>t.id)]):notedIds;
  const economiaRicerca=input.ammessoOperativo?calcolaEconomia72:creaValutatoreEconomia72(economicInput.tariffe??[],economicInput.regoleRotazione??[]);
  function descrivi(p,asg,checkTempo,soloSintesi=false){
    const auto=riconosciRotazioni72(p,{...opts,escludiRotazioni:esclusiRotazioni,checkTempo});
    const noteValutate=note.map(n=>{const l=legame(p.byDriver,n),numero=lookup(statoNumero,n.aggancio),pronto=numero==='comunicato'||numero==null&&n.numeroComunicazioneVerificata===true;const stato=!l.coerente?'da_verificare':pronto&&['da_programmare','confermata'].includes(n.stato)?n.stato:'in_attesa_cliente';return {...n,autista:l.fisica?l.a:undefined,autisti:{sgancio:l.a??null,aggancio:l.b??null},legameEconomico:true,coerente:l.coerente,fisica:l.fisica,stato,motivo:!l.coerente?'LEGAME_ECONOMICO_DA_VERIFICARE':undefined};});
    const rotazioni=[...noteValutate,...auto];
    // In una nuova proposta, le navette vanno sempre rilette dalla sequenza
    // appena convalidata, non copiate dalla valutazione precedente.
    const eco=(soloSintesi?economiaRicerca:calcolaEconomia72)({trips:T,assegnazioni:Object.fromEntries(asg),confermati:realLocks,tariffe:economicInput.tariffe??[],regoleRotazione:economicInput.regoleRotazione??[],rotazioni,navette:navetteDaPiano72(p),statoNavetta:economicInput.statoNavetta??[],regoleExtra:economicInput.regoleExtra??[],statoExtraGiornaliero:economicInput.statoExtraGiornaliero??[],...(portoConfig?{porto73:p.porto73}:{}),oggi});
    const sintesi={piano:p,...(portoConfig?{porto73:p.porto73}:{}),assegnazioni:Object.fromEntries(asg),rotazioni,economia:eco,metriche:metriche(p,eco,drivers,available,rotazioni)};
    if(soloSintesi)return sintesi;return completaDescrizione(sintesi);
  }
  function completaDescrizione(sintesi){if(Object.hasOwn(sintesi,'fabbisogni'))return sintesi;const eco=sintesi.economia;
    const fs=drivers.map(d=>fabbisogno72({driver:d,oggi,obiettivi:{...economicInput.obiettivi,...lookup(economicInput.obiettiviPerAutista,d.id)},storico:lookup(economicInput.maturato,d.id),righe:eco.righe,anomalie:eco.anomalie,calendario:lookup(economicInput.calendari,d.id)?.calendario,calendarioCompleto:lookup(economicInput.calendari,d.id)?.calendarioCompleto,festivi:lookup(economicInput.calendari,d.id)?.festivi,giorniImpegnati:lookup(economicInput.calendari,d.id)?.giorniImpegnati,disponibilita:opts.disponibilita}));
    const reach=raggiungibilita72({fabbisogni:fs,offerte:economicInput.offerteResidue??[],completo:economicInput.offerteComplete===true});
    const cap=reach.autisti.map(x=>x.residuoRaggiungibileCents);const pressure=cap.every(x=>x!=null)?cap.reduce((n,x)=>n+x,0):null;
    return Object.assign(sintesi,{fabbisogni:fs,raggiungibilita:reach,pressioneCents:pressure});
  }
  let base;
  try{base=descrivi(basePlan,owner);}catch(e){return fail('ECONOMIA_BASE_NON_CONVALIDABILE',String(e.message));}
  baseMs=now()-inizio;searchStart=now();
  let candidatiInAttesa=[],best=base, bestOwner=new Map(owner),alternative=null,massimoAbbinabile=null, moves=0;
  const protectedPairs=()=>new Set(best.rotazioni.filter(r=>r.fisica!==false&&!r.legameEconomico).map(chiave));
  const signature=m=>JSON.stringify([...m].sort((a,b)=>cmp(a[0],b[0])));
  const useCache=!input.ammessoOperativo,cache=new Map([[signature(bestOwner),best]]);let valutazioniEffettive=0;
  const reasons=new Map(basePlan.unassigned.map(u=>[u.id,u]));
  const scarti={sequenza:0,coppia:0,preferenza:0,interposizione:0,incompatibilitaNota:0,sovrapposizioneCerta:0};
  // Necessary overlap test on a caller-certified pure snapshot only. Every
  // appointment begins at or after start and at most tolerance later, and
  // completed service durations alone lower-bound its end. Travel/port wait
  // are intentionally ignored. Two positive mandatory windows cannot overlap
  // under the full sequence contract; this does not assert feasibility otherwise.
  const intervalliMinimi=new Map();
  if(input.ricercaSnapshotPuro===true&&!input.ammessoOperativo)try{for(const t of T){
    if(!Number.isFinite(t.start)||!Number.isFinite(cfg.tolerance)||cfg.tolerance<0)continue;
    const r=legs(t,env,cfg);if(r.err)continue;
    const durata=r.L.reduce((n,x)=>n+(Number.isFinite(x.svc)&&x.svc>0?x.svc:0),0),a=t.start+cfg.tolerance,b=t.start+durata;
    if(Number.isFinite(a)&&Number.isFinite(b)&&a<b)intervalliMinimi.set(t.id,[a,b]);
  }}catch{intervalliMinimi.clear();}
  function overlapCerto(next){
    if(!intervalliMinimi.size)return false;
    const changed=new Set();for(const [id,d]of next){const from=bestOwner.get(id);if(d!==from){changed.add(d);if(from)changed.add(from);}}
    const timelines=new Map([...changed].map(d=>[d,[]]));for(const [id,d]of next){const w=intervalliMinimi.get(id);if(w&&timelines.has(d))timelines.get(d).push(w);}
    for(const A of timelines.values()){let end=-Infinity;for(const [a,b]of A.sort((x,y)=>x[0]-y[0]||x[1]-y[1])){if(a<end-1e-8)return true;end=Math.max(end,b);}}
    return false;
  }
  const eleggibilita=new Map();
  // Only exclusions already enforced by seq are screened here. Unknown
  // availability/compatibility is not a rejection; partial windows and all
  // travel/time checks remain inside the exact evaluator. A callback may
  // vary at runtime, so do not memoize or pre-screen that calling context.
  function eleggibile(id,did){
    if(input.ammessoOperativo)return true;
    const k=JSON.stringify([id,did]);if(eleggibilita.has(k))return eleggibilita.get(k);
    const t=by.get(id),d=D.get(did);let ok=!!t&&!!d&&!operativi.has(id)&&(!locks.has(id)||locks.get(id)===did)&&validDate(t.data);
    if(ok){const eff=alla(d,t.data,input.sost);ok=giornataDisponibile(d,t.data,opts).stato!=='non_disponibile'&&(!eff.formati?.length||eff.formati.includes(t.formato))&&(!eff.compagnie?.length||eff.compagnie.includes(t.compagnia))&&(!sganciaAggancia(t)||!haSemirimorchio(eff));}
    eleggibilita.set(k,ok);return ok;
  }
  const capDiag={tentati:0,recuperati:0,scarti:{},primaMetri:null,dopoMetri:null};
  const posDiag={primaMetri:null,dopoMetri:null,tentati:0,mosse:0};
  let mosseVuoto=0,mosseRischio63=0;const scartiExtra={},scartiPorto73={};let mossePorto73=0;
  const rischioCache63=new WeakMap();
  function rischioDi63(p){if(!rischioCache63.has(p))rischioCache63.set(p,valutaRischio63(p.piano,profiloRischio63));return rischioCache63.get(p);}
  let primaRischio63=null;
  const diag64={proposte:0,trials:0,budgetPrima:null,scarti:{},mosse:0,prefiltri:0};
  const selettivo64=input.strategiaRischio64===true;
  const scarta64=(solo,k)=>{if(solo&&input.diagnosticaRischio64===true)diag64.scarti[k]=(diag64.scarti[k]??0)+1;return false;};

  function tenta(next,required=null,soloVuoto=false,soloRischio=false,soloPos=false,soloCap=false){
    check();
    // Una proposta non deve far sparire viaggi già assegnati.
    if([...bestOwner.keys()].some(id=>!next.has(id)))return scarta64(soloRischio,'partizione');
    if([...next].some(([id,d])=>bestOwner.get(id)!==d&&!eleggibile(id,d))){scarti.incompatibilitaNota++;return scarta64(soloRischio,'compatibilita');}
    if(overlapCerto(next)){scarti.sovrapposizioneCerta++;return scarta64(soloRischio,'sovrapposizione');}
    const key=signature(next);if(key===signature(bestOwner))return scarta64(soloRischio,'identica');let c=cache.get(key);
    if(!useCache||!cache.has(key)){tentativi++;valutazioniEffettive++;const p=valutaPiano(next,reasons,()=>{if(now()-searchStart>=tempoMs)throw budgetError;},input.ammessoOperativo?null:best.piano,true);c=p?descrivi(p,next,()=>{if(now()-searchStart>=tempoMs)throw budgetError;},true):null;cache.set(key,c);}
    if(!c){scarti.sequenza++;return scarta64(soloRischio,'sequenza');}const pairs=new Set(c.rotazioni.filter(r=>r.fisica!==false&&(r.coerente!==false)).map(chiave));
    const links=new Set(c.rotazioni.filter(r=>r.legameEconomico&&r.coerente).map(chiave));
    if([...protectedPairs()].some(k=>!pairs.has(k))||best.rotazioni.some(r=>r.legameEconomico&&r.coerente&&!links.has(chiave(r)))||required&&!pairs.has(required)){scarti.coppia++;return scarta64(soloRischio,'rotazione');}
    const bloccoPorto=portoConfig?guardiaPorto73(c.porto73,best.porto73):null;
    if(bloccoPorto){scarti.preferenza++;scartiPorto73[bloccoPorto]=(scartiPorto73[bloccoPorto]??0)+1;return scarta64(soloRischio,'porto73');}
    const bloccoExtra=(input.proteggiExtra62===true||soloRischio||soloPos||soloCap)?vincoloExtra62(c,best):null;
    if(bloccoExtra){scarti.preferenza++;scartiExtra[bloccoExtra]=(scartiExtra[bloccoExtra]??0)+1;return scarta64(soloRischio,'extra');}
    const gate=gatePreferenza(c,best,base,maxVuotoAggiuntivoMin,available);
    if(soloCap){
      const shape=q=>({groups:q.piano.byDriver,righe:q.economia.righe,rischio:q.porto73.rischio});
      const fail=guardiaCapacita73(shape(c),shape(best),capConfig);
      if(fail){capDiag.scarti[fail]=(capDiag.scarti[fail]??0)+1;return false;}
      if(!gate||gate.logistico&&c.economia.programmatoNotoCents<best.economia.programmatoNotoCents)return false;
      best=c;bestOwner=next;moves++;capDiag.recuperati++;return true;
    }
    if(soloRischio){
      if(!gate||gate.logistico){
        const x=c.metriche,y=best.metriche,z=base.metriche;
        const op=x.assegnati<y.assegnati||x.ritardi>y.ritardi||x.minutiRitardo>y.minutiRitardo||x.vuotoMin>z.vuotoMin+maxVuotoAggiuntivoMin||x.rotazioniProposte<y.rotazioniProposte;
        return scarta64(true,op?'gate_operativo':'gate_economico');
      }
      const x=c.metriche,y=best.metriche;
      if(x.assegnati!==y.assegnati||x.rotazioniProposte<y.rotazioniProposte||x.vuotoMin>y.vuotoMin+1e-8)return scarta64(true,'vuoto_o_rotazioni');
      const stable=gate.parziale?gate.parziale.X.minimo>=gate.parziale.Y.minimo-1e-8&&gate.parziale.X.dispersione<=gate.parziale.Y.dispersione+1e-8&&gate.parziale.X.subtotal>=gate.parziale.Y.subtotal:x.minimoGiornoCents>=y.minimoGiornoCents-1e-8&&x.dispersioneCents<=y.dispersioneCents+1e-8&&x.nettoCents>=y.nettoCents;
      if(!stable)return scarta64(true,'equita_incumbent');
      if(best.rotazioni.some(r=>r.fisica!==false&&r.coerente!==false&&!pairs.has(chiave(r))))return scarta64(true,'rotazione_fisica');
      if(!miglioraRischio63(rischioDi63(c),rischioDi63(best)))return scarta64(true,'rischio');
      completaDescrizione(c);completaDescrizione(best);
      if(c.pressioneCents!=null&&best.pressioneCents!=null&&c.pressioneCents>best.pressioneCents)return scarta64(true,'pressione');
      best=c;bestOwner=next;moves++;mosseRischio63++;if(input.diagnosticaRischio64===true)diag64.mosse++;return true;
    }
    if(gate&&soloVuoto){
      const x=c.metriche,y=best.metriche;
      if(x.assegnati!==y.assegnati||x.rotazioniProposte<y.rotazioniProposte||(soloPos?x.vuotoMin>y.vuotoMin+1e-8:x.vuotoMin>=y.vuotoMin-1e-8)||gate.logistico)return false;
      if(soloPos){const a=metriVuoto73(c.piano.byDriver,posConfig),b=metriVuoto73(best.piano.byDriver,posConfig);if(a==null||b==null||a>=b||x.attesaMin+x.vuotoMin>y.attesaMin+y.vuotoMin||!saldoUguale73(c.economia.righe,best.economia.righe)||!rischioPosizionamenti73({groups:c.piano.byDriver,rischio:c.porto73.rischio},{groups:best.piano.byDriver,rischio:best.porto73.rischio}))return false;}
      const stable=gate.parziale?gate.parziale.X.minimo>=gate.parziale.Y.minimo-1e-8&&gate.parziale.X.dispersione<=gate.parziale.Y.dispersione+1e-8&&gate.parziale.X.subtotal>=gate.parziale.Y.subtotal:x.minimoGiornoCents>=y.minimoGiornoCents-1e-8&&x.dispersioneCents<=y.dispersioneCents+1e-8&&x.nettoCents>=y.nettoCents;
      if(!stable)return false;
      completaDescrizione(c);completaDescrizione(best);
      if(c.pressioneCents!=null&&best.pressioneCents!=null&&c.pressioneCents>best.pressioneCents)return false;
      best=c;bestOwner=next;moves++;mosseVuoto++;return true;
    }
    if(gate&&migliore(c,best,gate,completaDescrizione)){best=c;bestOwner=next;moves++;return true;}
    scarti.preferenza++;
    if(c.metriche.rotazioniProposte>base.metriche.rotazioniProposte&&c.metriche.assegnati>=base.metriche.assegnati&&c.metriche.ritardi<=base.metriche.ritardi&&c.metriche.minutiRitardo<=base.metriche.minutiRitardo&&c.metriche.vuotoMin<=base.metriche.vuotoMin+maxVuotoAggiuntivoMin){
      if(!alternative||c.metriche.rotazioniProposte>alternative.metriche.rotazioniProposte||c.metriche.rotazioniProposte===alternative.metriche.rotazioniProposte&&c.metriche.vuotoMin<alternative.metriche.vuotoMin)alternative={...c,motivo:c.metriche.nettoCents==null||base.metriche.nettoCents==null?'COMPENSI_DA_VERIFICARE':c.metriche.nettoCents<base.metriche.nettoCents?'NETTO_INFERIORE':'TRADE_OFF_ECONOMICO_DA_VERIFICARE'};
    }
    return false;
  }
  // Every phase has a reserved budget. The old first exhaustive rotation
  // loop spent all attempts before the fair distribution pass could run.
  const capFinale=capConfig?Math.max(0,maxTentativi-Math.max(1,Math.floor(maxTentativi*.2))):maxTentativi;
  const capPrima=posConfig&&portoConfig?.regimeCompleto?Math.max(0,capFinale-Math.max(1,Math.floor(capFinale*.15))):capFinale;
  const limite=f=>Math.min(capPrima,Math.max(1,Math.floor(capPrima*f)));
  const within=n=>tentativi<n&&tentativi<maxTentativi;
  const saldo=()=>bilancio(best,available).per;
  const load=id=>best.piano.byDriver.find(g=>g.driver.id===id)?.trips.length??0;
  function stimaConflitti(p){
    const groups=new Map(p.byDriver.map(g=>[g.driver.id,g.ev.per]));
    const durata=new Map(p.byDriver.flatMap(g=>g.ev.per.map(x=>[x.id,x.end-x.begin])));
    // Operational estimates rank trials; they never reject a sequence or
    // assert that a predicted overlapping appointment is actually impossible.
    return (unit,d,removed=[])=>{
      const skip=new Set([...unit,...removed]);let n=0;
      for(const id of unit){const t=by.get(id),m=durata.get(id);if(!Number.isFinite(t?.start)||!Number.isFinite(m)||m<=0)continue;
        for(const x of groups.get(d)??[])if(!skip.has(x.id)&&t.start<x.end&&x.begin<t.start+m)n++;
      }return n;
    };
  }
  function orderDrivers(unit,allowed=drivers.map(d=>d.id)){
    const B=saldo(),conflicts=stimaConflitti(best.piano),rank=new Map([...new Set(allowed)].map(d=>[d,conflicts(unit,d)]));
    return [...new Set(allowed)].filter(d=>unit.every(id=>eleggibile(id,d))).sort((a,b)=>{
      // Prefer one-owner moves for pairs, then least compensated known
      // recipient; workload is a logistical tie-breaker, not a monetary guess.
      const keepA=unit.filter(id=>bestOwner.get(id)===a).length,keepB=unit.filter(id=>bestOwner.get(id)===b).length;
      const ma=B.get(a)?.media,mb=B.get(b)?.media;
      return rank.get(a)-rank.get(b)||(unit.length>1?keepB-keepA:0)||(ma!=null&&mb!=null?ma-mb:ma!=null?-1:mb!=null?1:0)||load(a)-load(b)||cmp(a,b);
    });
  }
  function unitsCorrenti(){
    const paired=new Set(),units=[];
    for(const r of best.rotazioni){if(r.fisica===false||!bestOwner.has(r.sgancio)||!bestOwner.has(r.aggancio)||bestOwner.get(r.sgancio)!==bestOwner.get(r.aggancio))continue;paired.add(r.sgancio);paired.add(r.aggancio);if(!protectedIds.has(r.sgancio)&&!protectedIds.has(r.aggancio))units.push([r.sgancio,r.aggancio]);}
    for(const t of T)if(bestOwner.has(t.id)&&!paired.has(t.id)&&!protectedIds.has(t.id))units.push([t.id]);return units;
  }
  // A pair cannot be consecutive if another assigned trip sits between its
  // ordered appointments. This exact structural prefilter cannot create a
  // new acceptance: every remaining move still uses tenta/seq and all gates.
  function interposti(pair,d){
    const a=by.get(pair[0]),b=by.get(pair[1]);
    return best.piano.byDriver.find(g=>g.driver.id===d)?.trips.filter(t=>!pair.includes(t.id)&&order(a,t)<0&&order(t,b)<0).map(t=>t.id)??[];
  }
  function tryPair(c,cap,compound=false){
    if(c.stato!=='da_programmare'||best.rotazioni.some(r=>(r.sgancio===c.sgancio||r.aggancio===c.aggancio)&&r.fisica!==false&&r.coerente!==false&&r.stato!=='da_verificare'))return false;
    const pair=[c.sgancio,c.aggancio],allowed=orderDrivers(pair,c.ammessi.map(x=>x.id)),key=chiave(c);
    const options=allowed.map(d=>({d,block:interposti(pair,d)})),logistic=[];
    function tryAugment(next,d){
      if(!compound||!useCache)return false;
      const p=cache.get(signature(next));
      if(!p||p.metriche.rotazioniProposte<=best.metriche.rotazioniProposte||p.metriche.assegnati<best.metriche.assegnati||p.metriche.ritardi>best.metriche.ritardi||p.metriche.minutiRitardo>best.metriche.minutiRitardo||p.metriche.vuotoMin>base.metriche.vuotoMin+maxVuotoAggiuntivoMin)return false;
      const released=[...new Set(pair.map(id=>bestOwner.get(id)).filter(id=>id&&id!==d))];
      // A legitimate additional trip may use capacity released by pairing,
      // and independently offset a tariff reduction. Never fabricate pay.
      const residual=p.piano.unassigned.filter(u=>!operativi.has(u.id)&&!next.has(u.id)).sort((a,b)=>Number(by.get(b.id).data===by.get(pair[0]).data)-Number(by.get(a.id).data===by.get(pair[0]).data)||(prior[by.get(a.id).priorita]??1)-(prior[by.get(b.id).priorita]??1)||order(by.get(a.id),by.get(b.id))).slice(0,4);
      let tried=0;for(const u of residual)for(const to of orderDrivers([u.id],[...released,d]).slice(0,3)){if(!within(cap)||tried++>=6)return false;check();const add=new Map(next);add.set(u.id,to);if(tenta(add,key))return true;}
      return false;
    }
    scarti.interposizione+=options.filter(x=>x.block.length).length;
    for(const {d}of options.filter(x=>!x.block.length).slice(0,10)){if(!within(cap))break;check();const next=new Map(bestOwner);for(const id of pair)next.set(id,d);if(tenta(next,key))return true;if(compound)logistic.push([next,d]);}
    if(!compound)return false;
    for(const [next,d]of logistic){if(!within(cap))break;if(tryAugment(next,d))return true;}
    const sources=[...new Set(pair.map(id=>bestOwner.get(id)).filter(Boolean))];
    for(const {d,block}of options.sort((a,b)=>a.block.length-b.block.length).slice(0,8)){if(!within(cap))break;check();
      const around=unitsCorrenti().filter(u=>u.every(id=>bestOwner.get(id)===d&&!pair.includes(id))&&u.some(id=>by.get(id)?.data===by.get(pair[0])?.data))
        .sort((a,b)=>b.filter(id=>block.includes(id)).length-a.filter(id=>block.includes(id)).length||Math.min(...a.map(id=>Math.abs(by.get(id).start-by.get(pair[0]).start)))-Math.min(...b.map(id=>Math.abs(by.get(id).start-by.get(pair[0]).start)))).slice(0,4);
      // A single atomic displacement is allowed only if it removes all
      // interposed trips. Otherwise try two disjoint complete units.
      const sets=around.flatMap((u,i)=>[[u],...around.slice(i+1).map(v=>[u,v])]).filter(set=>block.every(id=>set.some(u=>u.includes(id))));
      for(const set of sets){const recipients=orderDrivers(set.flat(),[...sources,...drivers.map(x=>x.id)]).filter(id=>id!==d).slice(0,5);for(const source of recipients){if(!within(cap))return false;check();const next=new Map(bestOwner);for(const id of pair)next.set(id,d);for(const u of set)for(const id of u)next.set(id,source);if(tenta(next,key)||tryAugment(next,d))return true;}}
    }
    return false;
  }
  function riequilibra(cap){
    let changed=false;
    // Rebuild ranking after every accepted move; stale owners and balances
    // must not guide the next transfer. Estimates only rank exact trials.
    while(within(cap)){
      check();const R=saldo(),rows=new Map(best.economia.righe.map(r=>[r.id,r]));
      const units=unitsCorrenti(),amount=u=>u.every(id=>rows.get(id)?.nettoCents!=null)?u.reduce((n,id)=>n+rows.get(id).nettoCents,0):null;
      const groups=new Map(drivers.map(d=>[d.id,[]]));for(const u of units)groups.get(bestOwner.get(u[0])).push(u);
      const known=[...R.values()].filter(x=>x.media!=null).sort((a,b)=>a.media-b.media||cmp(a.id,b.id));
      if(known.length<2)break;
      const n=known.length,total=known.reduce((a,x)=>a+x.media,0),squares=known.reduce((a,x)=>a+x.media*x.media,0),variance=squares/n-(total/n)**2,minimum=known[0].media;
      const candidates=[],conflicts=stimaConflitti(best.piano);
      const rank=(from,to,u,v)=>{
        const A=R.get(from),B=R.get(to),x=amount(u),y=v?amount(v):0;if(x==null||y==null)return;
        const a=A.media-(x-y)/A.giorni,b=B.media+(x-y)/B.giorni;
        if(a<0||b<0)return;
        const rest=known.find(k=>k.id!==from&&k.id!==to)?.media??Infinity;
        const t=total-A.media-B.media+a+b,q=squares-A.media**2-B.media**2+a*a+b*b;
        candidates.push({from,to,u,v,conflicts:conflicts(u,to,v??[])+(v?conflicts(v,from,u):0),min:Math.min(a,b,rest)-minimum,variance:variance-(q/n-(t/n)**2)});
      };
      for(const A of [...known].reverse())for(const u of groups.get(A.id)){
        check();if(amount(u)==null)continue;
        for(const B of known.slice(0,Math.min(10,n))){if(A.id===B.id||A.media<B.media||!u.every(id=>eleggibile(id,B.id)))continue;
          rank(A.id,B.id,u,null);
          const others=groups.get(B.id).filter(v=>v.some(id=>by.get(id)?.data===by.get(u[0])?.data)&&amount(v)!=null&&v.every(id=>eleggibile(id,A.id))).sort((a,b)=>amount(a)-amount(b)||cmp(a[0],b[0])).slice(0,2);
          for(const v of others)rank(A.id,B.id,u,v);
        }
      }
      candidates.sort((a,b)=>Number(b.min>=-1e-8&&b.variance>=-1e-8)-Number(a.min>=-1e-8&&a.variance>=-1e-8)||a.conflicts-b.conflicts||b.min-a.min||b.variance-a.variance||cmp(a.u[0],b.u[0])||cmp(a.to,b.to));
      let moved=false;
      for(const {from,to,u,v}of candidates){if(!within(cap))break;check();const next=new Map(bestOwner);for(const id of u)next.set(id,to);for(const id of v??[])next.set(id,from);if(tenta(next)){moved=changed=true;break;}}
      if(!moved)break;
    }
    return changed;
  }

  function riduciVuoto(cap){
    // Same-day, whole-unit exchange with known row amounts. The raw matrix
    // only ranks candidates; final empty minutes are calculated by seq with
    // contextual travel, availability, real locks and every prior guard.
    const dist=(a,b)=>a===b?0:env.tt?.[a]?.[b]??env.tt?.[b]?.[a]??null;
    const stima=(d,ts)=>{let from=d.base,n=0;for(const t of [...ts].sort(order)){const m=dist(from,t.ritiro);if(!Number.isFinite(m)||m<0)return null;n+=m;from=t.tipo==='diretto'?t.riconsegna:t.via?.at(-1)?.sito??t.destinazione;}return n;};
    while(within(cap)){
      check();const R=saldo(),rows=new Map(best.economia.righe.map(r=>[r.id,r])),units=unitsCorrenti(),G=new Map(best.piano.byDriver.map(g=>[g.driver.id,g]));
      const amount=u=>u.every(id=>rows.get(id)?.nettoCents!=null)?u.reduce((n,id)=>n+rows.get(id).nettoCents,0):null;
      const vuoto0=new Map([...G].map(([id,g])=>[id,stima(g.driver,g.trips)])),opts=[];
      for(let i=0;i<units.length;i++){check();const u=units[i],a=bestOwner.get(u[0]),A=G.get(a);if(R.get(a)?.media==null||amount(u)==null||vuoto0.get(a)==null)continue;
        for(let j=i+1;j<units.length;j++){const v=units[j],b=bestOwner.get(v[0]),B=G.get(b);if(a===b||R.get(b)?.media==null||amount(u)!==amount(v)||vuoto0.get(b)==null||!v.some(id=>by.get(id)?.data===by.get(u[0])?.data)||!u.every(id=>eleggibile(id,b))||!v.every(id=>eleggibile(id,a)))continue;
          const ea=stima(A.driver,[...A.trips.filter(t=>!u.includes(t.id)),...v.map(id=>by.get(id))]),eb=stima(B.driver,[...B.trips.filter(t=>!v.includes(t.id)),...u.map(id=>by.get(id))]);if(ea==null||eb==null)continue;
          const gain=vuoto0.get(a)+vuoto0.get(b)-ea-eb;if(gain>0)opts.push({a,b,u,v,gain});
        }
      }
      opts.sort((a,b)=>b.gain-a.gain||cmp(a.u[0],b.u[0])||cmp(a.v[0],b.v[0]));let moved=false;
      for(const {a,b,u,v}of opts){if(!within(cap))break;check();const next=new Map(bestOwner);for(const id of u)next.set(id,b);for(const id of v)next.set(id,a);if(tenta(next,null,true)){moved=true;break;}}
      if(!moved)break;
    }
  }

  function riduciRischio63(cap){
    // Residual only: the original search has already selected its plan.
    // Prioritise whole units containing a risky pickup or its predecessor,
    // rank by approximate conflicts, then exact revalidation.
    const limit=Math.min(cap,tentativi+30);let trials=0;
    while(within(limit)&&trials<30){
      check();const risk=rischioDi63(best);if(!risk)return;
      const score=new Map();
      for(const s of risk.scenari)for(const r of s.righe)score.set(r.id,(score.get(r.id)??0)+r.minuti);
      if(!score.size)return;
      for(const g of best.piano.byDriver)for(let i=1;i<g.trips.length;i++){
        const a=g.trips[i-1],b=g.trips[i],v=score.get(b.id);
        if(v&&a.data===b.data&&!score.has(a.id))score.set(a.id,v/2);
      }
      const units=unitsCorrenti(),R=saldo(),conflicts=stimaConflitti(best.piano);
      const affected=units.filter(u=>u.some(id=>score.has(id))).sort((a,b)=>Math.max(...b.map(id=>score.get(id)??0))-Math.max(...a.map(id=>score.get(id)??0))||cmp(a[0],b[0])).slice(0,8);
      const opts=[];
      for(const u of affected){
        check();const from=bestOwner.get(u[0]);if(R.get(from)?.media==null)continue;
        const toIds=orderDrivers(u).filter(to=>to!==from&&R.get(to)?.media!=null).slice(0,selettivo64?drivers.length:8);
        for(const to of toIds){
          const rank=Math.max(...u.map(id=>score.get(id)??0));
          opts.push({from,to,u,v:[],conflicts:conflicts(u,to),rank});
          const options=units.filter(v=>bestOwner.get(v[0])===to&&v.some(id=>by.get(id)?.data===by.get(u[0])?.data)&&v.every(id=>eleggibile(id,from))).sort((a,b)=>conflicts(a,from,u)-conflicts(b,from,u)||cmp(a[0],b[0])).slice(0,selettivo64?6:3);
          for(const v of options)opts.push({from,to,u,v,conflicts:conflicts(u,to,v)+conflicts(v,from,u),rank});
        }
      }
      if(input.diagnosticaRischio64===true)diag64.proposte+=opts.length;
      let ordered=opts;if(selettivo64){const rank=creaOrdinatore64({piano:best.piano,righe:best.economia.righe,saldi:R,tt:env.tt,scenari:profiloRischio63});ordered=opts.map(o=>{check();return rank(o);}).sort(confrontaRischio64);}
      else opts.sort((a,b)=>a.conflicts-b.conflicts||b.rank-a.rank||a.v.length-b.v.length||cmp(a.u[0],b.u[0])||cmp(a.to,b.to)||cmp(a.v[0]??'',b.v[0]??''));
      let moved=false;const seen64=new Set();for(const {from,to,u,v}of ordered){
        if(!within(limit)||trials>=30)break;check();
        const next=new Map(bestOwner);for(const id of u)next.set(id,to);for(const id of v)next.set(id,from);
        if(selettivo64){const sig=signature(next);if(seen64.has(sig)||useCache&&cache.has(sig)&&cache.get(sig)===null||overlapCerto(next)){if(input.diagnosticaRischio64===true)diag64.prefiltri++;continue;}seen64.add(sig);}
        trials++;if(input.diagnosticaRischio64===true)diag64.trials++;

        if(tenta(next,null,false,true)){moved=true;break;}
      }
      if(!moved)return;
    }
  }

  function miglioraPosizionamenti73(cap){
    if(!posConfig||!portoConfig?.regimeCompleto)return;
    posDiag.primaMetri=metriVuoto73(best.piano.byDriver,posConfig);if(posDiag.primaMetri==null)return;
    const tried=new Set();while(within(cap)&&posDiag.tentati<30){check();const frozen=new Set([...protectedIds,...best.rotazioni.flatMap(r=>[r.sgancio,r.aggancio]),...T.flatMap(t=>t.porto73?.viaggioSuccessivo?[t.id,t.porto73.viaggioSuccessivo]:[])]);
      const opts=candidatiPosizionamento73({groups:best.piano.byDriver,righe:best.economia.righe,fasce:portoConfig.fasce,dist:posConfig,protetti:frozen,posizioni:best.porto73.posizioni,check,massimo:200});let moved=false;
      for(const q of opts){if(!within(cap)||posDiag.tentati>=30)break;check();const next=new Map(bestOwner);for(const id of q.u)next.set(id,q.b);for(const id of q.v)next.set(id,q.a);const sig=signature(next);if(tried.has(sig))continue;tried.add(sig);posDiag.tentati++;if(tenta(next,null,true,false,true)){posDiag.mosse++;moved=true;break;}}
      if(!moved)break;
    }
  }

  function miglioraPorto73(cap){
    if(!portoConfig)return;
    const visited=new Set();
    while(within(cap)){
      let improved=false;
      for(const slot of best.porto73.posizioni){
        if(!within(cap))break;
        if(slot.viaggi.some(id=>protectedIds.has(id)))continue;
        // A whole verified position moves together, never individual
        // containers to create two €15 credits for one position.
        for(const d of orderDrivers(slot.viaggi).slice(0,12)){
          if(!within(cap))break;if(d===slot.autista)continue;
          const next=new Map(bestOwner);for(const id of slot.viaggi)next.set(id,d);
          const k=signature(next);if(visited.has(k))continue;visited.add(k);
          if(tenta(next)){mossePorto73++;improved=true;break;}
        }
        if(improved)break;
      }
      if(!improved)break;
    }
  }
  try{
    check();const C=candidatiRotazioni(T.filter(t=>!operativi.has(t.id)),drivers,{...opts,confermati:realLocks,escludiRotazioni:esclusiRotazioni,checkTempo:check});
    const M=abbinaRotazioni(C,{checkTempo:check});massimoAbbinabile=M.length;candidatiInAttesa=M.filter(c=>c.stato==='in_attesa_cliente').map(c=>({sgancio:c.sgancio,aggancio:c.aggancio,stato:c.stato}));
    const ready=C.filter(c=>c.stato==='da_programmare'),matching=abbinaRotazioni(ready,{checkTempo:check});
    const ordered=[...matching,...ready.filter(x=>!matching.includes(x))].sort((a,b)=>{
      const newly=c=>Number(!bestOwner.has(c.sgancio))+Number(!bestOwner.has(c.aggancio));
      return Number(matching.includes(b))-Number(matching.includes(a))||newly(b)-newly(a)||a.ammessi.length-b.ammessi.length||a.attesa-b.attesa||cmp(chiave(a),chiave(b));
    });
    for(const c of ordered){if(!within(limite(.38)))break;tryPair(c,limite(.38));}
    // Links may involve two different drivers: physical pairing only after
    // independent validation, never treating a customer's note as a lock.
    for(const n of note){if(!within(limite(.50)))break;for(const d of orderDrivers([n.sgancio,n.aggancio]).slice(0,8)){
      if(!within(limite(.50)))break;check();if(protectedIds.has(n.sgancio)&&bestOwner.get(n.sgancio)!==d||protectedIds.has(n.aggancio)&&bestOwner.get(n.aggancio)!==d)continue;const next=new Map(bestOwner);next.set(n.sgancio,d);next.set(n.aggancio,d);if(tenta(next,chiave(n)))break;
    }}
    // Compound pairing receives an explicit early share, rather than only
    // the scraps left by the last fairness pass.
    for(const c of ordered){if(!within(limite(.65)))break;tryPair(c,limite(.65),true);}
    // Give residual operational capacity its own budget; prefer verified
    // availability/low known daily balance, not arbitrary driver ID.
    if(!capConfig)for(const u of [...best.piano.unassigned].sort((a,b)=>(prior[by.get(a.id)?.priorita]??1)-(prior[by.get(b.id)?.priorita]??1)||order(by.get(a.id),by.get(b.id)))){
      if(!within(limite(.75)))break;if(operativi.has(u.id)||bestOwner.has(u.id))continue;for(const d of orderDrivers([u.id]).slice(0,12)){if(!within(limite(.75)))break;check();const next=new Map(bestOwner);next.set(u.id,d);if(tenta(next))break;}
    }
    if(portoConfig&&within(limite(.87)))miglioraPorto73(Math.min(limite(.87),tentativi+30));
    // A guaranteed portion stays for the fairness pass, ordered by economic
    // gap rather than the old lexicographic driver loop.
    for(let pass=0;pass<2;pass++){if(!within(limite(.94)))break;check();if(!riequilibra(limite(.94)))break;}
    // Bounded compound moves: one nearby unit may exchange with one of
    // the original pair owners, retaining every trip and all frozen locks.
    for(const c of ordered){if(!within(limite(.96)))break;tryPair(c,limite(.96),true);}
    if(within(limite(.96)))riequilibra(limite(.96));
    if(within(capPrima))riduciVuoto(capPrima);
    if(profiloRischio63){if(input.diagnosticaRischio64===true)diag64.budgetPrima=maxTentativi-tentativi;primaRischio63=rischioDi63(best);if(within(capPrima))riduciRischio63(capPrima);}
    if(posConfig&&portoConfig?.regimeCompleto&&within(capFinale))miglioraPosizionamenti73(capFinale);
    if(posConfig)posDiag.dopoMetri=metriVuoto73(best.piano.byDriver,posConfig);
    if(capConfig&&within(maxTentativi)){
      capDiag.primaMetri=metriVuoto73(best.piano.byDriver,posConfig);
      const pending=best.piano.unassigned.filter(u=>!operativi.has(u.id)&&!bestOwner.has(u.id)).map(u=>by.get(u.id));
      for(const {t} of ordinaCapacita73({trips:pending,groups:best.piano.byDriver,righe:best.economia.righe,config:capConfig,ammesso:(d,t)=>eleggibile(t.id,d.id),priorita:t=>prior[t.priorita]??1,check})){
      if(!within(maxTentativi)||capDiag.tentati>=50)break;
      for(const q of candidatiCapacita73({trip:t,groups:best.piano.byDriver,righe:best.economia.righe,config:capConfig,ammesso:d=>eleggibile(t.id,d.id)})){
        if(!within(maxTentativi)||capDiag.tentati>=50)break;
        check();const next=new Map(bestOwner);next.set(t.id,q.autista);capDiag.tentati++;
        if(tenta(next,null,false,false,false,true))break;
      }
      }
    }
    if(tentativi>=maxTentativi)scaduto=true;
  }catch(e){if(e===budgetError)scaduto=true;else{errore=String(e.message);best=base;bestOwner=new Map(owner);alternative=null;moves=0;mosseVuoto=0;mosseRischio63=0;mossePorto73=0;posDiag.mosse=0;posDiag.primaMetri=null;capDiag.recuperati=0;capDiag.primaMetri=null;posDiag.dopoMetri=null;}}
  // Verifica indipendente della partizione e delle assegnazioni prima di
  // riconsegnare la proposta. Una anomalia torna solo alla base convalidata.
  const ricercaMs=now()-searchStart,verificaStart=now();
  try{
    const final=valutaPiano(bestOwner,reasons);if(!final||final.kpi.assigned+final.kpi.unassigned!==T.length)throw Error('Partizione finale non valida');
    const checked=descrivi(final,bestOwner);if(JSON.stringify(checked.metriche)!==JSON.stringify(best.metriche)||JSON.stringify(checked.rotazioni)!==JSON.stringify(best.rotazioni)||JSON.stringify(checked.economia)!==JSON.stringify(best.economia)||portoConfig&&JSON.stringify(checked.porto73)!==JSON.stringify(best.porto73))throw Error('Convalida non ripetibile');if(mosseRischio63&&JSON.stringify(valutaRischio63(checked.piano,profiloRischio63))!==JSON.stringify(rischioDi63(best)))throw Error('Stress finale non ripetibile');best=checked;
  }catch(e){errore=String(e.message);alternative=null;moves=0;mosseVuoto=0;mosseRischio63=0;mossePorto73=0;primaRischio63=null;posDiag.mosse=0;posDiag.primaMetri=null;capDiag.recuperati=0;capDiag.primaMetri=null;posDiag.dopoMetri=null;
    try{const fallback=valutaPiano(owner,reasons);if(!fallback)throw Error('Base non riconvalidabile');const checked=descrivi(fallback,owner);if(JSON.stringify(checked.metriche)!==JSON.stringify(base.metriche)||JSON.stringify(checked.rotazioni)!==JSON.stringify(base.rotazioni)||JSON.stringify(checked.economia)!==JSON.stringify(base.economia)||portoConfig&&JSON.stringify(checked.porto73)!==JSON.stringify(base.porto73))throw Error('Base cambiata durante la verifica');best=checked;}catch(f){return fail('NESSUNA_BASE_RICONVALIDABILE',String(f.message));}
  }
  if(posConfig){if(posDiag.dopoMetri==null)posDiag.dopoMetri=metriVuoto73(best.piano.byDriver,posConfig);if(posDiag.primaMetri==null)posDiag.primaMetri=posDiag.dopoMetri;}
  if(capConfig){capDiag.dopoMetri=metriVuoto73(best.piano.byDriver,posConfig);if(capDiag.primaMetri==null)capDiag.primaMetri=capDiag.dopoMetri;}
  const rischioFinale63=profiloRischio63?valutaRischio63(best.piano,profiloRischio63):null;
  // An optional trade-off is never allowed to invalidate the checked plan.
  try{if(alternative)alternative=completaDescrizione(alternative);}catch{alternative=null;}
  return {ok:true,stato:moves?'proposta':'fallback',motivo:errore?'ERRORE_RICERCA':scaduto?'LIMITE_RICERCA':moves?'MIGLIORAMENTO_CONVALIDATO':'NESSUN_MIGLIORAMENTO_SICURO',errore,bozza:true,daVerificare:true,baseRiparata:repaired,riparazioneEsaurita,nonRiprogrammati,base,...best,alternativaDaValutare:alternative,scartiRicerca:scarti,...(portoConfig?{mossePorto73,scartiPorto73}:{}),...(Object.keys(scartiExtra).length?{scartiExtra}:{}),mosseVuoto,...(posConfig?{posizionamenti73:posDiag}:{}),...(capConfig?{capacita73:capDiag}:{}),...(profiloRischio63?{rischio63:rischioFinale63,primaRischio63,mosseRischio63,...(input.diagnosticaRischio64===true?{diagnostica64:diag64}: {})}:{}),massimoAbbinabile,candidatiInAttesa,tentativi,valutazioniEffettive,riusoSequenze,moves,tempoPreparazioneMs:baseMs,tempoRicercaMs:ricercaMs,tempoVerificaFinaleMs:now()-verificaStart,tempoEsaurito:scaduto};
}
