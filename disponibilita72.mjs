/** V7.2 Fase 2 - controlli aggiuntivi, puri. Non è una certificazione tachigrafica. */
import { dayIndex, dayToDate, parseTime, weekKey, normalizeTrip, validateTrip, evaluate } from './engine.js';
import { alla, haSemirimorchio, sganciaAggancia } from './autisti.js';
const MIN = 1440;
const dataValida = d => dayIndex(d) != null && dayToDate(dayIndex(d)) === d;
const minuti = s => s === '24:00' ? MIN : parseTime(s);
const metadati = r => r?.verificato === true && typeof r.fonte === 'string' && r.fonte.trim() && typeof r.rilevatoIl === 'string' && Number.isFinite(Date.parse(r.rilevatoIl));
const motivo = (codice, dettaglio, r = {}) => ({ codice, dettaglio, fonte: r.fonte ?? null, rilevatoIl: r.rilevatoIl ?? null });
const intersect = (A, B) => A.flatMap(([a,b]) => B.map(([x,y]) => [Math.max(a,x),Math.min(b,y)]).filter(([x,y]) => x < y));
const union = intervals => {
  const out=[]; for (const [a,b] of [...intervals].sort((x,y)=>x[0]-y[0]||x[1]-y[1])) {
    const p=out.at(-1); if(p && a<=p[1]) p[1]=Math.max(p[1],b); else out.push([a,b]);
  } return out;
};

/** Le dichiarazioni del responsabile (fonte + timestamp) possono solo restringere.
 * Una finestra indica l'intervallo in cui l'autista può effettivamente impegnarsi. */
export function giornataDisponibile(driver, data, { disponibilita = [] } = {}) {
  if (!dataValida(data)) throw new Error('Data non valida');
  const motivi=[], avvisi=[]; let finestre=[[0,MIN]], noto=false;
  if (driver.indisponibile?.includes(data)) { noto=true; finestre=[]; motivi.push(motivo('ASSENTE','Assenza dichiarata in anagrafica',{fonte:'anagrafica'})); }
  for(const r of disponibilita.filter(r=>r.autista===driver.id&&r.data===data)){
    if(!metadati(r)){avvisi.push(motivo('DISPONIBILITA_DA_VERIFICARE','Dichiarazione non verificata',r));continue;}
    if(r.stato==='assente'){noto=true;finestre=[];motivi.push(motivo('ASSENTE','Assenza verificata',r));continue;}
    if(r.stato==='disponibile'){noto=true;continue;}
    if(r.stato==='parziale'&&Array.isArray(r.finestre)&&r.finestre.length){
      const W=r.finestre.map(w=>Array.isArray(w)&&w.length===2?w.map(minuti):[null,null]);
      if(W.every(([a,b])=>a!=null&&b!=null&&a<b)) {noto=true;finestre=intersect(finestre,union(W));motivi.push(motivo('FINESTRA','Disponibilità parziale verificata',r));continue;}
    }
    avvisi.push(motivo('DISPONIBILITA_DA_VERIFICARE','Finestra o stato non verificabile',r));
  }
  if(!noto)avvisi.push(motivo('DISPONIBILITA_DA_VERIFICARE','Nessuna disponibilità dichiarata'));
  const stato=noto&&!finestre.length?'non_disponibile':!noto||avvisi.length?'da_verificare':'ok';
  return {data,stato,finestre:noto?finestre:null,minutiDisponibili:noto?finestre.reduce((n,[a,b])=>n+b-a,0):null,motivi,avvisi};
}

/** Separare le giornate utili certe e potenziali: una giornata di assenza
 * non entra né nel denominatore economico né nelle giornate residue. */
export function giornateUtili72(driver, date, opts = {}) {
  const giorni=[...new Set(date)].sort().map(d=>giornataDisponibile(driver,d,opts));
  const disponibili=giorni.filter(d=>d.stato==='ok').map(d=>d.data), daVerificare=giorni.filter(d=>d.stato==='da_verificare').map(d=>d.data), assenze=giorni.filter(d=>d.stato==='non_disponibile').map(d=>d.data);
  return {giorni,disponibili,daVerificare,assenze,utiliCerti:disponibili.length,utiliPotenziali:disponibili.length+daVerificare.length};
}

