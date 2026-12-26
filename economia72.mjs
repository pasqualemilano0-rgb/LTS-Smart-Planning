/** V7.2 Fase 3: economia di proposta in centesimi. Nessuna scrittura o tariffa presunta. */
import { dayIndex, dayToDate, parseTime } from './engine.js';
import { giornateUtili72 } from './disponibilita72.mjs';
import { applicaExtra72 } from './extra72.mjs';
import { candidatoPorto73,analisiPortoGenerata73 } from './porto73.mjs';
const norm=x=>String(x??'').normalize('NFC').trim().replace(/\s+/gu,' ').toUpperCase();
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const dataValida=d=>dayIndex(d)!=null&&dayToDate(dayIndex(d))===d;
const cents=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const euro=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&Math.abs(x*100-Math.round(x*100))<1e-6?cents(Math.round(x*100)):null;
const sum=xs=>{let n=0;for(const x of xs){if(cents(x)==null)return null;n+=x;if(!Number.isSafeInteger(n))throw new Error('Totale oltre precisione in centesimi');}return n;};
const lookup=(o,id)=>o instanceof Map?o.get(id):Object.hasOwn(o??{},id)?o[id]:undefined;
const meta=r=>r?.verificato===true&&typeof r.fonte==='string'&&r.fonte.trim()&&typeof r.rilevatoIl==='string'&&Number.isFinite(Date.parse(r.rilevatoIl));
const unici=(list,etichetta)=>{const m=new Map();for(const x of list){if(typeof x?.id!=='string'||!x.id.trim()||m.has(x.id))throw new Error(etichetta+': ID mancante o duplicato');m.set(x.id,x);}return m;};
const escluso=t=>t.esec==='annullato'||t.annullato===true||t.eliminato===true;
const iniziato=t=>!!t.esec&&!['da_ritirare','pronto','attesa_disp','da_verificare','programmato'].includes(t.esec);
const congelato=(t,locks)=>iniziato(t)||t.approvato===true||lookup(locks,t.id)!=null;
const servizio=t=>t.servizioTariffario??(t.dh?'drop_hook':t.recupero&&t.tipo==='diretto'?'aggancio':t.tipo==='sgancio'&&!t.recupero?'sgancio':t.tipo==='diretto'?'diretto':null);
const sede=t=>t.sedeTariffaria??(t.mag64||t.deposito68||t.porto73?null:t.recupero?t.ritiro:t.destinazione);
const issue=(r,c)=>{if(!r.avvisi.includes(c))r.avvisi.push(c);};
const nonverificato=(motivo,ids=[])=>({stato:'da_verificare',motivo,ids});

/** Corrispondenza esplicita per cliente/sede/servizio. '*' è un jolly scelto
 * dal titolare, non un default implicito. Una parità in conflitto non sceglie
 * secondo l'ordine di inserimento. Una regola specifica incompleta non ripiega. */
export function regolaEconomica72(regole,{cliente,sede:site,servizio:svc,data}){
  if(!dataValida(data)||!norm(cliente)||!String(site??'').trim()||!norm(svc))return nonverificato('CHIAVE_TARIFFA_INCOMPLETA');
  const keys=['cliente','sede','servizio'];const expected={cliente:norm(cliente),sede:String(site),servizio:norm(svc)};
  const valid=regole.filter(r=>keys.every(k=>r[k]==='*'||(k==='sede'?String(r[k])===expected[k]:norm(r[k])===expected[k]))&&
    // Una data invalida su una regola corrispondente resta un conflitto da verificare,
    // non abilita silenziosamente la tariffa meno specifica.
    ((r.dal&&r.al&&r.dal>r.al)||((!r.dal||!dataValida(r.dal)||r.dal<=data)&&(!r.al||!dataValida(r.al)||data<=r.al))));
  if(!valid.length)return nonverificato('REGOLA_MANCANTE');
  const spec=r=>keys.filter(k=>r[k]!=='*').length;
  const max=Math.max(...valid.map(spec)),best=valid.filter(r=>spec(r)===max).sort((a,b)=>cmp(String(a.id),String(b.id)));
  if(best.some(r=>!meta(r)||!r.id||(r.dal&&!dataValida(r.dal))||(r.al&&!dataValida(r.al))||(r.dal&&r.al&&r.dal>r.al)))return nonverificato('REGOLA_NON_VERIFICATA',best.map(r=>r.id));
  const signature=r=>JSON.stringify([r.trasfertaCents??null,r.extraCents??null,r.navettaCents??null,r.modo??null,r.attribuzione??null,r.importoUnicoCents??null]);
  if(new Set(best.map(signature)).size!==1)return nonverificato('REGOLA_IN_CONFLITTO',best.map(r=>r.id));
  return {stato:'ok',regola:best[0],ids:best.map(r=>r.id)};
}
const chiave=(t,svc=servizio(t),data=t.data)=>({cliente:t.cliente,sede:sede(t),servizio:svc,data});
const valoreReg=(r,k)=>r.stato==='ok'?cents(r.regola[k]):null;
const quotaPorto=r=>Object.hasOwn(r,'portoCents')?sum([r.portoCents,Object.hasOwn(r,'portoSabatoCents')?r.portoSabatoCents:0]):0;
const totRiga=r=>r.congelato?r.registratoCents:sum([r.trasfertaCents,r.extraCents,r.navettaCents,quotaPorto(r)]);

