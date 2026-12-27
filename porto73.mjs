/** V7.3 sperimentale, sola proposta. Il contratto non è un cedolino:
 * nessuna scrittura, nessun valore da una semplice etichetta. */
import {dayIndex,dayToDate,parseTime,normalizeTrip} from './engine.js';
import {FONTI_ACC} from './magazzino64.mjs';
import {configuraRischio63} from './rischio63.mjs';
import {isOpen} from './terminals.js';
import {PORTO_FASCIA_CENTS,candidatoLavoratoPorto} from './real.js';
const key=(...v)=>JSON.stringify(v),txt=v=>typeof v==='string'&&v.trim().length>0;
const date=v=>dayIndex(v)!=null&&dayToDate(dayIndex(v))===v;
const meta=v=>v?.verificato===true&&txt(v.fonte)&&txt(v.rilevatoIl)&&Number.isFinite(Date.parse(v.rilevatoIl));
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const safeOpen=(l,m)=>{try{return isOpen(l,m);}catch{return {ok:false,noData:true};}};
const get=(o,id)=>o instanceof Map?o.get(id):Object.hasOwn(o??{},id)?o[id]:undefined;
const frozen=(t,locks)=>t.approvato===true||get(locks,t.id)!=null||!!t.esec&&!['da_ritirare','pronto','attesa_disp','da_verificare','programmato'].includes(t.esec);
const analisiGenerate=new WeakSet();
const deepFreeze=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.freeze(o);for(const v of Object.values(o))deepFreeze(v);}return o;};
export const analisiPortoGenerata73=o=>!!o&&analisiGenerate.has(o);
export const candidatoPorto73=candidatoLavoratoPorto;
export const ritiroLP73=t=>!!t?.porto73;
export const cicloLP73=t=>ritiroLP73(t)?t.porto73.ciclo:t.mag64?.ciclo;
export const terminalLP73=t=>ritiroLP73(t)?t.ritiro:t.destinazione;
export const tipoLP73=t=>ritiroLP73(t)?t.porto73.tipo:'consegna_pieno_precedente';
const pickupKinds=['ritiro_vuoto_magazzino','ritiro_pieno_magazzino','ritiro_vuoto_viaggio','ritiro_pieno_viaggio'];
const struttura=t=>t.mag64?.tipo==='porto'&&t.servizio==='Lavorato Porto'&&t.tipo==='diretto'&&t.recupero===true&&t.operazione==='carico'&&!t.dh&&!t.merged&&!(t.via?.length)&&txt(t.container)&&txt(t.mag64.ciclo)&&txt(t.booking)&&txt(t.ritiro)&&t.ritiro===t.mag64.magazzino&&t.ritiro!==t.destinazione&&txt(t.destinazione)&&t.destinazione===t.riconsegna;
const minute=v=>v==='24:00'?1440:parseTime(v);
export function configuraPorto73(v){
  if(v==null||v.attivo===false)return null;
  if(v.attivo!==true||v.modalita!=='simulazione'||!meta(v)||v.importoFasciaCents!==PORTO_FASCIA_CENTS)throw Error('Configurazione lavorato porto sperimentale non valida');
  const fasce={};
  for(const id of ['M','P']){
    const b=v.fasce?.[id],da=minute(b?.da),a=minute(b?.a);
    if(da==null||a==null||da>=a)throw Error('Fascia porto non valida: '+id);
    fasce[id]={da,a};
  }
  if(fasce.M.a>fasce.P.da)throw Error('Fasce porto sovrapposte');
  if(!Array.isArray(v.attestazioni)||!Array.isArray(v.statoFasce??[]))throw Error('Evidenze porto non valide');
  const prove=new Map(),stati=new Map();
  for(const e of v.attestazioni){
    if(!txt(e?.viaggio)||prove.has(e.viaggio))throw Error('Attestazione porto duplicata o mancante');
    prove.set(e.viaggio,{...e});
  }
  for(const s of v.statoFasce??[]){
    if(!txt(s?.autista)||!date(s.data)||!Object.hasOwn(fasce,s.fascia))throw Error('Stato fascia non valido');
    const k=key(s.autista,s.data,s.fascia),g=stati.get(k)??[];g.push({...s});stati.set(k,g);
  }
  if(v.navettaInclusaFascia===true&&v.regimeCompleto!==true)throw Error('Navetta in fascia richiede il regime completo');
  const stress=configuraRischio63(v.scenariRischio);
  if(!stress)throw Error('Serve un profilo di stress esplicito');
  return {fasce,prove,stati,stress,importoFasciaCents:PORTO_FASCIA_CENTS,regimeCompleto:v.regimeCompleto===true,navettaInclusaFascia:v.navettaInclusaFascia===true};
}
function ritiroProva(t,e,c){
  const x=t.porto73;
  return c.regimeCompleto===true&&pickupKinds.includes(x?.tipo)&&t.servizio==='Lavorato Porto'&&t.tipo==='diretto'&&!t.recupero&&!t.mag64&&!t.accettazione&&meta(e)&&e.tipoMovimento===x.tipo&&e.container===t.container&&e.ciclo===x.ciclo&&e.terminal===t.ritiro&&e.destinazione===t.destinazione&&e.data===t.data&&e.pienoVuoto===x.pienoVuoto&&e.ritiroAutorizzato===true&&e.rifAutorizzazione===x.rifAutorizzazione&&txt(e.rifAutorizzazione)&&txt(e.osservazioneContainer)&&e.apertura===x.apertura&&e.cutoff===x.cutoff&&e.servizioMin===x.servizioMin&&e.viaggioSuccessivo===(x.viaggioSuccessivo??null)&&e.uidSuccessivo===(x.uidSuccessivo??null)&&['M','P'].includes(e.fascia)&&txt(e.posizione);
}
function provaValida(t,e,c){
  if(ritiroLP73(t))return ritiroProva(t,e,c);
  return struttura(t)&&meta(e)&&e.container===t.container&&e.ciclo===t.mag64.ciclo&&e.magazzino===t.ritiro&&e.terminal===t.destinazione&&e.booking===t.booking&&e.data===t.data&&['M','P'].includes(e.fascia)&&txt(e.posizione)&&e.presente===true&&e.depositoCompletato===true&&e.accettazione==='accettato'&&FONTI_ACC.includes(e.fonteAccettazione)&&txt(e.cutoff)&&e.cutoff===t.accettazione?.cutoff&&e.apertura===(t.accettazione?.apertura??null)&&Number.isSafeInteger(normalizeTrip(t).acc?.z);
}
/** Esclusione solo in modalità sperimentale. Due ID per lo stesso container
 * attivo non diventano due consegne; il chiamante conserva entrambe le richieste. */
