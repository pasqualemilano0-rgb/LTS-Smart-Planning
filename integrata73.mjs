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
const no=(motivo,calibrazione=null)=>({ok:false,stato:'no_go',motivo,bozza:true,solaLettura:true,proposta:null,calibrazione});
export function propostaIntegrata73({fonte,input={},calendario,osservazioni=null,tempiDichiarati=false,visiteSct=[],navetteSct=[]}={}){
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