/** Eventi di navetta dal motore, compresi quelli non accreditati per ripetizione.
 * Giorno della partenza, non data dell'appuntamento del viaggio. */
export function navetteDaPiano72(piano){
  const out=[];for(const b of piano.byDriver??[])for(const s of b.ev?.seg??[]){
    if(s.k==='guida-vuoto'&&['navetta','navetta-ripetuta'].includes(s.nav))out.push({autista:b.driver.id,viaggio:s.trip,data:dayToDate(Math.floor(s.from/1440)),minuto:s.from});
  }return out;
}

/** Valorizza solo bozze assegnate. Snapshot approvati/in corso/conclusi restano
 * opachi e immutati. Un totale noto non è un dettaglio di trasferta/extra noto. */
// Only the optimising caller may reuse results between synchronous proposals.
// Direct calculation, and the final independently recalculated proposal, remain
// on the original resolver. No tariff or missing value is synthesized.
export function calcolaEconomia72(input){return calcolaEconomiaInterna72(input);}
export function creaValutatoreEconomia72(tariffe=[],regoleRotazione=[]){
  const resolver=regole=>{
    const cache=new Map();
    return key=>{
      const parti=[key.cliente,key.sede,key.servizio,key.data];
      if(parti.some(x=>x!=null&&typeof x!=='string'))return regolaEconomica72(regole,key);
      const k=JSON.stringify(parti);
      if(!cache.has(k)){const v=regolaEconomica72(regole,key);if(cache.size>=4096)return v;cache.set(k,v);}
      return cache.get(k);
    };
  };
  const tariffa=resolver(tariffe),rotazione=resolver(regoleRotazione);
  return input=>calcolaEconomiaInterna72({...input,tariffe,regoleRotazione},tariffa,rotazione);
}
function calcolaEconomiaInterna72({trips,assegnazioni={},confermati={},tariffe=[],regoleRotazione=[],rotazioni=[],navette=null,statoNavetta=[],regoleExtra=[],statoExtraGiornaliero=[],porto73=null,oggi},risolviTariffa=key=>regolaEconomica72(tariffe,key),risolviRotazione=key=>regolaEconomica72(regoleRotazione,key)){
  if(!dataValida(oggi))throw new Error('Oggi non valido');
  unici(tariffe,'tariffe');unici(regoleRotazione,'regole rotazione');
  const T=unici(trips,'viaggi'), rows=new Map(), anomalies=[];
  const portoVoci=porto73==null?null:unici(porto73.voci??[],'voci porto');
  if(portoVoci){
    if(porto73.ok!==true||!analisiPortoGenerata73(porto73))throw Error('Analisi porto non convalidata');
    const groups=new Map();
    for(const v of portoVoci.values()){
      const t=T.get(v.id);
      if(!t||!candidatoPorto73(t)||v.autista!==lookup(assegnazioni,t.id)||t.data!==v.data||!['M','P'].includes(v.fascia)||![null,0,1500].includes(v.cents))throw Error('Voce porto incoerente');
      const k=JSON.stringify([v.autista,v.data,v.fascia]),gr=groups.get(k)??[];gr.push(v.cents);groups.set(k,gr);
    }
    if([...groups.values()].some(g=>g.filter(x=>x===1500).length>1||g.some(x=>x===null)&&g.some(x=>x!==null)))throw Error('Compenso fascia duplicato o incoerente');
  }

  for(const t of [...trips].sort((a,b)=>cmp(a.id,b.id))){
    if(escluso(t))continue;
    const frozen=congelato(t,confermati),lock=lookup(confermati,t.id),assigned=lookup(assegnazioni,t.id),owner=frozen?(t.autista??lock):assigned;
    if(!owner){if(frozen)anomalies.push({id:t.id,codice:'COMPENSO_CONGELATO_SENZA_AUTISTA'});continue;} // richiesta non assegnata: non matura compensi
    if(typeof owner!=='string'||!owner.trim())throw new Error('Autista non valido: '+t.id);
    if(!dataValida(t.data))throw new Error('Data viaggio non valida: '+t.id);
    if(frozen&&((lock!=null&&lock!==owner)||(assigned!=null&&assigned!==owner)))throw new Error('Assegnazione congelata incoerente: '+t.id);
    const r={id:t.id,autista:owner,data:t.data,congelato:frozen,completato:t.esec==='completato',trasfertaCents:null,extraCents:null,navettaCents:0,navetteGiorni:[],registratoCents:null,lordoTrasfertaCents:null,nettoCents:null,avvisi:[]};
    if(frozen){
      // `valore` è l'importo già registrato, non una nuova tariffa. Se è stato
      // oscurato da revoca LTS non ricostruirlo con una tariffa corrente.
      r.registratoCents=t.compensoConfermatoCents!=null?cents(t.compensoConfermatoCents):euro(t.valore);
      if(r.registratoCents==null)issue(r,'COMPENSO_REGISTRATO_DA_VERIFICARE');
    }else if(portoVoci&&candidatoPorto73(t)){
      const v=portoVoci.get(t.id);
      r.trasfertaCents=0;r.lordoTrasfertaCents=0;
      // Una bozza con compenso preesistente o extra LP selezionati non
      // viene riscritta: il nuovo regime è una stima distinta da verificare.
      const legacy=t.valore!=null||t.compensoConfermatoCents!=null||t.extraCents!=null&&t.extraCents!==0;
      const extra=Object.hasOwn(t,'extraDettaglio')&&(!meta(t.extraDettaglio)||!Array.isArray(t.extraDettaglio.servizi)||t.extraDettaglio.servizi.length!==0);
      r.portoCents=legacy?null:v?.cents??null;r.extraCents=legacy||extra?null:0;
      r.porto73=v?{...v,cents:r.portoCents,stato:r.portoCents==null?'da_verificare':v.stato}:null;
      if(r.portoCents==null||r.extraCents==null)issue(r,'COMPENSO_PORTO_DA_VERIFICARE73');
      if(v?.extraSabatoPortoDaVerificare){r.portoSabatoCents=null;issue(r,'EXTRA_SABATO_PORTO_DA_VERIFICARE73');}
    }else{
      const tariffa=risolviTariffa(chiave(t));
      r.trasfertaCents=valoreReg(tariffa,'trasfertaCents');r.extraCents=valoreReg(tariffa,'extraCents');r.lordoTrasfertaCents=r.trasfertaCents;
      if(r.trasfertaCents==null||r.extraCents==null)issue(r,tariffa.stato==='ok'?'IMPORTO_TARIFFA_MANCANTE':tariffa.motivo);
    }
    if(t.data<oggi&&!r.completato)issue(r,'VIAGGIO_PASSATO_NON_COMPLETATO');
    rows.set(t.id,r);
  }
  applicaExtra72({rows,T,regoleExtra,statoExtraGiornaliero,oggi,chiave,risolvi:regolaEconomica72,issue});
  // Un viaggio non può far parte di più rotazioni; rifiutare i duplicati
  // invece di scegliere arbitrariamente un abbinamento economico.
  const paired=new Set();
  for(const p of rotazioni){
    const a=T.get(p.sgancio),b=T.get(p.aggancio);
    if(!a||!b||a.id===b.id||paired.has(a.id)||paired.has(b.id)||portoVoci&&(candidatoPorto73(a)||candidatoPorto73(b)))throw new Error('Rotazione mancante o duplicata');
    paired.add(a.id);paired.add(b.id);
    const A=rows.get(a.id),B=rows.get(b.id);
    if(!A&&!B)continue;
    if(a.dh||b.dh||a.merged||b.merged||a.tipo!=='sgancio'||a.recupero||!b.recupero||b.tipo!=='diretto'||!norm(a.cliente)||norm(a.cliente)!==norm(b.cliente)||a.destinazione!==b.ritiro||!a.destinazione||a.data!==b.data||parseTime(a.ora)==null||parseTime(b.ora)==null||parseTime(a.ora)>=parseTime(b.ora))throw new Error('Rotazione economica non coerente');
    if(p.autista!=null&&(!A||!B||p.autista!==A.autista||p.autista!==B.autista))throw new Error('Autista della rotazione incoerente');
    const invalidate=code=>{for(const r of[A,B])if(r&&!r.congelato){r.trasfertaCents=null;issue(r,code);}};
    // La regola è esplicita per servizio rotazione, anche quando vanno
    // pagate due trasferte. Non inventare una regola aziendale generale.
    const rr=risolviRotazione(chiave(a,p.servizioTariffario??'rotazione'));
    if(rr.stato!=='ok'){invalidate('REGOLA_ROTAZIONE_DA_VERIFICARE');continue;}
    const rule=rr.regola;if(!['singole','unica_stesso_autista','unica_anche_autisti_diversi'].includes(rule.modo)){invalidate('REGOLA_ROTAZIONE_DA_VERIFICARE');continue;}
    if(rule.modo==='singole')continue;
    if(!A||!B){if(p.legameEconomico===true)invalidate('LEGAME_ECONOMICO_DA_VERIFICARE');continue;}
    if(p.legameEconomico===true&&p.coerente!==true){invalidate('LEGAME_ECONOMICO_DA_VERIFICARE');continue;}
    if(rule.modo==='unica_stesso_autista'&&A.autista!==B.autista)continue;
    if(p.stato!=='da_programmare'&&p.stato!=='confermata'){invalidate(p.stato==='da_verificare'?'LEGAME_ECONOMICO_DA_VERIFICARE':'ROTAZIONE_IN_ATTESA_CLIENTE');continue;}
    if(p.autista==null&&!meta(p)){invalidate('ABBINAMENTO_ROTAZIONE_DA_VERIFICARE');continue;}
    // Se uno è congelato, il totale già registrato non è scomponibile né
    // ricalcolabile. L'altro richiede una verifica contabile esplicita.
    if(A.congelato||B.congelato){invalidate('ROTAZIONE_CON_COMPENSO_CONGELATO');continue;}
    if(A.trasfertaCents==null||B.trasfertaCents==null){invalidate('IMPORTI_ROTAZIONE_MANCANTI');continue;}
    const amount=rule.importoUnicoCents==null?(A.trasfertaCents===B.trasfertaCents?A.trasfertaCents:null):cents(rule.importoUnicoCents);
    if(amount==null||!['sgancio','aggancio'].includes(rule.attribuzione)){invalidate('IMPORTI_ROTAZIONE_DA_VERIFICARE');continue;}
    const [paid,other]=rule.attribuzione==='sgancio'?[A,B]:[B,A];paid.trasfertaCents=amount;other.trasfertaCents=0;
    paid.rotazione={sgancio:a.id,aggancio:b.id,modo:rule.modo,attribuzione:rule.attribuzione};other.rotazione={...paid.rotazione};
  }
  // Una sola potenziale navetta per autista/giorno, in ordine di partenza.
  // Una navetta certa già remunerata non viene pagata di nuovo. Se lo stato
  // dello storico è ignoto oggi/passato o ci sono viaggi congelati, non stimare.
  // Regime confermato 25/12: il trasferimento fisico piazzale-terminal
  // e ritorno è lavorato porto. Il riposizionamento vuoto del motore
  // NON è un servizio pagabile, né crea una fascia. Solo voci LP attestate.
  const inclusa=porto73?.navettaInclusaFascia===true;
  const groups=new Map();
  if(!inclusa&&!Array.isArray(navette)){for(const r of rows.values())if(!r.congelato){r.navetteGiorni.push({data:r.data,cents:null});issue(r,'NAVETTE_NON_VERIFICATE');}}
  for(const n of !inclusa&&Array.isArray(navette)?navette:[]){
    const r=rows.get(n.viaggio);if(!r)continue;
    if(n.autista!==r.autista||!dataValida(n.data)||!Number.isSafeInteger(n.minuto)||dayToDate(Math.floor(n.minuto/1440))!==n.data)throw new Error('Evento navetta incoerente');
    const key=JSON.stringify([n.autista,n.data]);if(!groups.has(key))groups.set(key,[]);const g=groups.get(key);
    if(!g.some(x=>x.viaggio===n.viaggio&&x.minuto===n.minuto))g.push(n);
  }
  for(const events of groups.values()){
    const G=events.sort((a,b)=>a.minuto-b.minuto||cmp(a.viaggio,b.viaggio)),first=G[0];
    const R=G.map(n=>rows.get(n.viaggio)),newR=R.filter(r=>!r.congelato);if(!newR.length)continue;
    const records=statoNavetta.filter(n=>n.autista===first.autista&&n.data===first.data);
    const statuses=new Set(records.filter(meta).map(n=>n.stato)),allVerified=records.every(meta);
    if(allVerified&&statuses.size===1&&statuses.has('contabilizzata'))continue;
    const missing=()=>{ // una sola indennità potenziale ignota, mai un importo inventato
      const r=newR[0];r.navetteGiorni.push({data:first.data,cents:null});issue(r,'NAVETTA_DA_VERIFICARE');
    };
    if(!allVerified||statuses.size>1||[...statuses].some(s=>s!=='nessuna')||(records.length===0&&(first.data<=oggi||R.some(r=>r.congelato)))||R.some(r=>r.congelato)){missing();continue;}
    if(G.some(n=>n.minuto===first.minuto&&n.viaggio!==first.viaggio)){missing();continue;}
    const r=R[0],v=valoreReg(risolviTariffa(chiave(T.get(r.id),first.servizioTariffario??'navetta',first.data)),'navettaCents');
    if(v==null){missing();continue;}
    // Il giorno del compenso è quello della navetta; se cade in altro mese
    // il riepilogo deve separarlo (non attribuirlo alla data appuntamento).
    r.navetteGiorni.push({data:first.data,cents:v});
  }
  for(const r of rows.values()){r.navetteGiorni.sort((a,b)=>cmp(a.data,b.data));r.navettaCents=sum(r.navetteGiorni.map(n=>n.cents));r.nettoCents=totRiga(r);r.stato=r.nettoCents==null||r.avvisi.length?'da_verificare':r.congelato?'congelato':'programmato';}
  const list=[...rows.values()],bozze=list.filter(r=>!r.congelato),incluse=list.filter(r=>!r.completato);
  return {righe:list,programmatoCents:anomalies.length?null:sum(incluse.map(r=>r.avvisi.includes('VIAGGIO_PASSATO_NON_COMPLETATO')?null:r.nettoCents)),programmatoNotoCents:sum(incluse.filter(r=>!r.avvisi.includes('VIAGGIO_PASSATO_NON_COMPLETATO')).map(r=>r.nettoCents).filter(x=>x!=null)),lordoTrasferteBozzeCents:sum(bozze.map(r=>r.lordoTrasfertaCents)),nettoTrasferteBozzeCents:sum(bozze.map(r=>r.trasfertaCents)),daVerificare:list.filter(r=>r.stato==='da_verificare').map(r=>r.id),anomalie:anomalies};
}

