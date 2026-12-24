/** V7.2 Fase 4 - orchestratore di proposte offline. Non approva, non salva,
 * non importa cloud. Un fallback è restituito solo dopo convalida effettiva. */
import { normalizeTrip, dayIndex, dayToDate, legalSummary, planTrips } from './engine.js';
import { vincoliSemirimorchio, completaPiano } from './autisti.js';
import { suggerisci, firma } from './assign53.mjs';
import { valutaDisponibilita72, giornateUtili72 } from './disponibilita72.mjs';
import { candidatiRotazioni, abbinaRotazioni, riconosciRotazioni72, attesaRotazione72 } from './rotazioni72.mjs';
import { calcolaEconomia72, navetteDaPiano72, fabbisogno72, raggiungibilita72 } from './economia72.mjs';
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
function migliore(c,b,gate){
  const x=c.metriche,y=b.metriche;
  if(gate.logistico)return true;
  if(x.assegnati!==y.assegnati)return x.assegnati>y.assegnati;
  if(x.rotazioniProposte!==y.rotazioniProposte)return x.rotazioniProposte>y.rotazioniProposte;
  if(c.pressioneCents!=null&&b.pressioneCents!=null&&c.pressioneCents!==b.pressioneCents)return c.pressioneCents<b.pressioneCents;
  if(gate.parziale){const {X,Y}=gate.parziale;
    if(!stesso(X.dispersione,Y.dispersione))return X.dispersione<Y.dispersione;
    if(!stesso(X.minimo,Y.minimo))return X.minimo>Y.minimo;
    if(X.subtotal!==Y.subtotal)return X.subtotal>Y.subtotal;
  }else{
    if(!stesso(x.dispersioneCents,y.dispersioneCents))return x.dispersioneCents<y.dispersioneCents;
    if(!stesso(x.minimoGiornoCents,y.minimoGiornoCents))return x.minimoGiornoCents>y.minimoGiornoCents;
    if(x.nettoCents!==y.nettoCents)return x.nettoCents>y.nettoCents;
  }
  return x.vuotoMin<y.vuotoMin||(x.vuotoMin===y.vuotoMin&&x.attesaMin<y.attesaMin);
}

