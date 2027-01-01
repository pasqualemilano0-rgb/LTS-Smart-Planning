/** Fase 2: confine di sola lettura tra snapshot locale e proposta V7.3.
 * Non apre DB, non invoca comandi di magazzino, non salva tariffa,
 * non conferma viaggi. Ogni attestazione riporta le fonti effettivamente
 * presenti nello snapshot. Il regime resta soltanto "simulazione". */
import { teste,attivi,statoPronto,FONTI_ACC } from './magazzino64.mjs';
import { registro,trovaBk,contatori,conAccettazione,chiaveBk } from './booking68.mjs';
import { validateIso6346,inMagazzino } from './containers.js';
import { dayIndex,dayToDate,parseTime,normalizeTrip,validateTrip,evaluate } from './engine.js';
import { isOpen } from './terminals.js';
import { candidatoPorto73,configuraPorto73,ritiroLP73,cicloLP73,terminalLP73,tipoLP73 } from './porto73.mjs';
import { piano72 } from './piano72.mjs';
import { propostaAttese73 } from './propostaAttese73.mjs';

const txt=x=>typeof x==='string'&&x.trim().length>0;
const nz=x=>String(x??'').trim().toUpperCase().replace(/\s+/g,' ');
const date=x=>dayIndex(x)!=null&&dayToDate(dayIndex(x))===x;
const meta=(r,at)=>r?.verificato===true&&txt(r.fonte)&&txt(r.rilevatoIl)&&Number.isFinite(Date.parse(r.rilevatoIl))&&Date.parse(r.rilevatoIl)<=at;
const finiteTs=(n,at)=>Number.isSafeInteger(n)&&n>=0&&n<=at;
const key=(...x)=>JSON.stringify(x),copy=x=>structuredClone(x);
const safeOpen=(l,m)=>{try{return isOpen(l,m);}catch{return {ok:false,noData:true};}};
const no=(codice,testo)=>({codice,testo});
const live=t=>t.esec!=='completato'&&t.esec!=='annullato'&&!t.annullato&&!t.eliminato;
const compare=(a,b)=>a[0]-b[0]||a[1]-b[1];
const vContainer=o=>[o.dati?.mag?.n??0,o.dati?.mag?.rev??0];
const vBooking=o=>[o.dati?.rev??0,0];
export const oraItalia73=now=>{
  if(!Number.isSafeInteger(now))throw Error('Istante snapshot non valido');
  const p=Object.fromEntries(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(now)).map(x=>[x.type,x.value]));
  const oggi=p.year+'-'+p.month+'-'+p.day;return {oggi,minuto:dayIndex(oggi)*1440+Number(p.hour)*60+Number(p.minute)};
};
const tsLoc=(s)=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)||!date(s.slice(0,10)))return null;const t=parseTime(s.slice(11));return t==null?null:dayIndex(s.slice(0,10))*1440+t;};
function osservazione(obs,tipo,cid,at){
  const version=tipo==='container'?vContainer:vBooking,all=obs.filter(o=>o?.tipo===tipo&&o.cid===cid);
  if(!all.length)return {errore:'FONTE_MANCANTE73'};
  if(all.some(o=>version(o).some(v=>!Number.isSafeInteger(v)||v<0)))return {errore:'REVISIONE_NON_VALIDA73'};
  const max=all.reduce((a,b)=>compare(version(a),version(b))>=0?a:b);
  const recenti=all.filter(o=>compare(version(o),version(max))===0);
  // A deleted/foreign/future or divergent latest revision must not silently
  // fall back to an older accepted container or booking.
  if(recenti.some(o=>o.annullata||o.origine!=='reale'||!txt(o.id)||!finiteTs(o.ts,at)||!o.dati)||new Set(recenti.map(o=>JSON.stringify(o.dati))).size!==1)return {errore:'FONTE_CONFLITTO_O_REVOCATA73'};
  const chosen=[...recenti].sort((a,b)=>b.ts-a.ts||String(a.id).localeCompare(String(b.id)))[0];
  return {dati:chosen.dati,obs:chosen.id,ts:chosen.ts};
}
function confermaPosizioni(trips,positions,choices,at,fasce){
  const pos=new Map(),assign=new Map(),issues=new Map(),used=new Map();
  const fail=(id,c,t)=>{const a=issues.get(id)??[];a.push(no(c,t));issues.set(id,a);};
  for(const p of positions){
    const k=key(p?.data,p?.fascia,p?.terminal,p?.id);
    const valid=txt(p?.id)&&date(p.data)&&Object.hasOwn(fasce,p.fascia)&&txt(p.terminal)&&Number.isSafeInteger(p.capienza)&&p.capienza>0&&meta(p,at);
    if(pos.has(k))pos.set(k,null);else pos.set(k,valid?p:null);
  }
  for(const s of choices){if(!txt(s?.viaggio))continue;const a=assign.get(s.viaggio)??[];a.push(s);assign.set(s.viaggio,a);}
  const ok=new Map();
  for(const t of trips.filter(t=>live(t)&&candidatoPorto73(t))){
    const a=assign.get(t.id)??[],s=a[0];
    if(a.length!==1||!meta(s,at)||s.uid!==t.uid||s.container!==t.container||s.ciclo!==cicloLP73(t)||s.data!==t.data||s.terminal!==terminalLP73(t)||!txt(s.posizione)||!Object.hasOwn(fasce,s.fascia)){
      fail(t.id,'POSIZIONE_DA_VERIFICARE73','Manca una posizione esplicita, univoca e associata a questo ciclo e viaggio.');continue;
    }
    const k=key(s.data,s.fascia,s.terminal,s.posizione),p=pos.get(k);
    if(!p){fail(t.id,'CAPACITA_POSIZIONE_NON_VERIFICATA73','Posizione o capacità non confermate.');continue;}
    const g=used.get(k)??[];g.push(t.id);used.set(k,g);ok.set(t.id,{s,p,k});
  }
  for(const [k,g]of used)if(g.length>pos.get(k).capienza)for(const id of g){fail(id,'CAPACITA_POSIZIONE_SUPERATA73','Richieste oltre la capacità dichiarata della posizione.');ok.delete(id);}
  return {ok,issues};
}
function finestraVerificata(t,b,R,navi,at,ora){
  const reasons=[],byNumber=R.filter(r=>nz(r.numero)===nz(t.booking)),matches=navi.filter(n=>nz(n?.booking)===nz(t.booking));
  const n=matches.length===1&&byNumber.length===1?matches[0]:null;
  const naveValida=n?.stato==='confermato'&&nz(n.compagnia)===nz(t.compagnia)&&(!n.terminal||n.terminal===t.destinazione)&&Number.isSafeInteger(n.scelta)&&n.scelta<=ora.minuto;
  if(naveValida&&['apertura','cutoff'].some(k=>b[k]&&n[k]&&b[k]!==n[k]))reasons.push(no('FINESTRA_CONFLITTO73','Registro booking e associazione nave discordanti.'));
  const a=b.apertura|| (naveValida?n.apertura:null),z=b.cutoff||(naveValida?n.cutoff:null);
  const aa=a?tsLoc(a):null,zz=z?tsLoc(z):null;
  if(!a||!z||aa==null||zz==null||aa>zz)reasons.push(no('FINESTRA_NON_VERIFICATA73','Servono apertura e cut-off correnti confermati.'));
  const start=normalizeTrip(t).start;
  if(start==null||start<ora.minuto||zz!=null&&(zz<ora.minuto||start>zz))reasons.push(no('FINESTRA_SCADUTA73','Partenza o cut-off superati.'));
  // Strip any previously derived value; use the same domain enrichment,
  // with only sources confirmed above. No stale fallback from raw trip.
  const raw={...t};delete raw.accettazione;
  const enriched=conAccettazione(raw,{...b,apertura:a,cutoff:z},null);
  return {reasons,enriched,apertura:a,cutoff:z,fonte:b.apertura&&b.cutoff?'registro booking':'registro + nave confermata'};
}
function verificaRitiroSnapshot73({t,all,S,obs,ritiriPorto,at,ora,cf,env,cfg,magazzino,ps,regimeCompleto}){
 const errors=[],warnings=[],sources={},add=(c,m)=>errors.push(no(c,m)),x=t.porto73;
 const rs=ritiriPorto.filter(e=>e?.viaggio===t.id),r=rs[0],n=normalizeTrip(t);
 if(!regimeCompleto||t.servizio!=='Lavorato Porto'||!validateIso6346(t.container).ok||rs.length!==1||!meta(r,at)||r.uid!==t.uid||r.container!==t.container||r.ciclo!==x.ciclo||r.tipoMovimento!==x.tipo||r.pienoVuoto!==x.pienoVuoto||r.terminal!==t.ritiro||r.destinazione!==t.destinazione||r.data!==t.data||r.ritiroAutorizzato!==true||r.rifAutorizzazione!==x.rifAutorizzazione||!txt(r.rifAutorizzazione)||r.apertura!==x.apertura||r.cutoff!==x.cutoff||r.servizioMin!==x.servizioMin||r.viaggioSuccessivo!==(x.viaggioSuccessivo??null)||r.uidSuccessivo!==(x.uidSuccessivo??null)||!txt(r.osservazioneContainer))add('RITIRO_FONTE_NON_VERIFICATA73','Ritiro non autorizzato o riferimento, ciclo, posizione e finestra non coerenti.');
 // Inventory at terminal does not necessarily have a warehouse cycle.
 // The latest observation must match the explicitly verified release,
 // never a copied prior yard cycle or an old presumed availability.
 const obsC=obs.filter(o=>o?.tipo==='container'&&o.cid===t.container),latest=Math.max(-1,...obsC.map(o=>Number.isSafeInteger(o.ts)?o.ts:-1)),heads=obsC.filter(o=>o.ts===latest),o=heads[0],c=o?.dati;
 if(obsC.some(v=>!Number.isSafeInteger(v.ts))||heads.length!==1||!o||o.annullata||o.origine!=='reale'||!finiteTs(o.ts,at)||o.id!==r?.osservazioneContainer||!c||c.numero!==t.container||inMagazzino(c)||c.posizione!==t.ritiro||c.pienoVuoto!==x.pienoVuoto||nz(c.compagnia)!==nz(t.compagnia)||c.formato!==t.formato||!['disponibile_terminal','da_ritirare','ritiro_programmato','in_terminal','disponibile_ritiro'].includes(c.stato)||tsLoc(c.dispConfermata)==null||tsLoc(c.dispConfermata)>n.start)add('CONTAINER_RITIRO_NON_DISPONIBILE73','Ultima disponibilità confermata del container al terminal non verificabile.');
 const a=tsLoc(x.apertura),z=tsLoc(x.cutoff),scad=c?.scadenzaRitiro?tsLoc(c.scadenzaRitiro):null;
 if(a==null||z==null||a>z||n.start==null||n.start<ora.minuto||n.start<a||n.start>z||z<ora.minuto||c?.scadenzaRitiro&&(scad==null||z>scad))add('FINESTRA_RITIRO_NON_VERIFICATA73','Finestra di ritiro scaduta, futura rispetto all’appuntamento o incompatibile con scadenza registrata.');
 const next=x.viaggioSuccessivo?S.trips.find(v=>v.id===x.viaggioSuccessivo):null;
 if(t.bk68||t.booking&&(!r?.booking||nz(t.booking)!==nz(r.booking)||x.viaggioSuccessivo&&nz(next?.booking)!==nz(t.booking)))add('RITIRO_BOOKING_DA_VERIFICARE73','Il ritiro non crea una seconda riserva: collegamento booking da verificare.');
 const nextOK=!!next&&live(next)&&!next.esec&&!candidatoPorto73(next)&&next.uid===x.uidSuccessivo&&next.container===t.container&&next.ritiro===t.destinazione&&normalizeTrip(next).start>n.start;
 if(x.tipo?.endsWith('_viaggio')?!nextOK:!!x.viaggioSuccessivo||t.destinazione!==magazzino)add('PASSAGGIO_VIAGGIO_NON_VERIFICATO73','Destinazione magazzino o passaggio al viaggio successivo non confermato.');
 if(all.some(v=>live(v)&&v.container===t.container&&v.uid!==t.uid&&(!nextOK||v.uid!==next.uid)))add('CONTAINER_IMPEGNATO73','Container impegnato da una richiesta diversa dal passaggio esplicito.');
 if(!errors.length&&ps){
   const envLP={...env,porto73Attivo:true},probs=validateTrip(n,envLP),ev=probs.length?null:evaluate({base:t.ritiro,formati:[n.formato],compagnie:[n.compagnia]},[n],envLP,cfg);
   if(!ev?.ok)add('SEQUENZA_RITIRO_NON_FATTIBILE73','Ritiro non convalidabile dal motore, finestra o compatibilità non rispettata.');
   else{const p=ev.per[0],f=cf.fasce[ps.s.fascia],d0=dayIndex(n.data)*1440;if(p.begin<d0+f.da||p.end>d0+f.a||nextOK&&p.end>normalizeTrip(next).start)add('FASCIA_RITIRO_NON_FATTIBILE73','Il ritiro supera la fascia o l’ora del viaggio collegato.');}
 }
 if(r)sources.ritiro={osservazione:o?.id??null,ciclo:x.ciclo,riferimento:r.rifAutorizzazione,apertura:x.apertura,cutoff:x.cutoff,pienoVuoto:x.pienoVuoto,viaggioSuccessivo:x.viaggioSuccessivo??null};
 return {errors,warnings,sources,r,nextOK};
}
/** Input capture is atomic responsibility of caller. Snapshot age is a
 * conservative review gate, not evidence that the remote terminal is live. */