export function esclusioniPorto73(trips,c){
  if(!c)return [];
  const lp=trips.filter(candidatoPorto73),nums=new Map(),cicli=new Map();
  for(const t of lp){if(txt(t.container)){const n=t.container.trim().toUpperCase();nums.set(n,(nums.get(n)??0)+1);}if(txt(cicloLP73(t)))cicli.set(cicloLP73(t),(cicli.get(cicloLP73(t))??0)+1);}
  return lp.flatMap(t=>{
    const e=c.prove.get(t.id),duplicato=nums.get(String(t.container??'').trim().toUpperCase())>1||cicli.get(cicloLP73(t))>1;
    const x=t.porto73,h=x?.viaggioSuccessivo?trips.find(v=>v.id===x.viaggioSuccessivo):null;
    const linkInvalido=!!x?.viaggioSuccessivo&&(!h||h.uid!==x.uidSuccessivo||candidatoPorto73(h)||h.container!==t.container||h.ritiro!==t.destinazione);
    const motivo=duplicato?'CONTAINER_PORTO_DUPLICATO73':linkInvalido?'PASSAGGIO_VIAGGIO_NON_VERIFICATO73':!provaValida(t,e,c)?'PORTO_FONTE_O_CUTOFF_DA_VERIFICARE73':null;
    return motivo?[{id:t.id,code:motivo,reason:'Lavorato porto: verifica evidenze, container, ciclo e finestra ufficiale'}]:[];
  });
}
/** Il pianificatore ha già verificato guida, riposi e compatibilità.
 * Qui si aggiungono fascia, posizione, cutoff e separazione economica.
 * Non si desume la fascia dall'appuntamento o dal click di stato. */