const attivita = new Set(['guida','lavoro','pausa','riposo','disponibilita','occupato']);
const lavoro = t=>['guida','lavoro'].includes(t);
// 'occupato' prova solo che la persona era impegnata, non la continuità del turno.
const occupato = t=>['guida','lavoro','disponibilita'].includes(t);
const durata = xs=>union(xs).reduce((n,[a,b])=>n+b-a,0);
const limiti = ['maxDrive','maxDriveExt','extPerWeek','breakAfter','breakMin','maxSpan','maxSpanReduced','reducedPerWeek','dailyRest','dailyRestReduced','weekDrive','fortnightDrive','maxWorkWeek','nightWork','weeklyRestReduced'];
const overlaps = (a,b)=>a.da<b.a&&b.da<a.a;
const tipoPianificato = k=>k.startsWith('guida-')?'guida':k==='servizio'?'lavoro':k==='pausa'?'pausa':'disponibilita';

/** La cronologia usa gli stessi minuti assoluti locali del motore (non epoch UTC).
 * Record verificati non possono essere duplicati nel conteggio. Record senza prova
 * non diventano limiti; l'assenza di prove non diventa riposo. */
export function controllaSequenza72(driver, ev, { cfg, disponibilita = [], storico = [] } = {}) {
  const blocchi=[], avvisi=[], warnings=new Set();
  const warn=(code,detail,r)=>{const k=code+'|'+detail;if(!warnings.has(k)){warnings.add(k);avvisi.push(motivo(code,detail,r));}};
  const block=(code,detail,r)=>{if(!blocchi.some(x=>x.codice===code&&x.dettaglio===detail))blocchi.push(motivo(code,detail,r));};
  if(!ev?.ok) return {stato:'non_disponibile',fattibile:false,blocchi:[motivo('PIANO_NON_VALIDO',ev?.reason??'Sequenza non valida')],avvisi};
  if(!limiti.every(k=>Number.isFinite(cfg?.[k])&&cfg[k]>=0) || cfg.dailyRestReduced<=0 || cfg.breakMin<=0) throw new Error('Parametri del motore mancanti o non validi');
  const D=ev.duties??[], P=(ev.seg??[]).filter(s=>s.to>s.from).map(s=>({da:s.from,a:s.to,tipo:tipoPianificato(s.k),piano:true}));
  if(!D.length)return {stato:'ok',fattibile:true,blocchi,avvisi};
  const inizio=Math.min(...D.map(d=>d.start)),fine=Math.max(...D.map(d=>d.end));
  const w0=weekKey(Math.floor(inizio/MIN)),wf=weekKey(Math.floor(Math.max(inizio,fine-1)/MIN));
  // Include viaggio a vuoto, attese e impegno, non solo l'ora di appuntamento.
  for(const d of D)for(let k=Math.floor(d.start/MIN); k<=Math.floor(Math.max(d.start,d.end-1)/MIN);k++){
    const data=dayToDate(k),g=giornataDisponibile(driver,data,{disponibilita});
    g.avvisi.forEach(a=>warn(a.codice,data+': '+a.dettaglio,a));
    const a=Math.max(d.start,k*MIN)-k*MIN,b=Math.min(d.end,(k+1)*MIN)-k*MIN;
    if(g.finestre&&!g.finestre.some(([x,y])=>a>=x&&b<=y))block('FUORI_DISPONIBILITA',data+': impegno fuori dalla finestra consentita',g.motivi[0]);
  }
  const H=[], seen=new Set();
  for(const r of storico.filter(r=>r.autista===driver.id)){
    if(!metadati(r)||!attivita.has(r.tipo)||!Number.isSafeInteger(r.da)||!Number.isSafeInteger(r.a)||r.da>=r.a){warn('ORE_PREGRESSE_DA_VERIFICARE','Intervallo storico non verificato',r);continue;}
    if(r.a<=(w0-7)*MIN||r.da>=(wf+7)*MIN)continue;
    const key=[r.da,r.a,r.tipo].join('|');if(seen.has(key))continue;seen.add(key);H.push({...r,piano:false});
    if(r.tipo==='occupato')warn('ORE_PREGRESSE_DA_VERIFICARE','Impegno noto, ore effettive di guida/lavoro non note',r);
    // Un viaggio pianificato non può occupare un intervallo reale già registrato.
    if(D.some(d=>d.start<r.a&&r.da<d.end))block('ATTIVITA_PREGRESSA_SOVRAPPOSTA','Impegno pianificato sovrapposto a un intervallo reale',r);
  }
  H.sort((a,b)=>a.da-b.da||a.a-b.a);
  // Conflitti storici: avviso; sommare l'unione e mai il doppio.
  if(H.some((r,i)=>H.slice(0,i).some(x=>overlaps(r,x)&&r.tipo!==x.tipo&&r.tipo!=='occupato'&&x.tipo!=='occupato')))warn('ORE_PREGRESSE_DA_VERIFICARE','Intervalli storici sovrapposti o incoerenti');
  const copertura=union(H.filter(r=>r.tipo!=='occupato').map(r=>[r.da,r.a]));
  if(!copertura.some(([a,b])=>a<=(w0-7)*MIN&&b>=inizio))warn('ORE_PREGRESSE_DA_VERIFICARE','Storico completo di guida, lavoro e riposi non disponibile');
  // Somme certe settimanali/bisettimanali: intervalli spezzati al confine della settimana.
  const tutti=[...H,...P], W=new Map();
  for(let w=w0-7;w<=wf;w+=7){
    const a=w*MIN,b=(w+7)*MIN;
    const somme=pred=>durata(tutti.filter(r=>pred(r.tipo)&&r.da<b&&r.a>a).map(r=>[Math.max(a,r.da),Math.min(b,r.a)]));
    W.set(w,{guida:somme(t=>t==='guida'),lavoro:somme(lavoro)});
  }
  for(let w=w0;w<=wf;w+=7){
    const x=W.get(w);if(x.guida>cfg.weekDrive)block('GUIDA_SETTIMANALE',`Settimana ${dayToDate(w)}: ${x.guida} min di guida`);
    if(x.lavoro>cfg.maxWorkWeek)block('LAVORO_SETTIMANALE',`Settimana ${dayToDate(w)}: ${x.lavoro} min di lavoro`);
    if(x.guida+W.get(w-7).guida>cfg.fortnightDrive)block('GUIDA_BISETTIMANALE',`Due settimane fino a ${dayToDate(w)} oltre il limite di guida`);
  }
  // Catene di attività note. Un intervallo ignoto più lungo del minimo
  // giornaliero potrebbe contenere riposo: non lo certifichiamo, ma non
  // dichiariamo una violazione non dimostrata. Per gap brevi, neppure un
  // riposo ottimale potrebbe separare i due turni.
  const A=union(tutti.filter(r=>occupato(r.tipo)).map(r=>[r.da,r.a]));
  const driving=union(tutti.filter(r=>r.tipo==='guida').map(r=>[r.da,r.a]));
  const working=union(tutti.filter(r=>lavoro(r.tipo)).map(r=>[r.da,r.a]));
  const count=(arr,a,b)=>durata(arr.filter(([x,y])=>x<b&&y>a).map(([x,y])=>[Math.max(x,a),Math.min(y,b)]));
  const groups=(arr,min)=>{const g=[];for(const [a,b]of arr){const p=g.at(-1);if(p&&a-p[1]<min)p[1]=Math.max(p[1],b);else g.push([a,b]);}return g;};
  const relevant=(a,b)=>D.some(d=>a<d.end&&d.start<b);
  // Estensioni e riposi ridotti: contiamo solo quelli dimostrati, mai quelli supposti.
  const ext=new Map(),red=new Map(),settimaneToccate=new Set(); let prev=null;
  for(const [a,b] of groups(A,cfg.dailyRestReduced)){
    const n=count(driving,a,b),work=count(working,a,b), w=weekKey(Math.floor(a/MIN));
    if(n>cfg.maxDrive)ext.set(w,(ext.get(w)??0)+1);
    const rest=prev==null?null:union(H.filter(r=>r.tipo==='riposo').map(r=>[r.da,r.a])).find(([x,y])=>x<=prev&&y>=a);
    const reduced=b-a>cfg.maxSpan || (rest&&a-prev>=cfg.dailyRestReduced&&a-prev<cfg.dailyRest);
    if(reduced)red.set(w,(red.get(w)??0)+1);
    prev=b;
    if(!relevant(a,b))continue;
    settimaneToccate.add(w);
    if(n>cfg.maxDriveExt)block('GUIDA_GIORNALIERA',`${n} min di guida nello stesso impegno`);
    if(b-a>cfg.maxSpanReduced)block('IMPEGNO_GIORNALIERO',`${b-a} min di impegno nello stesso turno`);
    const midnight=Math.floor(a/MIN)*MIN;const night=a<midnight+240||b>midnight+MIN;
    if(night&&work>cfg.nightWork)block('LAVORO_NOTTURNO',`${work} min di lavoro in turno notturno`);
  }
  for(const [w,n]of ext)if((w>=w0&&w<=wf||settimaneToccate.has(w))&&n>cfg.extPerWeek)block('ESTENSIONI_SETTIMANALI',`Settimana ${dayToDate(w)}: ${n} estensioni`);
  for(const [w,n]of red)if((w>=w0&&w<=wf||settimaneToccate.has(w))&&n>cfg.reducedPerWeek)block('RIPOSI_RIDOTTI',`Settimana ${dayToDate(w)}: ${n} riposi ridotti o impegni estesi`);
  // Per la guida continua, il gap utile a una pausa può essere anche ignoto;
  // se il gap è minore della pausa minima, nessuna pausa completa vi entra.
  for(const [a,b]of groups(driving,cfg.breakMin))if(relevant(a,b)&&count(driving,a,b)>cfg.breakAfter)block('GUIDA_CONTINUA','Guida continua oltre il limite anche ipotizzando la migliore pausa possibile');
  // Nessun intervallo di riposo settimanale è possibile in una settimana
  // completamente coperta da attività certe troppo ravvicinate (limite repo).
  for(let w=w0;w<=wf;w+=7){
    const a=w*MIN,b=(w+7)*MIN;
    if(fine<b)continue; // settimana futura non ancora completata
    const busy=A.filter(([x,y])=>x<b&&y>a).map(([x,y])=>[Math.max(a,x),Math.min(b,y)]);
    let p=a,gap=0;for(const [x,y]of busy){gap=Math.max(gap,x-p);p=Math.max(p,y);}gap=Math.max(gap,b-p);
    if(gap<cfg.weeklyRestReduced)block('RIPOSO_SETTIMANALE',`Settimana ${dayToDate(w)}: nessuna finestra sufficiente per il riposo`);
  }
  return {stato:blocchi.length?'non_disponibile':avvisi.length?'da_verificare':'ok',fattibile:!blocchi.length,blocchi,avvisi,orePerSettimana:Object.fromEntries([...W].map(([w,x])=>[dayToDate(w),x]))};
}