export function preparaPorto73({S,obs,navi=[],snapshot,now,env,cfg,magazzino,fasce,scenariRischio,posizioni=[],selezioni=[],statoFasce=[],regimeCompleto=false,navettaInclusaFascia=false,ritiriPorto=[]}){
  if(!S||!Array.isArray(S.trips)||!Array.isArray(S.sospesi??[])||!Array.isArray(obs)||!Array.isArray(navi)||!Array.isArray(posizioni)||!Array.isArray(selezioni)||!Array.isArray(ritiriPorto)||!env?.loc||!cfg)throw Error('Snapshot porto non utilizzabile');
  const ora=oraItalia73(now),at=Date.parse(snapshot?.osservatoIl??'');
  const captureOK=['simulazione','locale'].includes(snapshot?.tipo)&&snapshot.completo===true&&txt(snapshot.revisione)&&finiteTs(at,now)&&now-at<=300000;
  const config0={attivo:true,modalita:'simulazione',importoFasciaCents:1500,regimeCompleto,navettaInclusaFascia,fasce,scenariRischio,attestazioni:[],statoFasce,verificato:true,fonte:'Configurazione esplicita per anteprima',rilevatoIl:Number.isFinite(at)?new Date(at).toISOString():new Date(now).toISOString()};
  const cf=configuraPorto73(config0);
  const trips=S.trips.map(copy),all=[...S.trips,...(S.sospesi??[])],active=trips.filter(t=>live(t)&&candidatoPorto73(t)),diagnostica=[],attestazioni=[],esclusioni=[];
  // Current local record list as the existing app reads it; do not merge
  // suspended or deleted trips into a proposal.
  const cleanObs=obs.filter(o=>o?.origine==='reale'&&!o.annullata&&o.dati&&typeof o.dati==='object'),containers=teste(cleanObs),R=registro(cleanObs);
  const pc=confermaPosizioni(active,posizioni,selezioni,now,cf.fasce);
  const idCounts=new Map(),uidCounts=new Map();
  for(const t of all){idCounts.set(t.id,(idCounts.get(t.id)??0)+1);uidCounts.set(t.uid,(uidCounts.get(t.uid)??0)+1);}
  // Duplicate/blank IDs invalidate the request partition; doing a partial
  // optimization would hide duplicated records instead of explaining them.
  const invalidBooking=R.some(b=>!b||!txt(b.id)||!Array.isArray(b.ritiri??[])||(b.riusi!=null&&(typeof b.riusi!=='object'||Array.isArray(b.riusi)))||(b.ritiri??[]).some(r=>!r||!txt(r.uid)));
  const invalidPartition=all.some(t=>!txt(t.id)||!txt(t.uid)||idCounts.get(t.id)>1||uidCounts.get(t.uid)>1);
  for(const t of active){
    const errors=[],warnings=[],sources={},add=(c,m)=>errors.push(no(c,m));
    let enriched=t;
    if(!captureOK)add('SNAPSHOT_INCOMPLETO_O_SCADUTO73','Acquisisci uno snapshot locale coerente e aggiornato.');
    if(invalidBooking)add('REGISTRO_BOOKING_CORROTTO73','Registro booking con struttura non valida.');
    if(invalidPartition)add('IDENTITA_VIAGGI_NON_UNIVOCA73','Archivio viaggi con ID mancanti o duplicati.');
    const ps=pc.ok.get(t.id);for(const q of pc.issues.get(t.id)??[])errors.push(q);
    if(regimeCompleto&&new Date(t.data+'T00:00:00Z').getUTCDay()===6)warnings.push(no('EXTRA_SABATO_PORTO_DA_VERIFICARE73','Quota base €15/€30; eventuale trattamento sabato non confermato.'));
    if(ritiroLP73(t)){
      const q=verificaRitiroSnapshot73({t,all,S,obs,ritiriPorto,at,ora,cf,env,cfg,magazzino,ps,regimeCompleto});
      errors.push(...q.errors);warnings.push(...q.warnings);Object.assign(sources,q.sources);
      if(errors.length){
        esclusioni.push({id:t.id,code:errors[0].codice,reason:errors.map(e=>e.testo).join(' ')});
        if(q.nextOK)esclusioni.push({id:t.porto73.viaggioSuccessivo,code:'RITIRO_PRECEDENTE_NON_VERIFICATO73',reason:'Il container del viaggio non ha un ritiro precedente convalidato.'});
      }else{
        const x=t.porto73,r=q.r;
        attestazioni.push({viaggio:t.id,container:t.container,ciclo:x.ciclo,terminal:t.ritiro,destinazione:t.destinazione,data:t.data,fascia:ps.s.fascia,posizione:ps.s.posizione,tipoMovimento:x.tipo,pienoVuoto:x.pienoVuoto,ritiroAutorizzato:true,rifAutorizzazione:x.rifAutorizzazione,osservazioneContainer:r.osservazioneContainer,apertura:x.apertura,cutoff:x.cutoff,servizioMin:x.servizioMin,viaggioSuccessivo:x.viaggioSuccessivo??null,uidSuccessivo:x.uidSuccessivo??null,verificato:true,fonte:r.fonte,rilevatoIl:new Date(at).toISOString(),terminalLoc:copy(env.loc[t.ritiro]),fonti:copy(sources)});
      }
      diagnostica.push({id:t.id,uid:t.uid,container:t.container??null,tipoMovimento:tipoLP73(t),stato:errors.length?'da_verificare':'verificato_nello_snapshot',fascia:ps?.s.fascia??null,posizione:ps?.s.posizione??null,errors,warnings,fonti:sources});
      continue;
    }
    if(t.servizio!=='Lavorato Porto'||t.mag64?.tipo!=='porto'||t.tipo!=='diretto'||t.recupero!==true||t.operazione!=='carico'||t.dh||t.merged||t.via?.length||t.deposito68||!t.mag64?.ciclo||!txt(magazzino)||t.ritiro!==magazzino||t.mag64.magazzino!==magazzino||t.ritiro===t.destinazione||t.destinazione!==t.riconsegna||!env.loc[magazzino]||!['porto','terminal','terminal_esterno'].includes(env.loc[t.destinazione]?.tipo)||!validateIso6346(t.container).ok)add('SERVIZIO_PORTO_NON_COERENTE73','Il viaggio non è un pieno export diretto dal piazzale al terminal con container valido.');
    const cs=osservazione(obs,'container',t.container,at),c=containers.find(v=>v.numero===t.container),m=c?.mag;
    if(cs.errore||!c||JSON.stringify(c)!==JSON.stringify(cs.dati))add(cs.errore??'CONTAINER_NON_VERIFICATO73','Ultima permanenza del container non verificabile.');
    if(!m||!inMagazzino(c)||m.fase!=='pieno'||c?.direzione!=='export'||c?.pienoVuoto!=='pieno'||c?.stato!=='pieno_piazzale'||m.uscita!=null||m.ciclo!==t.mag64?.ciclo||nz(c.compagnia)!==nz(t.compagnia)||c.formato!==t.formato||nz(m.booking)!==nz(t.booking)||m.porto!==t.destinazione||!Number.isSafeInteger(m.n)||m.n<1||!Number.isSafeInteger(m.rev)||m.rev<1||!finiteTs(m.ingresso,at))add('PERMANENZA_NON_COERENTE73','Pieno, ciclo, compagnia, formato, booking o piazzale non coerenti.');
    if(!m?.acc||m.acc.stato!=='accettato'||!FONTI_ACC.includes(m.acc.fonte)||!finiteTs(m.acc.ts,at))add('PIENO_NON_ACCETTATO73','Accettazione corrente del pieno assente, revocata o senza fonte.');
    if(!m?.pren||m.pren.uid!==t.uid||m.pren.id!==t.id||m.pren.tipo!=='porto'||!finiteTs(m.pren.ts,at)||m.pren.ts<m.ingresso)add('PRENOTAZIONE_NON_CORRENTE73','Prenotazione fisica non corrispondente al viaggio.');
    if(all.filter(v=>live(v)&&v.container===t.container).length!==1||attivi(S,t.container).some(v=>v.uid!==t.uid&&live(v)))add('CONTAINER_IMPEGNATO73','Container in più richieste attive, anche sospese.');
    if(all.some(v=>v.uid!==t.uid&&v.container===t.container&&v.mag64?.ciclo===m?.ciclo&&v.esec==='completato'))add('CICLO_GIA_CONSUMATO73','Ciclo già utilizzato da un viaggio concluso.');
    const dep=S.trips.filter(v=>v.id===m?.da);
    const d=dep[0];if(dep.length!==1||d.esec!=='completato'||d.annullato||d.eliminato||d.tipo!=='diretto'||d.recupero||d.operazione!=='carico'||d.container!==t.container||d.riconsegna!==magazzino||d.deposito68?.porto!==t.destinazione||nz(d.booking)!==nz(t.booking)||nz(d.compagnia)!==nz(t.compagnia)||d.formato!==t.formato||!txt(d.bk68))add('DEPOSITO_NON_VERIFICATO73','Viaggio originario di deposito completato non trovato o incoerente.');
    const b=d?.bk68?R.find(b=>b.id===d.bk68):null,br=b?osservazione(obs,'booking',b.id,at):null;
    if(!b||br?.errore||JSON.stringify(br?.dati)!==JSON.stringify(b)||b.id!==chiaveBk(b)||nz(b.numero)!==nz(t.booking)||nz(b.compagnia)!==nz(t.compagnia)||b.terminal!==t.destinazione||b.formato&&b.formato!==t.formato||!FONTI_ACC.includes(b.fonte)||!Number.isSafeInteger(b.rev)||b.rev<1||!Number.isSafeInteger(b.qta)||b.qta<1||b.validoFino&&(!date(b.validoFino)||t.data>b.validoFino||ora.oggi>b.validoFino))add('BOOKING_NON_VERIFICATO73','Identità, validità, fonte o quantità autorizzata del booking non verificabile.');
    if(b&&!invalidBooking){
      const bk=trovaBk(R,d),cnt=contatori(b,S),rit=R.flatMap(q=>(q.ritiri??[]).filter(r=>r.uid===d?.uid).map(r=>({q,r})));
      // Existing unit belongs to origin deposit, never to the new porto leg.
      if(bk?.id!==b.id||cnt.eccesso>0||rit.length!==1||rit[0].q.id!==b.id||rit[0].r.numero!==t.container||!finiteTs(rit[0].r.ts,at)||t.bk68||R.some(q=>(q.ritiri??[]).some(r=>r.uid===t.uid)||Object.hasOwn(q.riusi??{},t.uid)))add('BOOKING_UNITA_DUPLICATA_O_NON_TRACCIATA73','Unità originaria non dimostrata, capienza superata o seconda riserva sul lavorato porto.');
      sources.booking={id:b.id,rev:b.rev,obs:br?.obs,usati:cnt.usati,autorizzati:cnt.autorizzati,residui:cnt.residui};
      const f=finestraVerificata(t,b,R,navi,at,ora);errors.push(...f.reasons);enriched=f.enriched;sources.finestra={apertura:f.apertura,cutoff:f.cutoff,fonte:f.fonte};
    }
    if(c&&m){sources.magazzino={ciclo:m.ciclo,n:m.n,rev:m.rev,obs:cs.obs,accettazione:m.acc?.fonte,deposito:m.da};if(!statoPronto(c,S,now).ok)warnings.push(no('DA_PREPARARE73','Pronto su rimorchio non confermato; verifica preparazione.'));}
    if(!errors.length){
      const n=normalizeTrip(enriched),probs=validateTrip(n,env);
      const ev=probs.length?null:evaluate({base:magazzino,formati:[n.formato],compagnie:[n.compagnia]},[n],env,cfg);
      if(!ev?.ok)add('SEQUENZA_PORTO_NON_FATTIBILE73','Il motore non convalida il percorso nominale, la compatibilità o la finestra.');
      else{
        const arr=ev.seg.find(s=>s.k==='guida-carico'&&s.b===n.destinazione)?.to,end=ev.per[0]?.end,loc=env.loc[n.destinazione],f=cf.fasce[ps.s.fascia],d0=dayIndex(n.data)*1440;
        if(!Number.isSafeInteger(arr)||!Number.isSafeInteger(end)||end-arr>1440||ev.per[0].begin<d0+f.da||end>d0+f.a)add('FASCIA_NON_FATTIBILE73','Il viaggio supera la fascia confermata.');
        else for(let m=arr;m<=end;m++){const o=safeOpen(loc,m);if(o.noData||!o.ok){add('ORARIO_TERMINAL_NON_VERIFICATO73','Orario del terminal mancante o chiusura durante la consegna.');break;}}
      }
    }
    if(errors.length){esclusioni.push({id:t.id,code:errors[0].codice,reason:errors.map(e=>e.testo).join(' ')});}
    else{
      const n=trips.find(x=>x.id===t.id),idx=trips.indexOf(n);trips[idx]=copy(enriched);
      attestazioni.push({viaggio:t.id,container:t.container,ciclo:m.ciclo,magazzino:t.ritiro,terminal:t.destinazione,booking:t.booking,data:t.data,fascia:ps.s.fascia,posizione:ps.s.posizione,presente:true,depositoCompletato:true,accettazione:'accettato',fonteAccettazione:m.acc.fonte,apertura:enriched.accettazione.apertura,cutoff:enriched.accettazione.cutoff,verificato:true,fonte:'Snapshot locale: '+cs.obs+' / '+br.obs,rilevatoIl:new Date(at).toISOString(),terminalLoc:copy(env.loc[t.destinazione]),fonti:copy(sources)});
    }
    diagnostica.push({id:t.id,uid:t.uid,container:t.container??null,tipoMovimento:tipoLP73(t),stato:errors.length?'da_verificare':'verificato_nello_snapshot',fascia:ps?.s.fascia??null,posizione:ps?.s.posizione??null,errors,warnings,fonti:sources});
  }
  return {ok:captureOK&&!invalidPartition&&!invalidBooking,bozza:true,solaLettura:true,oggi:ora.oggi,revisione:snapshot?.revisione??null,trips,economiaPorto:{...config0,attestazioni},esclusioniOperative:[...new Map(esclusioni.map(e=>[e.id,e])).values()],diagnostica};
}
/** A single read-only command: collect, validate and calculate a preview.
 * Caller still owns operational exclusions, locks and verified economics.
 * Snapshot is never exposed to any UI save/publish path. */