export function analizzaPorto73(piano,c,oggi,confermati={},soloStruttura=false){
  if(!c)return null;
  const errori=[],slots=new Map(),gg=new Map(),voci=[],perId=new Map(),lavori=new Map();
  const fail=(id,codice)=>errori.push({id,codice});
  for(const g of piano.byDriver??[]){
    if(!g.ev?.ok){fail(g.driver.id,'SEQUENZA_NON_VALIDA');continue;}
    const ts=new Map(g.trips.map(t=>[t.id,t]));
    for(const p of g.ev.per){
      const t=ts.get(p.id);if(!t||perId.has(p.id)){fail(p.id,'PARTIZIONE');continue;}
      perId.set(p.id,p);
      const d=dayIndex(t.data)*1440,k=key(g.driver.id,t.data),day=gg.get(k)??{autista:g.driver.id,data:t.data,fasce:new Map(),ordinari:[]};gg.set(k,day);
      const first=g.ev.seg.find(s=>s.trip===p.id),partenza=first?.from??p.begin;
      if(!candidatoPorto73(t)){day.ordinari.push({id:t.id,partenza,fine:p.end});lavori.set(t.id,{g,t,p,day});continue;}
      const e=c.prove.get(t.id);
      if(!provaValida(t,e,c)){fail(t.id,'PORTO_FONTE_O_CUTOFF_DA_VERIFICARE73');continue;}
      const f=c.fasce[e.fascia],pickup=ritiroLP73(t);
      const arrival=pickup?p.begin:g.ev.seg.find(s=>s.trip===p.id&&s.k==='guida-carico'&&s.b===t.destinazione)?.to;
      const cutoff=pickup?normalizeTrip({...t,accettazione:{cutoff:t.porto73.cutoff}}).acc.z:normalizeTrip(t).acc.z;
      // Same cutoff point as engine.evaluate: after the destination dwell
      // and any final-leg service, before final terminal exit service.
      const verificaCutoff=pickup?p.fineRitiroPorto:arrival+p.dwell+Math.max(0,t.ritardoFine??0),fineTerminale=pickup?verificaCutoff:p.end;
      if(!Number.isSafeInteger(p.begin)||!Number.isSafeInteger(p.end)||p.begin<d+f.da||p.end>d+f.a||p.end<=p.begin||!Number.isSafeInteger(arrival)||!Number.isSafeInteger(verificaCutoff)||verificaCutoff>cutoff||verificaCutoff>p.end){fail(t.id,'PORTO_FASCIA_O_CUTOFF73');continue;}
      // Phase 2 snapshot supplies exact terminal hours. Recheck the whole
      // terminal interval for each candidate, not just the first arrival;
      // even a minute across a closure remains a real restriction.
      if(e.terminalLoc){
        if(e.terminalLoc.id!==terminalLP73(t)||fineTerminale-arrival>1440){fail(t.id,'ORARIO_TERMINAL_NON_VERIFICATO73');continue;}
        let aperto=true;for(let m=arrival;m<=fineTerminale;m++){const o=safeOpen(e.terminalLoc,m);if(o.noData||!o.ok){aperto=false;break;}}
        if(!aperto){fail(t.id,'ORARIO_TERMINAL_NON_VERIFICATO73');continue;}
      }
      const sk=key(t.data,e.fascia,e.terminal,e.posizione),slot=slots.get(sk)??{chiave:sk,data:t.data,fascia:e.fascia,terminal:e.terminal,posizione:e.posizione,autista:g.driver.id,viaggi:[]};
      if(slot.autista!==g.driver.id)fail(t.id,'POSIZIONE_DIVISA_TRA_AUTISTI73');
      slot.viaggi.push(t.id);slots.set(sk,slot);
      const band=day.fasce.get(e.fascia)??{slot:sk,viaggi:[]};
      // Complete definition: several sequential authorized positions/terminals
      // can be worked by the same driver within one band, still €15.
      if(band.slot!==sk&&!c.regimeCompleto)fail(t.id,'DUE_POSIZIONI_STESSA_FASCIA73');
      band.viaggi.push({id:t.id,inizio:p.begin,slot:sk,congelato:frozen(t,confermati)});day.fasce.set(e.fascia,band);
      lavori.set(t.id,{g,t,p,day,fascia:e.fascia,arrival:verificaCutoff,arrivoTerminale:arrival,fineTerminale,terminalLoc:e.terminalLoc??null,cutoff,fineFascia:d+f.a});
    }
  }
  for(const day of gg.values()){
    const d=dayIndex(day.data)*1440,M=day.fasce.has('M'),P=day.fasce.has('P');
    for(const t of day.ordinari)if(M&&t.partenza<d+c.fasce.P.da||P&&t.fine>d+c.fasce.M.a)fail(t.id,'VIAGGIO_IN_FASCIA_PORTO73');
    let sabatoSegnalato=false;
    const sabato=c.regimeCompleto&&new Date(day.data+'T00:00:00Z').getUTCDay()===6;
    for(const [fascia,b] of [...day.fasce].sort((a,b)=>cmp(a[0],b[0]))){
      const rows=b.viaggi.sort((a,b)=>a.inizio-b.inizio||cmp(a.id,b.id)),records=c.stati.get(key(day.autista,day.data,fascia))??[],stati=new Set(records.map(s=>s.stato));
      const valido=records.every(meta)&&stati.size<=1&&[...stati].every(x=>['nessuna','contabilizzata'].includes(x));
      const registrata=valido&&stati.has('contabilizzata'),incerta=!valido||!registrata&&(rows.some(r=>r.congelato)||day.data<=oggi&&!stati.has('nessuna'));
      const nuove=rows.filter(r=>!r.congelato);
      for(const [i,r] of nuove.entries()){
        const sab=!!sabato&&!sabatoSegnalato;if(sab)sabatoSegnalato=true;
        voci.push({id:r.id,autista:day.autista,data:day.data,fascia,posizione:r.slot,cents:incerta?null:registrata||i>0?0:c.importoFasciaCents,stato:incerta?'da_verificare':registrata?'gia_contabilizzato':i>0?'incluso_fascia':'programmato',...(i>0&&!incerta&&!registrata?{viaggioAccreditato:nuove[0].id}:{}),...(sab?{extraSabatoPortoDaVerificare:true}:{})});
      }
    }
  }
  const giornate=[...gg.values()].filter(g=>g.fasce.size).map(g=>({autista:g.autista,data:g.data,fasce:[...g.fasce.keys()].sort(),viaggi:g.ordinari.map(t=>t.id).sort(),modo:g.fasce.size===2?'giornata_intera':g.ordinari.length?'mista':'mezza_giornata'})).sort((a,b)=>cmp(key(a.autista,a.data),key(b.autista,b.data)));
  const ss=[...slots.values()].map(s=>({...s,viaggi:s.viaggi.sort()})).sort((a,b)=>cmp(a.chiave,b.chiave));
  const rischio=errori.length||soloStruttura?null:stressPorto73(piano,c,lavori);
  const result=deepFreeze({ok:errori.length===0,errori,...(c.navettaInclusaFascia?{navettaInclusaFascia:true}:{}),...(c.regimeCompleto?{regimeCompleto:true,vuotoMin:(piano.byDriver??[]).reduce((n,g)=>n+(g.ev?.empty??0),0)}:{}),voci:voci.sort((a,b)=>cmp(a.id,b.id)),giornate,posizioni:ss,miste:giornate.filter(g=>g.modo==='mista').length,rischio});analisiGenerate.add(result);return result;
}
/** Proiezione conservativa a segmenti: non usa date di creazione, non
 * consuma riposi giornalieri/pausa minima, non è un replay osservato.
 * Per ogni consegna confronta anche fine fascia e arrivo prima del cutoff. */