/** Configurazione pura, nessun valore di partenza obbligatorio. Un importo
 * nullo disattiva quell'obiettivo; zero è valido e non blocca le assegnazioni. */
export function obiettiviModificabili72(precedenti={},modifica={}){
  const out={};for(const k of ['mensileCents','ferialeCents']){
    const v=Object.hasOwn(modifica,k)?modifica[k]:(precedenti[k]??null);
    if(v!=null&&cents(v)==null)throw new Error('Obiettivo non valido: '+k);out[k]=v??null;
  }return out;
}
const meseDate=d=>String(d??'').slice(0,7);
const giornoSettimana=d=>new Date(d+'T00:00:00Z').getUTCDay();
const media=(n,d)=>d?Math.round(n/d):null;

/** Calendario effettivo: giorni feriali esplicitamente ammessi, sabati solo
 * quelli dichiarati/programmatici, nessuna quota fissa. Archivio autorevole
 * letto dal chiamante, non ricostruito sommando i viaggi conclusi locali. */
export function fabbisogno72({driver,oggi,obiettivi={},storico,righe=[],anomalie=[],calendario=[],calendarioCompleto=false,festivi=[],disponibilita=[],giorniImpegnati=[]}){
  if(!dataValida(oggi))throw new Error('Oggi non valido');const mese=meseDate(oggi),goal=obiettiviModificabili72({},obiettivi);
  const sameMonth=d=>dataValida(d)&&meseDate(d)===mese;
  unici(righe,'righe economiche');
  const R=righe.filter(r=>r.autista===driver.id&&!r.completato);
  const avvisi=[];if(calendarioCompleto!==true)avvisi.push('CALENDARIO_DA_VERIFICARE');
  const record=storico&&storico.autista===driver.id&&storico.mese===mese;
  const storicoNoto=record?cents(storico.totaleCents):null;
  const archivio=record&&meta(storico)&&storico.fonte==='registro'&&storico.parziale===false&&storico.tariffeMancanti===0&&storicoNoto!=null&&dataValida(storico.finoAl)&&storico.finoAl>=dayToDate(dayIndex(mese+'-01')-1)&&storico.finoAl<=oggi&&Array.isArray(storico.giorniLavorati)&&storico.giorniLavorati.every(d=>sameMonth(d)&&d<=storico.finoAl);
  const maturato=archivio?storicoNoto:null;
  if(!archivio)avvisi.push('MATURATO_DA_VERIFICARE');
  const aggiornato=archivio&&storico.finoAl>=dayToDate(dayIndex(oggi)-1);
  if(archivio&&!aggiornato)avvisi.push('ARCHIVIO_NON_AGGIORNATO');
  const worked=archivio?[...new Set(storico.giorniLavorati)].sort():[];
  const giorniGiaImpegnati=new Set([...giorniImpegnati,...worked,...R.filter(r=>sameMonth(r.data)&&r.data>=oggi).map(r=>r.data)]);
  const date=[...new Set(calendario.filter(d=>sameMonth(d)&&d>=oggi&&!festivi.includes(d)&&giornoSettimana(d)!==0&&!giorniGiaImpegnati.has(d)))];
  const giorni=giornateUtili72(driver,date,{disponibilita});
  // Una riga non completata con data già coperta dal Registro può essere un
  // duplicato di maturato; anche in caso di importo noto non sommarla a caso.
  const quote=anomalie.some(a=>a.autista==null||a.autista===driver.id)?[null]:[];
  const perData=new Map();const aggiungi=(data,v)=>{quote.push(v);const q=perData.get(data)??[];q.push(v);perData.set(data,q);};
  const sovrapposto=d=>d<oggi||(archivio&&d<=storico.finoAl);
  for(const r of R){
    if(sameMonth(r.data)){
      if(sovrapposto(r.data)){avvisi.push('SOVRAPPOSIZIONE_ARCHIVIO_DA_VERIFICARE');aggiungi(r.data,null);}
      else aggiungi(r.data,r.congelato?cents(r.registratoCents):sum([r.trasfertaCents,r.extraCents,quotaPorto(r)]));
    }
    if(!r.congelato)for(const n of r.navetteGiorni??[]){
      if(!sameMonth(n.data))continue;
      if(sovrapposto(n.data)){avvisi.push('NAVETTA_ARCHIVIO_DA_VERIFICARE');aggiungi(n.data,null);}else aggiungi(n.data,cents(n.cents));
    }
  }
  const previsto=sum(quote);if(previsto==null)avvisi.push('PROGRAMMATO_DA_VERIFICARE');
  const residuo=goal.mensileCents==null||maturato==null||!aggiornato||previsto==null?null:Math.max(0,goal.mensileCents-sum([maturato,previsto]));
  const perGiorno=n=>residuo==null?null:residuo===0?0:calendarioCompleto!==true?null:n?Math.ceil(residuo/n):null;
  const med=archivio?media(maturato,worked.length):null;
  const sabati=R.filter(r=>sameMonth(r.data)&&r.data>=oggi&&giornoSettimana(r.data)===6);
  const giornaliere=[...perData].sort((a,b)=>cmp(a[0],b[0])).map(([data,valori])=>{const giorno=giornoSettimana(data),netto=sum(valori),target=giorno>=1&&giorno<=5&&!festivi.includes(data)?goal.ferialeCents:null;return {data,programmatoCents:netto,obiettivoCents:target,scostamentoCents:netto==null||target==null?null:netto-target};});
  const sabatiEffettivi=[...worked.filter(d=>giornoSettimana(d)===6),...new Set(sabati.map(r=>r.data))].sort();
  return {autista:driver.id,mese,obiettivi:goal,giornaliere,maturatoCents:maturato,maturatoAl:archivio?storico.finoAl:null,maturatoRilevatoIl:archivio?storico.rilevatoIl:null,maturatoDichiaratoCents:record&&storico.fonte!=='registro'?storicoNoto:null,maturatoParzialeCents:record&&storico.fonte==='registro'&&!archivio?storicoNoto:null,programmatoCents:previsto,programmatoNotoCents:sum(quote.filter(x=>x!=null)),residuoCents:residuo,mediaGiornalieraCents:med,giorniLavorati:worked,giorniResidui:giorni,necessarioGiornoCertoCents:perGiorno(giorni.utiliCerti),necessarioGiornoPotenzialeCents:perGiorno(giorni.utiliPotenziali),sabatiEffettivi:[...new Set(sabatiEffettivi)],sabatiLavorati:worked.filter(d=>giornoSettimana(d)===6),sabatiProgrammati:[...new Set(sabati.map(r=>r.data))].sort(),sabatiProgrammatoCents:sum([...sabati.map(r=>sovrapposto(r.data)?null:r.congelato?cents(r.registratoCents):sum([r.trasfertaCents,r.extraCents,quotaPorto(r)])),...R.filter(r=>!r.congelato).flatMap(r=>(r.navetteGiorni??[]).filter(n=>sameMonth(n.data)&&n.data>=oggi&&giornoSettimana(n.data)===6).map(n=>sovrapposto(n.data)?null:n.cents))]),nessunaGiornata:calendarioCompleto===true&&residuo>0&&giorni.utiliPotenziali===0,avvisi:[...new Set(avvisi)],vincolante:false};
}