export function propostaPortoSnapshot73({fonte,input={},integrazione73=false}){
  const p=preparaPorto73(fonte);
  if(fonte.S.prog?.approval||fonte.S.approval||Object.keys(fonte.S.prog?.conf53??fonte.S.conf53??{}).length)return {ok:false,stato:'no_go',motivo:'PROGRAMMAZIONE_CONFERMATA_DA_PRESERVARE73',bozza:true,diagnostica:p.diagnostica,proposta:null};
  if(!p.ok)return {ok:false,stato:'no_go',motivo:'SNAPSHOT_NON_VALIDO73',bozza:true,diagnostica:p.diagnostica,proposta:null};
  const esclusi=new Map((input.esclusioniOperative??[]).map(x=>[x.id,x]));
  for(const e of p.esclusioniOperative)if(!esclusi.has(e.id))esclusi.set(e.id,e);
  const locks={...(fonte.S.locks??{})};
  for(const [id,d]of input.confermati instanceof Map?input.confermati:Object.entries(input.confermati??{})){
    if(Object.hasOwn(locks,id)&&locks[id]!==d)return {ok:false,stato:'no_go',motivo:'BLOCCO_INCOERENTE73',bozza:true,diagnostica:p.diagnostica,proposta:null};
    Object.defineProperty(locks,id,{value:d,enumerable:true,writable:true,configurable:true});
  }
  const pianifica=integrazione73===true?propostaAttese73:piano72;
  const r=pianifica({...input,trips:p.trips,drivers:input.drivers??copy(fonte.S.drivers??[]),env:fonte.env,cfg:fonte.cfg,oggi:p.oggi,osservatoIl:fonte.snapshot.osservatoIl,confermati:locks,esclusioniOperative:[...esclusi.values()],economia:{...input.economia,porto73:p.economiaPorto}});
  return {ok:r.ok,stato:r.stato,motivo:r.motivo,bozza:true,solaLettura:true,revisione:p.revisione,diagnostica:p.diagnostica,proposta:r};
}