function stressPorto73(piano,c,lavori){
  if(!lavori.size)return c.stress.map(s=>({id:s.id,righe:[]}));
  const out=[];
  for(const s of c.stress){
    const righe=[],tempi=new Map();
    for(const g of piano.byDriver){
      const map=new Map();let prev=null,fine=null;
      for(const x of g.ev.seg){
        if(!Number.isSafeInteger(x.from)||!Number.isSafeInteger(x.to)||x.from>x.to)return null;
        const gap=prev==null?0:x.from-prev,inizio=Math.max(x.from,fine==null?x.from:gap>=piano.cfg.dailyRest?fine+piano.cfg.dailyRest:fine);
        const dur=x.to-x.from;
        let v=dur;if(x.k.startsWith('guida-'))v+=Math.ceil(dur*s.guidaPct/100);else if(x.k==='servizio')v+=Math.ceil(dur*s.servizioPct/100);else if(x.k==='attesa')v=Math.max(0,x.to-inizio);else if(x.k==='pausa')v=Math.max(piano.cfg.breakMin,x.to-inizio);
        map.set(x.from,Math.max(map.get(x.from)??-Infinity,inizio));fine=inizio+v;map.set(x.to,Math.max(map.get(x.to)??-Infinity,fine));prev=x.to;
      }
      for(const p of g.ev.per){
        const l=lavori.get(p.id);if(!l)return null;
        const a=map.get(p.begin),b=map.get(p.end);if(!Number.isFinite(a)||!Number.isFinite(b))return null;tempi.set(p.id,{a,b});
        let porto=0,fascia=0,terminal=0;
        if(l.fascia){const arr=map.get(l.arrival);if(!Number.isFinite(arr))return null;porto=Math.max(0,arr-l.cutoff);fascia=Math.max(0,b-l.fineFascia);
          if(l.terminalLoc){const ta=map.get(l.arrivoTerminale),tb=map.get(l.fineTerminale??l.p.end);if(!Number.isFinite(ta)||!Number.isFinite(tb)||tb-ta>1440||tb<ta)return null;for(let m=ta;m<=tb;m++){const o=safeOpen(l.terminalLoc,m);if(o.noData)return null;if(!o.ok)terminal++;}}
        }
        else {
          // For ordinary work a verified cutoff is compared conservatively
          // to completion (possibly including exit service). This is an
          // exposure indicator, not an actual late-delivery determination.
          const z=normalizeTrip(l.t).acc?.z;if(Number.isSafeInteger(z))porto=Math.max(0,b-z);
          if(l.day.fasce.has('P'))fascia=Math.max(0,b-(dayIndex(l.t.data)*1440+c.fasce.M.a));
        }
        righe.push({id:p.id,ritiro:Math.max(0,a-p.start-piano.cfg.tolerance),cutoff:porto,fascia,...(l.terminalLoc?{terminal}: {})});
      }
    }
    if(c.regimeCompleto)for(const l of lavori.values()){
      const next=l.t.porto73?.viaggioSuccessivo,a=tempi.get(l.t.id),b=tempi.get(next);
      if(next&&b){if(!a)return null;const row=righe.find(v=>v.id===next);if(!row)return null;row.passaggio=Math.max(0,a.b-b.a);}
    }
    out.push({id:s.id,righe:righe.sort((a,b)=>cmp(a.id,b.id))});
  }return out;
}
/** A pickup for a subsequent trip is a distinct physical handoff, not
 * the first leg of the ordinary trip credited twice. A linked ordinary
 * request cannot leave before the container is delivered at the handoff. */