/** Valida la proposta del motore senza riscrivere orari, mezzi o storico. */
export function valutaDisponibilita72(driver, trips, opts) {
  const {env,cfg,sost}=opts;
  const ts=trips.map(normalizeTrip).sort((a,b)=>a.start-b.start||String(a.id).localeCompare(String(b.id)));
  const avvisi=[], ids=new Set();
  const stop=(codice,dettaglio)=>({stato:'non_disponibile',fattibile:false,blocchi:[motivo(codice,dettaglio)],avvisi});
  for(const t of ts){
    if(!t.id||ids.has(t.id))return stop('DATI','ID viaggio mancante o ripetuto');ids.add(t.id);
    if(!dataValida(t.data)||validateTrip(t,env).length)return stop('DATI',`Dati viaggio ${t.id} non validi`);
    if(t.esec&&!['da_ritirare','pronto','attesa_disp','da_verificare','programmato'].includes(t.esec))return stop('STATO_VIAGGIO','Viaggio già iniziato, terminato o annullato: non ripianificare');
    if(giornataDisponibile(driver,t.data,opts).stato==='non_disponibile')return stop('ASSENTE','Autista assente nella data');
    const d=alla(driver,t.data,sost);
    if((d.formati?.length&&!d.formati.includes(t.formato))||(d.compagnie?.length&&!d.compagnie.includes(t.compagnia)))return stop('COMPAT','Formato o compagnia incompatibili');
    if(sganciaAggancia(t)&&haSemirimorchio(d))return stop('SEMIRIMORCHIO','Semirimorchio fisso in dotazione nella data');
    if(sganciaAggancia(t)&&typeof d.semirimorchio!=='boolean')avvisi.push(motivo('SEMIRIMORCHIO_DA_VERIFICARE','Dotazione non dichiarata'));
    if(!d.formati?.length||d.fonte==='manuale'||!d.compagnie?.length)avvisi.push(motivo('COMPATIBILITA_DA_VERIFICARE','Compatibilità da verificare: anagrafica mancante o non specifica'));
  }
  // Se i formati non sono dichiarati, la compatibilità è ignota, non assenza.
  // La simulazione è condizionale e usa soltanto i formati delle richieste;
  // non modifica né amplia la compatibilità verificata dell'anagrafica.
  const simulato=driver.formati?.length?driver:{...driver,formati:[...new Set(ts.map(t=>t.formato))]};
  const pregresso=storicoDaViaggi72(driver,opts.viaggiEseguiti??[],opts);
  const ev=evaluate(simulato,ts,env,cfg),r=controllaSequenza72(driver,ev,{...opts,storico:[...(opts.storico??[]),...pregresso.intervalli]});
  r.avvisi.push(...avvisi,...pregresso.avvisi);
  if(r.fattibile&&r.avvisi.length)r.stato='da_verificare';
  return {...r,ev};
}