export function piano72(input){
  const {trips,drivers,env,cfg,oggi,confermati={},economia={},statoNumero={},tempoMs=5000,maxTentativi=250,maxVuotoAggiuntivoMin=0,maxTempoRiparazioneMs=5000}=input;
  const now=()=>performance.now(),inizio=now();
  if(!validDate(oggi)||!Number.isFinite(tempoMs)||tempoMs<0||!Number.isSafeInteger(maxTentativi)||maxTentativi<0||!Number.isFinite(maxVuotoAggiuntivoMin)||maxVuotoAggiuntivoMin<0||!Number.isFinite(maxTempoRiparazioneMs)||maxTempoRiparazioneMs<0)throw Error('Parametri ricerca non validi');
  ids(trips,'viaggi');const D=ids(drivers,'autisti');
  const nonRiprogrammati=trips.filter(t=>fuori(t)||validDate(t.data)&&t.data<oggi).map(t=>({id:t.id,stato:t.esec??'passato',autista:t.autista??null}));
  const esclusi=new Set(nonRiprogrammati.map(t=>t.id)),T=trips.filter(t=>!esclusi.has(t.id)).map(normalizeTrip).sort(order),by=ids(T,'richieste');
  const date=[...new Set(T.map(t=>t.data).filter(validDate))].sort();
  const viaggiEseguiti= [...trips.filter(t=>['completato','in_viaggio','sganciato','pronto_agganciare','da_riconsegnare'].includes(t.esec)),...(input.viaggiEseguiti??[])];
  // Eventi ripetuti vengono deduplicati nel modulo storico; evitare di
  // importare o ripianificare viaggi effettivi dal modulo di produzione.
  const opts={...input,viaggiEseguiti,statoNumero};
  const available=drivers.map(d=>({id:d.id,giorni:giornateUtili72(d,date,opts)})).filter(d=>d.giorni.utiliPotenziali>0);
  const operativi=ids(input.esclusioniOperative??[],'esclusioni operative');
  const locks=new Map(),fixedTime=new Map();
  const fail=(motivo,detail)=>({ok:false,stato:'no_go',motivo,dettaglio:detail??null,piano:null,nonRiprogrammati,richieste:T.map(t=>t.id),daVerificare:true,bozza:true});
  for(const t of T){const l=lookup(confermati,t.id);if(t.approvato===true&&!(l??t.autista))return fail('BLOCCO_SENZA_AUTISTA',t.id);if(l!=null&&t.approvato===true&&t.autista&&t.autista!==l)return fail('BLOCCO_INCOERENTE',t.id);if(l!=null||t.approvato===true){const owner=l??t.autista;if(!D.has(owner))return fail('AUTISTA_BLOCCATO_MANCANTE',t.id);locks.set(t.id,owner);}}
  const note=economia.rotazioniNote??[],notedIds=new Set(),notePerTrip=new Map();
  const norm=x=>String(x??'').normalize('NFC').trim().replace(/\s+/gu,' ').toUpperCase();
  for(const r of note){const a=by.get(r.sgancio),b=by.get(r.aggancio);if(!meta(r)||!a||!b||r.sgancio===r.aggancio||notedIds.has(r.sgancio)||notedIds.has(r.aggancio)||a.dh||b.dh||a.merged||b.merged||a.tipo!=='sgancio'||a.recupero||b.tipo!=='diretto'||!b.recupero||!norm(a.cliente)||norm(a.cliente)!==norm(b.cliente)||!a.destinazione||a.destinazione!==b.ritiro||a.data!==b.data||a.start==null||b.start==null||a.start>=b.start)return fail('ROTAZIONE_NOTA_INCOERENTE');notedIds.add(r.sgancio);notedIds.add(r.aggancio);notePerTrip.set(r.sgancio,r);notePerTrip.set(r.aggancio,r);}
  // Un legame verificato attesta l'associazione cliente, non autorizza né
  // congela un autista. Le eventuali dipendenze operative sono distinte.
  const legame=(gs,n)=>{const a=gs.find(g=>g.trips.some(t=>t.id===n.sgancio)),b=gs.find(g=>g.trips.some(t=>t.id===n.aggancio)),s=a?.ev.per.find(p=>p.id===n.sgancio),h=b?.ev.per.find(p=>p.id===n.aggancio);const fisica=!!(s&&h&&a.driver.id===b.driver.id&&attesaRotazione72(a.ev,by.get(n.sgancio),by.get(n.aggancio))!=null);const coerente=!!(s&&h&&s.end<=h.start&&h.begin<=h.start&&Math.floor(h.end/1440)===Math.floor(h.start/1440)&&Math.floor(s.end/1440)===Math.floor(h.start/1440)&&(!a||!b||a.driver.id!==b.driver.id||fisica));return {a:a?.driver.id,b:b?.driver.id,coerente,fisica};};
  const dipendenzeOK=gs=>note.every(n=>{if(n.dipendenzaOperativa!==true)return true;const l=legame(gs,n);return !l.b||l.coerente;});
  let originale;
  try{originale=input.pianoBase??creaBase71({...input,trips:T,confermati:locks,tuttiViaggi:[...new Map(viaggiEseguiti.map(t=>[t.id,t])).values()]});}catch(e){return fail('BASE71_NON_DISPONIBILE',String(e.message));}
  // La partizione del piano legacy deve corrispondere alle richieste. Nessuna
  // correzione silenziosa di input stantio o conti doppi.
  let baseOwner=new Map(),baseUn=new Map();
  try{
    const B=ids(originale.byDriver.map(g=>g.driver),'autisti base');if([...B.keys()].some(id=>!D.has(id)))return fail('BASE_INCOERENTE','Autista estraneo');
    for(const g of originale.byDriver)for(const t of g.trips){const raw=by.get(t.id);if(!raw||baseOwner.has(t.id))return fail('BASE_INCOERENTE','Richiesta mancante o duplicata: '+t.id);baseOwner.set(t.id,g.driver.id);if(locks.has(t.id)){if(firma(raw)!==firma(normalizeTrip(t))||raw.cliente!==t.cliente||Boolean(raw.dh)!==Boolean(t.dh)||Boolean(raw.recupero)!==Boolean(t.recupero))return fail('VIAGGIO_BLOCCATO_MODIFICATO',t.id);const p=g.ev?.per?.find(p=>p.id===t.id);if(locks.get(t.id)!==g.driver.id||!Number.isFinite(p?.begin)||!Number.isFinite(p?.end))return fail('ORARIO_BLOCCATO_NON_VERIFICABILE',t.id);fixedTime.set(t.id,{begin:p.begin,end:p.end});}}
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
    return {driver:d,trips:ts,ev:r.ev,disponibilita:{stato:r.stato,avvisi:r.avvisi}};
  };
  const seqCache=new Map();let riusoSequenze=0;
  function valutaPiano(owner,reasons,check=()=>{},previous=null,cacheSequenze=false){
    const group=new Map(drivers.map(d=>[d.id,[]]));for(const [id,d]of owner){if(!by.has(id)||!D.has(d))return null;group.get(d).push(by.get(id));}
    if([...locks].some(([id,d])=>owner.get(id)!==d))return null;
    const old=new Map((previous?.byDriver??[]).map(g=>[g.driver.id,g]));
    const gs=[];for(const d of [...drivers].sort((a,b)=>cmp(a.id,b.id))){check();const ts=group.get(d.id).sort(order),prev=old.get(d.id);const reuse=prev&&ts.length===prev.trips.length&&ts.every((t,i)=>t.id===prev.trips[i].id);let g;if(reuse)g=prev;else if(cacheSequenze&&!input.ammessoOperativo){const k=JSON.stringify([d.id,ts.map(t=>t.id)]);if(seqCache.has(k)){g=seqCache.get(k);riusoSequenze++;}else{g=seq(d,ts);if(seqCache.size<4000)seqCache.set(k,g);}}else g=seq(d,ts);if(!g)return null;gs.push(g);}
    if(!dipendenzeOK(gs))return null;
    const unassigned=T.filter(t=>!owner.has(t.id)).map(t=>({id:t.id,code:operativi.get(t.id)?.code??reasons.get(t.id)?.code??'CAPACITA72',reason:operativi.get(t.id)?.reason??reasons.get(t.id)?.reason??'Nessuna sequenza convalidata nella ricerca disponibile'}));
    return {cfg,byDriver:gs,unassigned,legal:legalSummary(gs,cfg),kpi:{trips:T.length,assigned:owner.size,unassigned:unassigned.length,emptyMin:gs.reduce((n,g)=>n+g.ev.empty,0)}};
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
      for(const d of drivers){const raw=T.filter(t=>baseOwner.get(t.id)===d.id).sort(order),locked=raw.filter(t=>locks.has(t.id));const g=seq(d,raw)??seq(d,locked);if(!g)return fail('BASE_CON_BLOCCHI_NON_CONVALIDABILI');groups.set(d.id,g);for(const t of g.trips)owner.set(t.id,d.id);}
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
      const provati=new Set();
      try{
        // Dare precedenza alla dipendenza operativa, non alla sola nota.
        for(const n of note.filter(n=>n.dipendenzaOperativa===true)){repairCheck();riparaLegame(n);provati.add(chiave(n));}
        for(const t of richieste){repairCheck();if(owner.has(t.id)||operativi.has(t.id))continue;const n=notePerTrip.get(t.id);if(n&&!provati.has(chiave(n))){riparaLegame(n);provati.add(chiave(n));if(owner.has(t.id))continue;}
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
  function descrivi(p,asg,checkTempo,soloSintesi=false){
    const auto=riconosciRotazioni72(p,{...opts,escludiRotazioni:notedIds,checkTempo});
    const noteValutate=note.map(n=>{const l=legame(p.byDriver,n),numero=lookup(statoNumero,n.aggancio),pronto=numero==='comunicato'||numero==null&&n.numeroComunicazioneVerificata===true;const stato=!l.coerente?'da_verificare':pronto&&['da_programmare','confermata'].includes(n.stato)?n.stato:'in_attesa_cliente';return {...n,autista:l.fisica?l.a:undefined,autisti:{sgancio:l.a??null,aggancio:l.b??null},legameEconomico:true,coerente:l.coerente,fisica:l.fisica,stato,motivo:!l.coerente?'LEGAME_ECONOMICO_DA_VERIFICARE':undefined};});
    const rotazioni=[...noteValutate,...auto];
    // In una nuova proposta, le navette vanno sempre rilette dalla sequenza
    // appena convalidata, non copiate dalla valutazione precedente.
    const eco=calcolaEconomia72({trips:T,assegnazioni:Object.fromEntries(asg),confermati:realLocks,tariffe:economicInput.tariffe??[],regoleRotazione:economicInput.regoleRotazione??[],rotazioni,navette:navetteDaPiano72(p),statoNavetta:economicInput.statoNavetta??[],oggi});
    const sintesi={piano:p,assegnazioni:Object.fromEntries(asg),rotazioni,economia:eco,metriche:metriche(p,eco,drivers,available,rotazioni)};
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
  function tenta(next,required=null){
    check();
    // Una proposta non deve far sparire viaggi già assegnati.
    if([...bestOwner.keys()].some(id=>!next.has(id)))return false;
    const key=signature(next);if(key===signature(bestOwner))return false;let c=cache.get(key);
    if(!useCache||!cache.has(key)){tentativi++;valutazioniEffettive++;const p=valutaPiano(next,reasons,()=>{if(now()-searchStart>=tempoMs)throw budgetError;},input.ammessoOperativo?null:best.piano,true);c=p?descrivi(p,next,()=>{if(now()-searchStart>=tempoMs)throw budgetError;},true):null;cache.set(key,c);}
    if(!c)return false;const pairs=new Set(c.rotazioni.filter(r=>r.fisica!==false&&(r.coerente!==false)).map(chiave));
    const links=new Set(c.rotazioni.filter(r=>r.legameEconomico&&r.coerente).map(chiave));
    if([...protectedPairs()].some(k=>!pairs.has(k))||best.rotazioni.some(r=>r.legameEconomico&&r.coerente&&!links.has(chiave(r)))||required&&!pairs.has(required))return false;
    const gate=gatePreferenza(c,best,base,maxVuotoAggiuntivoMin,available);
    if(gate&&migliore(completaDescrizione(c),best,gate)){best=c;bestOwner=next;moves++;return true;}
    if(c.metriche.rotazioniProposte>base.metriche.rotazioniProposte&&c.metriche.assegnati>=base.metriche.assegnati&&c.metriche.ritardi<=base.metriche.ritardi&&c.metriche.minutiRitardo<=base.metriche.minutiRitardo&&c.metriche.vuotoMin<=base.metriche.vuotoMin+maxVuotoAggiuntivoMin){
      if(!alternative||c.metriche.rotazioniProposte>alternative.metriche.rotazioniProposte||c.metriche.rotazioniProposte===alternative.metriche.rotazioniProposte&&c.metriche.vuotoMin<alternative.metriche.vuotoMin)alternative={...completaDescrizione(c),motivo:c.metriche.nettoCents==null||base.metriche.nettoCents==null?'COMPENSI_DA_VERIFICARE':c.metriche.nettoCents<base.metriche.nettoCents?'NETTO_INFERIORE':'TRADE_OFF_ECONOMICO_DA_VERIFICARE'};
    }
    return false;
  }
  // Every phase has a reserved budget. The old first exhaustive rotation
  // loop spent all attempts before the fair distribution pass could run.
  const limite=f=>Math.max(1,Math.floor(maxTentativi*f));
  const within=n=>tentativi<n&&tentativi<maxTentativi;
  const saldo=()=>bilancio(best,available).per;
  const load=id=>best.piano.byDriver.find(g=>g.driver.id===id)?.trips.length??0;
  function orderDrivers(unit,allowed=drivers.map(d=>d.id)){
    const B=saldo(),owners=new Set(unit.map(id=>bestOwner.get(id)).filter(Boolean));
    return [...new Set(allowed)].sort((a,b)=>{
      // Prefer one-owner moves for pairs, then least compensated known
      // recipient; workload is a logistical tie-breaker, not a monetary guess.
      const keepA=unit.filter(id=>bestOwner.get(id)===a).length,keepB=unit.filter(id=>bestOwner.get(id)===b).length;
      const ma=B.get(a)?.media,mb=B.get(b)?.media;
      return (unit.length>1?keepB-keepA:0)||(ma!=null&&mb!=null?ma-mb:ma!=null?-1:mb!=null?1:0)||load(a)-load(b)||cmp(a,b);
    });
  }
  function unitsCorrenti(){
    const paired=new Set(),units=[];
    for(const r of best.rotazioni){if(r.fisica===false||!bestOwner.has(r.sgancio)||!bestOwner.has(r.aggancio)||bestOwner.get(r.sgancio)!==bestOwner.get(r.aggancio))continue;paired.add(r.sgancio);paired.add(r.aggancio);if(!protectedIds.has(r.sgancio)&&!protectedIds.has(r.aggancio))units.push([r.sgancio,r.aggancio]);}
    for(const t of T)if(bestOwner.has(t.id)&&!paired.has(t.id)&&!protectedIds.has(t.id))units.push([t.id]);return units;
  }
  function tryPair(c,cap,compound=false){
    if(c.stato!=='da_programmare'||best.rotazioni.some(r=>(r.sgancio===c.sgancio||r.aggancio===c.aggancio)&&r.fisica!==false&&r.coerente!==false&&r.stato!=='da_verificare'))return false;
    const pair=[c.sgancio,c.aggancio],allowed=orderDrivers(pair,c.ammessi.map(x=>x.id)),key=chiave(c);
    // The full plan, not an isolated pair, decides feasibility. Limit the
    // direct alternatives per pair to share the budget across all requests.
    for(const d of allowed.slice(0,8)){if(!within(cap))break;check();const next=new Map(bestOwner);for(const id of pair)next.set(id,d);if(tenta(next,key))return true;}
    if(!compound)return false;
    const sources=[...new Set(pair.map(id=>bestOwner.get(id)).filter(Boolean))];
    for(const d of allowed.slice(0,4)){if(!within(cap))break;
      const around=unitsCorrenti().filter(u=>u.every(id=>bestOwner.get(id)===d&&!pair.includes(id))&&u.some(id=>by.get(id)?.data===by.get(pair[0])?.data))
        .sort((a,b)=>Math.min(...a.map(id=>Math.abs(by.get(id).start-by.get(pair[0]).start)))-Math.min(...b.map(id=>Math.abs(by.get(id).start-by.get(pair[0]).start)))).slice(0,3);
      for(const u of around)for(const source of sources.filter(id=>id!==d)){if(!within(cap))return false;check();const next=new Map(bestOwner);for(const id of pair)next.set(id,d);for(const id of u)next.set(id,source);if(tenta(next,key))return true;}
    }
    return false;
  }
  function riequilibra(cap){
    const R=saldo(),rows=new Map(best.economia.righe.map(r=>[r.id,r]));
    const amount=u=>u.every(id=>rows.get(id)?.nettoCents!=null)?u.reduce((n,id)=>n+rows.get(id).nettoCents,0):null;
    const units=unitsCorrenti().sort((a,b)=>{
      const x=R.get(bestOwner.get(a[0]))?.media,y=R.get(bestOwner.get(b[0]))?.media;
      return (y??-1)-(x??-1)||(amount(b)??-1)-(amount(a)??-1)||cmp(a[0],b[0]);
    });
    let changed=false;
    for(const u of units){if(!within(cap))break;check();const from=bestOwner.get(u[0]);const fromRate=saldo().get(from)?.media;
      const targets=orderDrivers(u).filter(d=>d!==from);
      for(const d of targets.slice(0,6)){if(!within(cap))break;check();
        const toRate=saldo().get(d)?.media;
        if(fromRate!=null&&toRate!=null&&fromRate<toRate&&amount(u)>0)continue;
        const next=new Map(bestOwner);for(const id of u)next.set(id,d);if(tenta(next)){changed=true;break;}
        const others=units.filter(v=>v!==u&&v.every(id=>bestOwner.get(id)===d)&&v.some(id=>by.get(id)?.data===by.get(u[0])?.data))
          .sort((a,b)=>(amount(a)??Infinity)-(amount(b)??Infinity)||cmp(a[0],b[0])).slice(0,2);
        for(const v of others){if(!within(cap))break;check();const sw=new Map(bestOwner);for(const id of u)sw.set(id,d);for(const id of v)sw.set(id,from);if(tenta(sw)){changed=true;break;}}
      }
    }
    return changed;
  }
  try{
    check();const C=candidatiRotazioni(T.filter(t=>!operativi.has(t.id)),drivers,{...opts,confermati:realLocks,escludiRotazioni:notedIds,checkTempo:check});
    const M=abbinaRotazioni(C,{checkTempo:check});massimoAbbinabile=M.length;candidatiInAttesa=M.filter(c=>c.stato==='in_attesa_cliente').map(c=>({sgancio:c.sgancio,aggancio:c.aggancio,stato:c.stato}));
    const ready=C.filter(c=>c.stato==='da_programmare'),matching=abbinaRotazioni(ready,{checkTempo:check});
    const ordered=[...matching,...ready.filter(x=>!matching.includes(x))].sort((a,b)=>{
      const newly=c=>Number(!bestOwner.has(c.sgancio))+Number(!bestOwner.has(c.aggancio));
      return Number(matching.includes(b))-Number(matching.includes(a))||newly(b)-newly(a)||a.ammessi.length-b.ammessi.length||a.attesa-b.attesa||cmp(chiave(a),chiave(b));
    });
    for(const c of ordered){if(!within(limite(.40)))break;tryPair(c,limite(.40));}
    // Links may involve two different drivers: physical pairing only after
    // independent validation, never treating a customer's note as a lock.
    for(const n of note){if(!within(limite(.55)))break;for(const d of orderDrivers([n.sgancio,n.aggancio]).slice(0,8)){
      if(!within(limite(.55)))break;check();if(protectedIds.has(n.sgancio)&&bestOwner.get(n.sgancio)!==d||protectedIds.has(n.aggancio)&&bestOwner.get(n.aggancio)!==d)continue;const next=new Map(bestOwner);next.set(n.sgancio,d);next.set(n.aggancio,d);if(tenta(next,chiave(n)))break;
    }}
    // Give residual operational capacity its own budget; prefer verified
    // availability/low known daily balance, not arbitrary driver ID.
    for(const u of [...best.piano.unassigned].sort((a,b)=>(prior[by.get(a.id)?.priorita]??1)-(prior[by.get(b.id)?.priorita]??1)||order(by.get(a.id),by.get(b.id)))){
      if(!within(limite(.70)))break;if(operativi.has(u.id)||bestOwner.has(u.id))continue;for(const d of orderDrivers([u.id]).slice(0,12)){if(!within(limite(.70)))break;check();const next=new Map(bestOwner);next.set(u.id,d);if(tenta(next))break;}
    }
    // A guaranteed portion stays for the fairness pass, ordered by economic
    // gap rather than the old lexicographic driver loop.
    for(let pass=0;pass<2;pass++){if(!within(limite(.90)))break;check();if(!riequilibra(limite(.90)))break;}
    // Bounded compound moves: one nearby unit may exchange with one of
    // the original pair owners, retaining every trip and all frozen locks.
    for(const c of ordered){if(!within(maxTentativi))break;tryPair(c,maxTentativi,true);}
    if(within(maxTentativi))riequilibra(maxTentativi);
    if(tentativi>=maxTentativi)scaduto=true;
  }catch(e){if(e===budgetError)scaduto=true;else{errore=String(e.message);best=base;bestOwner=new Map(owner);alternative=null;moves=0;}}
  // Verifica indipendente della partizione e delle assegnazioni prima di
  // riconsegnare la proposta. Una anomalia torna solo alla base convalidata.
  const ricercaMs=now()-searchStart,verificaStart=now();
  try{
    const final=valutaPiano(bestOwner,reasons);if(!final||final.kpi.assigned+final.kpi.unassigned!==T.length)throw Error('Partizione finale non valida');
    const checked=descrivi(final,bestOwner);if(JSON.stringify(checked.metriche)!==JSON.stringify(best.metriche)||JSON.stringify(checked.rotazioni)!==JSON.stringify(best.rotazioni)||JSON.stringify(checked.economia)!==JSON.stringify(best.economia))throw Error('Convalida non ripetibile');best=checked;
  }catch(e){errore=String(e.message);alternative=null;moves=0;
    try{const fallback=valutaPiano(owner,reasons);if(!fallback)throw Error('Base non riconvalidabile');const checked=descrivi(fallback,owner);if(JSON.stringify(checked.metriche)!==JSON.stringify(base.metriche)||JSON.stringify(checked.rotazioni)!==JSON.stringify(base.rotazioni)||JSON.stringify(checked.economia)!==JSON.stringify(base.economia))throw Error('Base cambiata durante la verifica');best=checked;}catch(f){return fail('NESSUNA_BASE_RICONVALIDABILE',String(f.message));}
  }
  return {ok:true,stato:moves?'proposta':'fallback',motivo:errore?'ERRORE_RICERCA':scaduto?'LIMITE_RICERCA':moves?'MIGLIORAMENTO_CONVALIDATO':'NESSUN_MIGLIORAMENTO_SICURO',errore,bozza:true,daVerificare:true,baseRiparata:repaired,riparazioneEsaurita,nonRiprogrammati,base,...best,alternativaDaValutare:alternative,massimoAbbinabile,candidatiInAttesa,tentativi,valutazioniEffettive,riusoSequenze,moves,tempoPreparazioneMs:baseMs,tempoRicercaMs:ricercaMs,tempoVerificaFinaleMs:now()-verificaStart,tempoEsaurito:scaduto};
}