export function dipendenzeRitiroPorto73(groups,c,trips){
  if(!c?.regimeCompleto)return true;
  const planned=new Map(groups.flatMap(g=>g.trips.map(t=>[t.id,{t,p:g.ev.per.find(v=>v.id===t.id)}]))),all=new Map(trips.map(t=>[t.id,t]));
  for(const t of trips.filter(ritiroLP73)){
    const x=t.porto73;if(!x.viaggioSuccessivo)continue;
    const h=all.get(x.viaggioSuccessivo),a=planned.get(t.id),b=planned.get(x.viaggioSuccessivo);
    if(a&&(!h||h.uid!==x.uidSuccessivo||candidatoPorto73(h)||h.container!==t.container||h.ritiro!==t.destinazione))return false;
    if(!b)continue; // staged container can wait; no promise of the next trip
    if(!a||!a.p||!b.p||a.p.end>b.p.begin)return false;
  }
  return true;
}
/** Nessuna posizione già coperta può scomparire; nessun aumento di rischio
 * per singola richiesta, né guadagno creato moltiplicando la stessa posizione.
 * L'ottimizzatore applica separatamente tutti i gate V7.2. */
export function guardiaPorto73(a,b){
  if(a?.ok&&b?.ok&&!a.posizioni.length&&!b.posizioni.length)return null;
  if(!a?.ok||!b?.ok||!Array.isArray(a.rischio)||!Array.isArray(b.rischio))return 'PORTO_STRESS_NON_VERIFICABILE73';
  const after=new Map(a.posizioni.map(s=>[s.chiave,s])),prima=new Map(b.posizioni.map(s=>[s.chiave,s]));
  if([...prima].some(([k,s])=>!after.has(k)||s.viaggi.some(id=>!after.get(k).viaggi.includes(id))))return 'PORTO_COPERTURA_PEGGIORATA73';
  const A=new Map(a.voci.map(v=>[v.id,v])),B=new Map(b.voci.map(v=>[v.id,v]));
  const spostabile=v=>v&&['programmato','incluso_fascia'].includes(v.stato);
  if([...prima].some(([k,slot])=>after.get(k).autista!==slot.autista&&slot.viaggi.some(id=>!spostabile(B.get(id))||!spostabile(A.get(id)))))return 'PORTO_CONTABILIZZAZIONE_NON_SPOSTABILE73';

  if(a.rischio.length!==b.rischio.length)return 'PORTO_STRESS_NON_VERIFICABILE73';
  for(let i=0;i<a.rischio.length;i++){
    const x=a.rischio[i],y=b.rischio[i];if(x.id!==y.id)return 'PORTO_STRESS_NON_VERIFICABILE73';
    const old=new Map(y.righe.map(r=>[r.id,r]));
    if(x.righe.some(r=>['ritiro','cutoff','fascia','terminal','passaggio'].some(k=>(r[k]??0)>(old.get(r.id)?.[k]??0))))return 'PORTO_RISCHIO_PEGGIORATO73';
  }
  if(a.regimeCompleto&&b.regimeCompleto){
    const stessi=after.size===prima.size&&[...prima].every(([k,s])=>after.get(k)?.viaggi.length===s.viaggi.length);
    const quote=x=>x.voci.filter(v=>v.cents===1500).length;
    if(stessi&&quote(a)>quote(b)){
      const improve=a.rischio.some((s,i)=>{const prev=new Map(b.rischio[i].righe.map(r=>[r.id,r]));return s.righe.some(r=>['ritiro','cutoff','fascia','terminal','passaggio'].some(k=>(r[k]??0)<(prev.get(r.id)?.[k]??0)));});
      if(!improve&&!(a.vuotoMin<b.vuotoMin))return 'PORTO_QUOTE_AGGIUNTIVE_SENZA_BENEFICIO73';
    }
  }
  return null;
}