/** Il limite superiore deve davvero sovrastimare tutte le entrate residue:
 * includere extra/navette e alternative tariffarie. Mai usare un netto
 * stimato incompleto per dichiarare impossibilità. Ignora i vincoli di
 * sequenza per non sottostimare la capacità. */
export function raggiungibilita72({fabbisogni,offerte,completo=false}){
  unici(fabbisogni.map(f=>({...f,id:f.autista})),'autisti');unici(offerte,'offerte');
  const known=completo===true&&offerte.every(o=>meta(o)&&o.limiteSuperiore===true&&cents(o.massimoCents)!=null);
  const eligible=(o,f)=>!(o.compatibilitaCompleta===true&&Array.isArray(o.compatibili)&&!o.compatibili.includes(f.autista))&&!f.giorniResidui?.assenze?.includes(o.data);
  const total=known?sum(offerte.map(o=>o.massimoCents)):null;
  const residui=sum(fabbisogni.map(f=>f.residuoCents));
  const totale=residui===0?'raggiunto':total==null||residui==null?'da_verificare':total<residui?'impossibile_per_volume':'non_dimostrato';
  const autisti=fabbisogni.map(f=>{
    const max=known?sum(offerte.filter(o=>eligible(o,f)).map(o=>o.massimoCents)):null;
    const stato=f.residuoCents===0?'raggiunto':max==null||cents(f.residuoCents)==null?'da_verificare':max<f.residuoCents?'impossibile_per_autista':'non_dimostrato';
    // Obiettivo impossibile non attira compensi oltre il residuo raggiungibile;
    // nessun limite conosciuto = pressione economica non calcolabile.
    return {autista:f.autista,stato,massimoCents:max,scopertoCents:stato==='impossibile_per_autista'?f.residuoCents-max:null,residuoRaggiungibileCents:max==null||cents(f.residuoCents)==null?null:Math.min(max,f.residuoCents)};
  });
  return {stato:totale,massimoVolumeCents:total,residuiCents:residui,scopertoCents:totale==='impossibile_per_volume'?residui-total:null,autisti,vincolante:false};
}