/** Adattatore per gli orari reali già salvati dall'app. Non deduce guida,
 * lavoro, riposo o posizione da durata di un viaggio. L'asse UTC locale del
 * motore non distingue ore ripetute dal cambio d'ora: in quel caso avvisa. */
export function storicoDaViaggi72(driver, viaggi, { osservatoIl, fuso = 'Europe/Rome' } = {}) {
  if(!viaggi.length)return {intervalli:[],avvisi:[]};
  const formatter=new Intl.DateTimeFormat('en-GB',{timeZone:fuso,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const local=ms=>{const p=Object.fromEntries(formatter.formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return dayIndex(`${p.year}-${p.month}-${p.day}`)*MIN+Number(p.hour)*60+Number(p.minute);};
  const intervalli=[],avvisi=[];
  for(const t of viaggi.filter(t=>t.autista===driver.id&&['completato','in_viaggio','sganciato','pronto_agganciare','da_riconsegnare'].includes(t.esec))){
    const meta={fonte:'viaggio registrato',rilevatoIl:osservatoIl};
    const a=t.tsIn,b=t.esec==='completato'?t.tsFine:Date.parse(osservatoIl);
    if(!Number.isFinite(a)||!Number.isFinite(b)||!Number.isFinite(new Date(a).getTime())||!Number.isFinite(new Date(b).getTime())||!Number.isFinite(Date.parse(osservatoIl))||a>=b||b>Date.parse(osservatoIl)) {avvisi.push(motivo('ORE_PREGRESSE_DA_VERIFICARE','Orari effettivi del viaggio mancanti o incoerenti',meta));continue;}
    const x=local(a),y=local(b);
    if(Math.abs((y-x)-(b-a)/60000)>1){avvisi.push(motivo('ORE_PREGRESSE_DA_VERIFICARE','Intervallo attraversa il cambio di ora: non convertibile in modo univoco',meta));continue;}
    const end=y+(b%60000!==0?1:0);
    intervalli.push({autista:driver.id,da:x,a:end,tipo:'occupato',verificato:true,...meta});
    if(t.esec!=='completato')avvisi.push(motivo('ORE_PREGRESSE_DA_VERIFICARE','Viaggio in corso: fine futura non confermata',meta));
  }
  return {intervalli,avvisi};
}

/** Gate di proposta: il chiamante conserva l'avviso anche dopo la conferma.
 * La conferma esplicita non modifica la classificazione né supera un blocco. */
export const confermabile72 = (esito, confermaEsplicita = false) => esito?.fattibile === true && Array.isArray(esito.blocchi) && !esito.blocchi.length && (esito.stato === 'ok' || esito.stato === 'da_verificare' && confermaEsplicita === true);
