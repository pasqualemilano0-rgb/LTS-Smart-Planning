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
function metriche(p,eco,drivers,date,opts,rotazioni){
  const owners=new Map(p.byDriver.flatMap(g=>g.trips.map(t=>[t.id,g.driver.id]))),fisiche=rotazioni.filter(r=>owners.get(r.sgancio)===owners.get(r.aggancio));
  const counts=p.byDriver.flatMap(g=>g.ev.per.map(x=>Math.max(0,x.begin-x.start)));
  const available=drivers.map(d=>({id:d.id,giorni:giornateUtili72(d,date,opts)})).filter(d=>d.giorni.utiliPotenziali>0);
  const by=new Map(drivers.map(d=>[d.id,0]));for(const r of eco.righe.filter(r=>!r.completato)){if(r.nettoCents==null)by.set(r.autista,null);else if(by.get(r.autista)!=null)by.set(r.autista,by.get(r.autista)+r.nettoCents);}
  const rates=available.map(d=>by.get(d.id)==null?null:by.get(d.id)/d.giorni.utiliPotenziali);
  const all=rates.every(x=>x!=null),mean=all&&rates.length?rates.reduce((a,b)=>a+b,0)/rates.length:null;
  return {assegnati:counts.length,nonAssegnati:p.unassigned.length,ritardi:counts.filter(x=>x>0).length,minutiRitardo:counts.reduce((a,b)=>a+b,0),vuotoMin:p.byDriver.reduce((n,g)=>n+g.ev.empty,0),attesaMin:p.byDriver.reduce((n,g)=>n+g.ev.wait,0),rotazioniProposte:fisiche.filter(r=>r.stato==='da_programmare'||r.stato==='confermata').length,rotazioniInAttesa:fisiche.filter(r=>r.stato==='in_attesa_cliente').length,legamiEconomiciAutistiDiversi:rotazioni.length-fisiche.length,nettoCents:eco.programmatoCents,trasferteLordeCents:eco.lordoTrasferteBozzeCents,trasferteNetteCents:eco.nettoTrasferteBozzeCents,dispersioneCents:mean==null?null:Math.sqrt(rates.reduce((n,x)=>n+(x-mean)**2,0)/rates.length),minimoGiornoCents:all&&rates.length?Math.min(...rates):null,autistiConGiorniPotenziali:available.length};
}

/** Preferenza lessicografica, non vincolo di legge o obiettivo di pagamento.
 * Guardrail prudente: nessun peggioramento del netto noto, minimo o dispersione
 * rispetto al piano convalidato; eventuale trade-off è riportato separatamente. */
