/** Fase 9: unico ingresso sperimentale, esclusivamente anteprima.
 * Il calendario va applicato PRIMA delle prove di ritiro/consegna.
 * Le osservazioni rimangono un audit indipendente, mai parametri del motore.
 * Nessun callback di scrittura o pubblicazione. */
import {conCalendarioTerminal73} from './calendarioTerminal73.mjs';
import {propostaPortoSnapshot73} from './adattatorePorto73.mjs';
import {auditOsservazioni73} from './osservazioni73.mjs';
import {leggiSnapshotLocale73} from './lettorePorto73.mjs';
import {conTempiTerminal73,TEMPI_DICHIARATI73,stimaVisitaSct73,coperturaTempi73} from './tempiTerminal73.mjs';
import {scegliNavettaSct73,quoteNavetteSct73} from './navettaSct73.mjs';
import {dayIndex} from './engine.js';
import {valutaGiornataMista73} from './giornataMista73.mjs';
import {riesaminaProfiloCliente73} from './profiloCliente73.mjs';
import {revisionePausaFlessibileMista73} from './pausaFlessibileMista73.mjs';
const no=(motivo,calibrazione=null)=>({ok:false,stato:'no_go',motivo,bozza:true,solaLettura:true,proposta:null,calibrazione});
export function propostaIntegrata73({fonte,input={},calendario,osservazioni=null,tempiDichiarati=false,visiteSct=[],navetteSct=[],giornateMisteSct=[]}={}){
 let calibrazione=null;
 try{
  if(osservazioni!=null){
   const {report}=auditOsservazioni73({...osservazioni,now:fonte?.now});
   // Only the aggregate cohort report, no event or quarantine identifiers
   // returned in the planning response.
   const {quarantena,...aggregate}=report;
   calibrazione={...aggregate,quarantena:quarantena.length,tipoDati:osservazioni.tipoDati,aggiornaMotore:false};
  }
 }catch{return no('OSSERVAZIONI_NON_VALIDE73');}
 if(!fonte?.env||fonte.regimeCompleto!==true||fonte.navettaInclusaFascia!==true||!Array.isArray(calendario?.associazioni)||!Array.isArray(calendario?.magazzini)||!calendario.magazzini.includes(fonte.magazzino)||fonte.env.calendarioTerminal73||Object.hasOwn(input,'drivers'))return no('CONFIGURAZIONE_INTEGRATA_DA_VERIFICARE73',calibrazione);
 try {
  if(!Array.isArray(navetteSct)||navetteSct.length>100||navetteSct.length&&(tempiDichiarati!==true||fonte.snapshot?.tipo!=='simulazione'))return no('NAVETTE_SCT_SOLO_SIMULAZIONE73',calibrazione);
  if(!Array.isArray(giornateMisteSct)||giornateMisteSct.length>100||giornateMisteSct.length&&(tempiDichiarati!==true||fonte.snapshot?.tipo!=='simulazione'))return no('MISTA_SCT_SOLO_SIMULAZIONE73',calibrazione);
  const envBase=conCalendarioTerminal73(fonte.env,calendario);
  const env=tempiDichiarati===true?conTempiTerminal73(envBase,calendario):envBase;
  if(tempiDichiarati===true&&(!Array.isArray(visiteSct)||visiteSct.length>1000))return no('VISITE_SCT_NON_VALIDE73',calibrazione);
  const tempi=tempiDichiarati===true?{catalogo:TEMPI_DICHIARATI73,visiteSct:visiteSct.map(stimaVisitaSct73),stato:'stime_dichiarate_non_misurate',singoleSct:'da_verificare'}:null;
  const r=propostaPortoSnapshot73({fonte:{...fonte,env},input,integrazione73:true});
  if(!r.ok)return {...r,calibrazione,...(tempi?{tempiDichiarati:tempi}:{})};
  const p=r.proposta,base=p.baseAttese73??p;
  if(tempi)tempi.copertura=coperturaTempi73(p.piano,env);
  // The actual plan is never modified, combined pay is not added to the
  // economic total. This review only runs with explicit synthetic inputs.
  if(navetteSct.length){
   const used=new Set([...(fonte.S.trips??[]),...(fonte.S.sospesi??[])].flatMap(t=>[t.id,t.container].filter(Boolean)));
   const rows=navetteSct.map(r=>{
    const reject=motivo=>({richiesta:r,esito:{stato:'da_verificare',motivo,assegna:false,compensoCents:null},spostata:false});
    const driver=fonte.S.drivers?.find(d=>d.id===r?.autista);
    if(!driver||!r||r.piazzale!==fonte.magazzino||[r.id,r.consegna?.id,r.ritiro?.id,r.consegna?.container,r.ritiro?.container].some(x=>used.has(x)))return reject('NAVETTA_IDENTITA_O_TRIP_GIA_PRESENTE73');
    const g=p.piano.byDriver.find(g=>g.driver.id===driver.id),day=dayIndex(r.data),base=day==null?NaN:day*1440;
    // Existing planned duty: not inserted/re-routed by this prototype.
    // If any same-day plan exists, route and tachograph alignment must be
    // verified separately; don't pretend a free gap is a viable handoff.
    if(g?.ev.duties?.some(d=>d.start<base+1440&&d.end>base))return reject('PIANO_AUTISTA_GIA_PRESENTE73');
    const esito=scegliNavettaSct73({richiesta:r,driver,env:fonte.env,calendario,cfg:fonte.cfg,fasce:fonte.fasce,disponibilita:input.disponibilita??[],storico:input.storico??[],impegni:[]});
    return {richiesta:r,esito:esito.proposta,spostata:esito.spostata};
   });
   const q=quoteNavetteSct73(rows);
   tempi.navetteSct={stato:'simulazione_separata_non_assegnabile',righe:rows,quote:q,includeNelPiano:false};
  }
  if(giornateMisteSct.length){
   // Review only a customer trip already selected in the unchanged synthetic
   // plan. Do not treat other duties or a substituted trip as a free gap.
   const seen=new Set(),used=new Set((fonte.S.trips??[]).concat(fonte.S.sospesi??[]).flatMap(t=>[t.id,t.container].filter(Boolean)));
   for(const r of navetteSct)for(const k of [r?.id,r?.consegna?.id,r?.ritiro?.id,r?.consegna?.container,r?.ritiro?.container])if(k)used.add(k);
   const rows=giornateMisteSct.map(m=>{
    const n=m?.navetta,g=p.piano.byDriver.find(g=>g.driver.id===n?.autista),key=n?.autista+'|'+n?.data;
    const reject=motivo=>({stato:'da_verificare',motivo,assegna:false,includeNelPiano:false,compensoCents:null});
    if(!n||!g||seen.has(key)||n.piazzale!==fonte.magazzino)return reject('MISTA_IDENTITA73');
    const ids=[n.id,n.consegna?.id,n.ritiro?.id,n.consegna?.container,n.ritiro?.container];
    if(ids.some(x=>!x||used.has(x))||new Set(ids).size!==ids.length)return reject('MISTA_DUPLICATI73');
    // No second candidate for the same driver-day or repeated box.
    seen.add(key);ids.forEach(x=>used.add(x));
    const d=dayIndex(n.data),begin=d==null?NaN:d*1440;
    const trips=g.trips.filter(t=>t.data===n.data);
    const raw=(fonte.S.trips??[]).find(t=>t.id===m.viaggioId);
    if(!raw||trips.length!==1||trips[0].id!==raw.id||trips[0].uid!==raw.uid||trips[0].ora!==raw.ora||g.ev.duties?.filter(d=>d.start<begin+1440&&d.end>begin).length!==1)return reject('MISTA_PIANO_CLIENTE_NON_UNIVOCO73');
    if(g.trips.some(t=>t.data!==n.data))return reject('MISTA_TURNO_MULTIGIORNO_DA_VERIFICARE73');
    if(g.ev.per.find(v=>v.id===raw.id)?.dwell!==m.provaCliente?.servizioMin)return reject('MISTA_SERVIZIO_CLIENTE_VARIATO73');
    const x={navetta:n,viaggio:raw,provaCliente:m.provaCliente,ordine:m.ordine,pausa:m.pausa,driver:g.driver,env:fonte.env,calendario,cfg:fonte.cfg,fasce:fonte.fasce,disponibilita:input.disponibilita??[],storico:input.storico??[],impegni:m.impegni??[]};
    const nominale=valutaGiornataMista73(x);
    const profilo=m.profiloCliente!=null?{profiloCliente:riesaminaProfiloCliente73(x,m.profiloCliente)}:{};
    // Review indicator only; never replace the exact planned trip.
    if(m.revisioneRobusta===true){
     if(profilo.profiloCliente)return {...nominale,...profilo,robustezza:{priorita:profilo.profiloCliente.stato==='incompatibile_limite'?'non_compatibile_profilo':'da_verificare_profilo',motivo:profilo.profiloCliente.motivo,assegna:false,includeNelPiano:false}};
     return {...nominale,robustezza:revisionePausaFlessibileMista73(x,m.opzioniRobuste??[],m.alternativaOrdine??null,m.partenzeAnticipate??[],m.libertaPausaStress??null)};
    }
    return {...nominale,...profilo};
   });
   tempi.giornateMisteSct={stato:'simulazione_separata_non_assegnabile',righe:rows,includeNelPiano:false};
  }
  return {...r,calibrazione,...(tempi?{tempiDichiarati:tempi}:{}),attivoSoloAnteprima:true,riepilogoFasi:{
   rotazioni:base.rotazioni.length,posizionamenti:base.posizionamenti73??null,capacita:base.capacita73??null,attese:p.attese73??null,
   assegnati:p.metriche.assegnati,compensoCents:p.economia.programmatoCents,saldoDaVerificare:p.economia.programmatoCents==null
  }};
 }catch{return no('PROPOSTA_INTEGRATA_NON_VALIDATA73',calibrazione);}
}
/** Host owns the open database, scope and explicit operational configuration.
 * Never re-open/migrate a database. Source fields from the caller cannot
 * override the coherent snapshot or its timestamp. */
export async function propostaIntegrataLocale73({lettura,configurazione,input,calendario,osservazioni,tempiDichiarati=false,visiteSct=[]}={}){
 try{
  const initial=lettura.stato(),ambito={id:initial?.id,account:initial?.account??null,profilo:initial?.profilo,base:initial?.base};
  const snapshot=await leggiSnapshotLocale73(lettura);
  const r=propostaIntegrata73({fonte:{...configurazione,...snapshot},input,calendario,osservazioni,tempiDichiarati,visiteSct});
  const current=lettura.stato();
  if(!current?.ready||current.bloccato||current.id!==ambito.id||(current.account??null)!==ambito.account||current.profilo!==ambito.profilo||current.base!==ambito.base)return no('SESSIONE_NON_PRONTA73');
  return r;
 }catch{return no('SNAPSHOT_LOCALE_NON_VALIDATO73');}
}