function migliore(c,b,base,maxVuoto){
  const x=c.metriche,y=b.metriche,z=base.metriche;
  if(x.assegnati<y.assegnati||x.ritardi>y.ritardi||x.minutiRitardo>y.minutiRitardo||x.vuotoMin>z.vuotoMin+maxVuoto||x.rotazioniProposte<y.rotazioniProposte)return false;
  if(x.nettoCents==null||y.nettoCents==null||z.nettoCents==null||x.nettoCents<y.nettoCents||x.nettoCents<z.nettoCents)return false;
  if(x.dispersioneCents==null||z.dispersioneCents==null||x.dispersioneCents>z.dispersioneCents+1e-8||x.minimoGiornoCents<z.minimoGiornoCents-1e-8)return false;
  if(x.assegnati!==y.assegnati)return x.assegnati>y.assegnati;
  if(x.rotazioniProposte!==y.rotazioniProposte)return x.rotazioniProposte>y.rotazioniProposte;
  if(c.pressioneCents!=null&&b.pressioneCents!=null&&c.pressioneCents!==b.pressioneCents)return c.pressioneCents<b.pressioneCents;
  if(!stesso(x.dispersioneCents,y.dispersioneCents))return x.dispersioneCents<y.dispersioneCents;
  if(!stesso(x.minimoGiornoCents,y.minimoGiornoCents))return x.minimoGiornoCents>y.minimoGiornoCents;
  if(x.nettoCents!==y.nettoCents)return x.nettoCents>y.nettoCents;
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
  const operativi=ids(input.esclusioniOperative??[],'esclusioni operative');
  const locks=new Map(),fixedTime=new Map();
  const fail=(motivo,detail)=>({ok:false,stato:'no_go',motivo,dettaglio:detail??null,piano:null,nonRiprogrammati,richieste:T.map(t=>t.id),daVerificare:true,bozza:true});
  for(const t of T){const l=lookup(confermati,t.id);if(t.approvato===true&&!(l??t.autista))return fail('BLOCCO_SENZA_AUTISTA',t.id);if(l!=null&&t.approvato===true&&t.autista&&t.autista!==l)return fail('BLOCCO_INCOERENTE',t.id);if(l!=null||t.approvato===true){const owner=l??t.autista;if(!D.has(owner))return fail('AUTISTA_BLOCCATO_MANCANTE',t.id);locks.set(t.id,owner);}}
  const note=economia.rotazioniNote??[],notedIds=new Set();
  for(const r of note){if(!meta(r)||!by.has(r.sgancio)||!by.has(r.aggancio)||r.sgancio===r.aggancio||notedIds.has(r.sgancio)||notedIds.has(r.aggancio))return fail('ROTAZIONE_NOTA_INCOERENTE');notedIds.add(r.sgancio);notedIds.add(r.aggancio);}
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
    if([...notedIds].some(id=>!baseOwner.has(id)))return fail('ROTAZIONE_NOTA_NON_ASSEGNATA');
  }catch(e){return fail('BASE_INCOERENTE',String(e.message));}
  const noteOwners=new Map([...notedIds].map(id=>[id,baseOwner.get(id)]));
  const protectedIds=new Set([...locks.keys(),...notedIds]);
  const riprovabili=new Set(['CAPACITA','SEMIRIMORCHIO','DA_ASSEGNARE','VINCOLI72','CAPACITA72']);
  for(const [id,u]of baseUn)if(!riprovabili.has(u.code)&&!operativi.has(id))operativi.set(id,u);
  if([...operativi].some(([id,u])=>!by.has(id)||!u.code||!u.reason))return fail('ESCLUSIONE_OPERATIVA_NON_VALIDA');
  // Verifica di una sequenza intera, inclusi avvicinamento e attività pregresse.
  const seq=(d,ts)=>{
    if(ts.some(t=>operativi.has(t.id)||input.ammessoOperativo?.(d,t)===false))return null;
    const r=valutaDisponibilita72(d,ts,opts);if(!r.fattibile)return null;
    for(const t of ts){if(locks.has(t.id)){const p=r.ev.per.find(x=>x.id===t.id),f=fixedTime.get(t.id);if(locks.get(t.id)!==d.id||!f||p?.begin!==f.begin||p?.end!==f.end)return null;}if(noteOwners.has(t.id)&&noteOwners.get(t.id)!==d.id)return null;}
    // Controllo strutturale indipendente dalla dichiarazione ok del motore.
    const p=r.ev.per,s=r.ev.seg,nav=new Set();
    if(p.length!==ts.length||p.some((x,i)=>x.id!==ts[i].id||!Number.isFinite(x.begin)||!Number.isFinite(x.end)||x.end<x.begin||x.begin<ts[i].start||x.begin>ts[i].start+cfg.tolerance||i>0&&x.begin<p[i-1].end)||s.some((x,i)=>!Number.isFinite(x.from)||!Number.isFinite(x.to)||x.from>x.to||i>0&&x.from<s[i-1].to))return null;
    for(const n of r.ev.navs)if(n.credited){if(nav.has(n.day))return null;nav.add(n.day);}
    return {driver:d,trips:ts,ev:r.ev,disponibilita:{stato:r.stato,avvisi:r.avvisi}};
  };
  function valutaPiano(owner,reasons,check=()=>{}){
    const group=new Map(drivers.map(d=>[d.id,[]]));for(const [id,d]of owner){if(!by.has(id)||!D.has(d))return null;group.get(d).push(by.get(id));}
    if([...locks].some(([id,d])=>owner.get(id)!==d)||[...noteOwners].some(([id,d])=>owner.get(id)!==d))return null;
    const gs=[];for(const d of [...drivers].sort((a,b)=>cmp(a.id,b.id))){check();const g=seq(d,group.get(d.id).sort(order));if(!g)return null;gs.push(g);}
    for(const n of note){const a=gs.find(g=>g.driver.id===owner.get(n.sgancio)),b=gs.find(g=>g.driver.id===owner.get(n.aggancio)),s=a?.ev.per.find(p=>p.id===n.sgancio),h=b?.ev.per.find(p=>p.id===n.aggancio);if(!s||!h||s.end>h.start||h.begin>h.start||Math.floor(h.end/1440)!==Math.floor(h.start/1440)||Math.floor(s.end/1440)!==Math.floor(h.start/1440))return null; if(a===b&&attesaRotazione72(a.ev,by.get(n.sgancio),by.get(n.aggancio))==null)return null;}
    const unassigned=T.filter(t=>!owner.has(t.id)).map(t=>({id:t.id,code:operativi.get(t.id)?.code??reasons.get(t.id)?.code??'CAPACITA72',reason:operativi.get(t.id)?.reason??reasons.get(t.id)?.reason??'Nessuna sequenza convalidata nella ricerca disponibile'}));
    return {cfg,byDriver:gs,unassigned,legal:legalSummary(gs,cfg),kpi:{trips:T.length,assigned:owner.size,unassigned:unassigned.length,emptyMin:gs.reduce((n,g)=>n+g.ev.empty,0)}};
  }
  let repaired=false,owner=baseOwner,basePlan;
  try{
    basePlan=valutaPiano(owner,baseUn);
    if(!basePlan){
      // Riparte dai soli blocchi. Se un blocco non può essere mantenuto
      // con i suoi orari originali, non dichiarare valida una base fittizia.
      repaired=true;const repairStart=now();const repairCheck=()=>{if(now()-repairStart>=maxTempoRiparazioneMs)throw budgetError;};owner=new Map([...locks,...noteOwners]);const reasons=new Map();
      if(!valutaPiano(owner,reasons,repairCheck))return fail('BASE_CON_BLOCCHI_NON_CONVALIDABILI');
      const richieste=[...T].sort((a,b)=>(baseOwner.has(a.id)?0:1)-(baseOwner.has(b.id)?0:1)||(prior[a.priorita]??1)-(prior[b.priorita]??1)||order(a,b));
      for(const t of richieste){repairCheck();if(owner.has(t.id)||operativi.has(t.id))continue;const ds=[...drivers].sort((a,b)=>(a.id===baseOwner.get(t.id)?0:1)-(b.id===baseOwner.get(t.id)?0:1)||cmp(a.id,b.id));let best=null;
        for(const d of ds){repairCheck();const local=T.filter(x=>owner.get(x.id)===d.id);const r=seq(d,[...local,t].sort(order));if(!r)continue;const cost=r.ev.empty-(seq(d,local.sort(order))?.ev.empty??0);if(!best||cost<best.cost)best={id:d.id,cost};if(d.id===baseOwner.get(t.id))break;}
        if(best)owner.set(t.id,best.id);else reasons.set(t.id,{code:'VINCOLI72',reason:'Nessuna assegnazione con disponibilità e sequenza convalidate'});
      }
      basePlan=valutaPiano(owner,reasons,repairCheck);if(!basePlan)return fail('NESSUNA_BASE_CONVALIDABILE');
    }
  }catch(e){return fail(e===budgetError?'LIMITE_RIPARAZIONE_BASE':'CONVALIDA_BASE_FALLITA',e===budgetError?null:String(e.message));}
  let baseMs=0,searchStart=0;let tentativi=0,scaduto=false,errore=null;
  const check=()=>{if(now()-searchStart>=tempoMs||tentativi>=maxTentativi)throw budgetError;};
  const realLocks=Object.fromEntries(locks),economicInput=economia;
  function descrivi(p,asg,checkTempo){
    const auto=riconosciRotazioni72(p,{...opts,escludiRotazioni:notedIds,checkTempo});
    const rotazioni=[...note,...auto];
    // In una nuova proposta, le navette vanno sempre rilette dalla sequenza
    // appena convalidata, non copiate dalla valutazione precedente.
    const eco=calcolaEconomia72({trips:T,assegnazioni:Object.fromEntries(asg),confermati:realLocks,tariffe:economicInput.tariffe??[],regoleRotazione:economicInput.regoleRotazione??[],rotazioni,navette:navetteDaPiano72(p),statoNavetta:economicInput.statoNavetta??[],oggi});
    const fs=drivers.map(d=>fabbisogno72({driver:d,oggi,obiettivi:{...economicInput.obiettivi,...lookup(economicInput.obiettiviPerAutista,d.id)},storico:lookup(economicInput.maturato,d.id),righe:eco.righe,anomalie:eco.anomalie,calendario:lookup(economicInput.calendari,d.id)?.calendario,calendarioCompleto:lookup(economicInput.calendari,d.id)?.calendarioCompleto,festivi:lookup(economicInput.calendari,d.id)?.festivi,giorniImpegnati:lookup(economicInput.calendari,d.id)?.giorniImpegnati,disponibilita:opts.disponibilita}));
    const reach=raggiungibilita72({fabbisogni:fs,offerte:economicInput.offerteResidue??[],completo:economicInput.offerteComplete===true});
    const cap=reach.autisti.map(x=>x.residuoRaggiungibileCents);const pressure=cap.every(x=>x!=null)?cap.reduce((n,x)=>n+x,0):null;
    return {piano:p,assegnazioni:Object.fromEntries(asg),rotazioni,economia:eco,fabbisogni:fs,raggiungibilita:reach,pressioneCents:pressure,metriche:metriche(p,eco,drivers,date,opts,rotazioni)};
  }
  let base;
  try{base=descrivi(basePlan,owner);}catch(e){return fail('ECONOMIA_BASE_NON_CONVALIDABILE',String(e.message));}
  baseMs=now()-inizio;searchStart=now();
  let candidatiInAttesa=[],best=base, bestOwner=new Map(owner),alternative=null,massimoAbbinabile=null, moves=0;
  const protectedPairs=()=>new Set(best.rotazioni.map(chiave));
  const reasons=new Map(basePlan.unassigned.map(u=>[u.id,u]));
  function tenta(next,required=null){
    check();tentativi++;
    // Una proposta non deve far sparire viaggi già assegnati.
    if([...bestOwner.keys()].some(id=>!next.has(id)))return false;
    const p=valutaPiano(next,reasons,()=>{if(now()-searchStart>=tempoMs)throw budgetError;});if(!p)return false;
    const c=descrivi(p,next,()=>{if(now()-searchStart>=tempoMs)throw budgetError;});const pairs=new Set(c.rotazioni.map(chiave));
    if([...protectedPairs()].some(k=>!pairs.has(k))||required&&!pairs.has(required))return false;
    if(migliore(c,best,base,maxVuotoAggiuntivoMin)){best=c;bestOwner=next;moves++;return true;}
    if(c.metriche.rotazioniProposte>base.metriche.rotazioniProposte&&c.metriche.assegnati>=base.metriche.assegnati&&c.metriche.ritardi<=base.metriche.ritardi&&c.metriche.minutiRitardo<=base.metriche.minutiRitardo&&c.metriche.vuotoMin<=base.metriche.vuotoMin+maxVuotoAggiuntivoMin){
      if(!alternative||c.metriche.rotazioniProposte>alternative.metriche.rotazioniProposte||c.metriche.rotazioniProposte===alternative.metriche.rotazioniProposte&&c.metriche.vuotoMin<alternative.metriche.vuotoMin)alternative={...c,motivo:c.metriche.nettoCents==null||base.metriche.nettoCents==null?'COMPENSI_DA_VERIFICARE':c.metriche.nettoCents<base.metriche.nettoCents?'NETTO_INFERIORE':'TRADE_OFF_ECONOMICO_DA_VERIFICARE'};
    }
    return false;
  }
  try{
    check();const C=candidatiRotazioni(T.filter(t=>bestOwner.has(t.id)),drivers,{...opts,confermati:realLocks,escludiRotazioni:notedIds,checkTempo:check});
    const M=abbinaRotazioni(C,{checkTempo:check});massimoAbbinabile=M.length;candidatiInAttesa=M.filter(c=>c.stato==='in_attesa_cliente').map(c=>({sgancio:c.sgancio,aggancio:c.aggancio,stato:c.stato}));
    // Matching preferito, poi alternative: ogni coppia prova gli autisti
    // ammessi e il netto entra nella scelta, non in un report postumo.
    const used=new Set(best.rotazioni.flatMap(r=>[r.sgancio,r.aggancio]));
    for(const c of [...M,...C.filter(x=>!M.includes(x))]){
      check();if(used.has(c.sgancio)||used.has(c.aggancio)||c.stato!=='da_programmare')continue;
      for(const a of c.ammessi){check();const next=new Map(bestOwner);next.set(c.sgancio,a.id);next.set(c.aggancio,a.id);if(tenta(next,chiave(c))){used.add(c.sgancio);used.add(c.aggancio);}}
    }
    // Una mossa o scambio muove tutta l'unità. Le coppie collegate dal
    // titolare sono protette, le coppie proposte non si possono spezzare.
    for(let pass=0;pass<2;pass++){
      check();let changed=false;const paired=new Set();const units=[];
      for(const r of best.rotazioni){paired.add(r.sgancio);paired.add(r.aggancio);if(!protectedIds.has(r.sgancio)&&!protectedIds.has(r.aggancio)&&bestOwner.get(r.sgancio)===bestOwner.get(r.aggancio))units.push([r.sgancio,r.aggancio]);}
      for(const t of T)if(bestOwner.has(t.id)&&!paired.has(t.id)&&!protectedIds.has(t.id))units.push([t.id]);
      for(const unit of units){for(const d of [...drivers].sort((a,b)=>cmp(a.id,b.id))){check();const from=bestOwner.get(unit[0]);if(d.id===from)continue;const next=new Map(bestOwner);unit.forEach(id=>next.set(id,d.id));if(tenta(next)){changed=true;continue;}
          const swaps=units.filter(u=>u!==unit&&u.every(id=>bestOwner.get(id)===d.id));
          for(const other of swaps){check();const sw=new Map(bestOwner);unit.forEach(id=>sw.set(id,d.id));other.forEach(id=>sw.set(id,from));if(tenta(sw)){changed=true;break;}}
      }}
      for(const u of best.piano.unassigned){if(operativi.has(u.id))continue;for(const d of drivers){check();const next=new Map(bestOwner);next.set(u.id,d.id);if(tenta(next)){changed=true;break;}}}
      if(!changed)break;
    }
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
  return {ok:true,stato:moves?'proposta':'fallback',motivo:errore?'ERRORE_RICERCA':scaduto?'LIMITE_RICERCA':moves?'MIGLIORAMENTO_CONVALIDATO':'NESSUN_MIGLIORAMENTO_SICURO',errore,bozza:true,daVerificare:true,baseRiparata:repaired,nonRiprogrammati,base,...best,alternativaDaValutare:alternative,massimoAbbinabile,candidatiInAttesa,tentativi,moves,tempoPreparazioneMs:baseMs,tempoRicercaMs:ricercaMs,tempoVerificaFinaleMs:now()-verificaStart,tempoEsaurito:scaduto};
}
