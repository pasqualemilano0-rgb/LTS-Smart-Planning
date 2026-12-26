/** F13.4 — preflight for ordinary domestic goods, synthetic shadow mode.
 * Verified actual history summaries are a required input, NEVER inferred
 * from trips, compensation, GPS status, or a gap in history. Future bridge
 * and rest availability are separate planning declarations, not actual rest.
 * No split/reduced future rest, 10h extensions or exceptional derogations. */
import {verificaRiposiIntermedi73} from './conformitaLavoro73.mjs';
import {opzioniFlotta73} from './alternativeOperative73.mjs';
import {recuperaPausa73} from './ripianifica73.mjs';
const id=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$/.test(s);
const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
export function lunedi73(data){if(!validDate(data))return null;const t=new Date(data+'T00:00:00Z');t.setUTCDate(t.getUTCDate()-(t.getUTCDay()+6)%7);return t.toISOString().slice(0,10);}
const flags=Object.freeze({assegna:false,certificazione:false,misurato:false,aggiornaMotore:false});
const pending=['MEDIA_LAVORO_QUATTRO_MESI','RIPOSI_SETTIMANALI_BISETTIMANA_E_COMPENSAZIONI','LAVORO_NOTTURNO_E_CCNL','DIVIETI_E_DEROGHE_PERCORSO','MASSA_SAGOMA_ADR','TACHIGRAFO_REALE'];
const result=(stato,motivo,detail={})=>({...flags,stato,motivo,nonVerificati:[...pending],...detail});
const proof=(p,x)=>p?.fonte==='fixture sintetica'&&p.verificato===true&&id(p.riferimento)&&p.data===x.data&&p.autista===x.driver.id;
const n=(s)=>s.to-s.from,guide=s=>s.k==='guida-carico'||s.k==='guida-vuoto';
const summarise=t=>({guida:t.filter(guide).reduce((a,s)=>a+n(s),0),lavoro:t.filter(s=>guide(s)||s.k==='servizio').reduce((a,s)=>a+n(s),0)});
function checkTimeline(t){
 if(!Array.isArray(t)||!t.length)return false;
 return t.every((s,i)=>s&&int(s.from,0,1439)&&int(s.to,1,1440)&&s.to>s.from&&(!i||s.from===t[i-1].to)&&['guida-carico','guida-vuoto','servizio','pausa'].includes(s.k));
}
function checkOne(x,t,r){
 if(!checkTimeline(t))return result('da_verificare','TIMELINE_DA_VERIFICARE');
 const start=t[0].from,end=t.at(-1).to;
 if(!proof(r,x)||r.regime!=='ordinario_merci_nazionale'||r.completo!==true||r.altriDatoriInclusi!==true||r.settimana!==lunedi73(x.data)||!int(r.osservatoFino,0,start))return result('da_verificare','STORICO_O_AMBITO_DA_VERIFICARE');
 const p=r.riposoPrecedente,bridge=r.finestraLibera,following=r.finestraRiposoSuccessivo,w=r.settimanale;
 if(!proof(p,x)||!int(p.da,-7*1440,1439)||!int(p.a,0,r.osservatoFino)||p.da>=p.a||!['regolare','ridotto'].includes(p.tipo)||
    !proof(bridge,x)||bridge.pianificata!==true||bridge.da!==r.osservatoFino||!int(bridge.a,start,1440)||bridge.liberoDaCompiti!==true||bridge.noGuida!==true||bridge.noObblighi!==true||
    !proof(following,x)||following.pianificata!==true||!int(following.da,0,1440)||following.da>end||!int(following.a,end,10*1440)||following.liberoDaCompiti!==true||following.noGuida!==true||following.noObblighi!==true||
    !proof(w,x)||!int(w.fineUltimoRiposo,-14*1440,p.a)||!int(w.riposiRidottiDopoUltimoSettimanale,0,20)||!int(w.guidaSettimanaPrecedente,0,10080)||!int(w.guidaPrimaRiposoCorrente,0,10080)||!int(w.lavoroPrimaRiposoCorrente,0,10080)||w.guidaPrimaRiposoCorrente>w.lavoroPrimaRiposoCorrente)
  return result('da_verificare','RIPOSI_O_RIEPILOGO_DA_VERIFICARE');
 if(w.fineUltimoRiposo>p.da&&(w.fineUltimoRiposo!==p.a||p.a-p.da<1440))return result('da_verificare','RIPOSO_SETTIMANALE_PRECEDENTE_INCOERENTE');
 // Prior rest has actually ended at p.a. A future uninterrupted rest bridge
 // may be planned, not represented as a recorded rest. A prefix with work
 // must have complete, chronological events ending at the observation.
 const pp=r.segmentiPregressi;if(!Array.isArray(pp))return result('da_verificare','SEGMENTI_PREGRESSI_MANCANTI');
 const prior=[];let last=p.a;const refs=new Set([r.riferimento,p.riferimento,bridge.riferimento,following.riferimento,w.riferimento]);
 if(refs.size!==5)return result('da_verificare','RIFERIMENTI_DUPLICATI');
 for(const s of pp){
  if(!proof(s,x)||refs.has(s.riferimento)||s.da!==last||!int(s.a,s.da+1,r.osservatoFino)||!['guida','lavoro','pausa','disponibilita'].includes(s.tipo)||s.tipo==='pausa'&&(!s.liberoDaCompiti||!s.noObblighi))return result('da_verificare','SEGMENTI_PREGRESSI_INCOERENTI');
  refs.add(s.riferimento);last=s.a;
  prior.push({from:s.da,to:s.a,k:s.tipo==='guida'?'guida-vuoto':s.tipo==='pausa'?'pausa':'servizio'});
 }
 if(last!==r.osservatoFino)return result('da_verificare','BUCO_NELLO_STORICO');
 // Work summaries through prior rest end. As this prototype is single local
 // day, the prefix and candidate are all inside the same civil week.
 const dutyStart=prior.length?p.a:start;
 const precedingRest=(prior.length?p.a:start)-p.da;
 if(precedingRest<540)return result('non_compatibile_stima','RIPOSO_PRECEDENTE_INSUFFICIENTE');
 if(p.tipo==='regolare'&&p.a-p.da<660||p.tipo==='ridotto'&&(p.a-p.da<540||p.a-p.da>=660||w.riposiRidottiDopoUltimoSettimanale<1))return result('da_verificare','CLASSIFICAZIONE_RIPOSO_INCOERENTE');
 if(w.riposiRidottiDopoUltimoSettimanale>3)return result('non_compatibile_stima','RIPOSI_RIDOTTI_TRA_SETTIMANALI');
 // A free planning bridge when already on duty is conservatively counted as
 // work: it does not reset driving or working break clocks. Never assume rest.
 const full=[...prior,...(prior.length&&r.osservatoFino<start?[{from:r.osservatoFino,to:start,k:'servizio'}]:[]),...t];
 if(!checkTimeline(full))return result('da_verificare','TIMELINE_COMBINATA_INCOERENTE');
 const counts=summarise(full),before=summarise(full.filter(s=>s.to<=start));
 const caps={guidaGiorno:540,guidaSettimana:3360,guidaDueSettimane:5400,lavoroSettimana:3600};
 const totali={guidaGiorno:counts.guida,guidaSettimana:w.guidaPrimaRiposoCorrente+counts.guida,guidaDueSettimane:w.guidaSettimanaPrecedente+w.guidaPrimaRiposoCorrente+counts.guida,lavoroSettimana:w.lavoroPrimaRiposoCorrente+counts.lavoro};
 const residuePrima={guidaGiorno:caps.guidaGiorno-before.guida,guidaSettimana:caps.guidaSettimana-w.guidaPrimaRiposoCorrente-before.guida,guidaDueSettimane:caps.guidaDueSettimane-w.guidaSettimanaPrecedente-w.guidaPrimaRiposoCorrente-before.guida,lavoroSettimana:caps.lavoroSettimana-w.lavoroPrimaRiposoCorrente-before.lavoro};
 const residui=Object.fromEntries(Object.keys(caps).map(k=>[k,caps[k]-totali[k]]));
 const detail={totali,residuePrima,residui,inizioImpegno:dutyStart,fineImpegno:end,prossimoRiposoDisponibile:following.a-end};
 if(w.guidaSettimanaPrecedente>caps.guidaSettimana)return result('non_compatibile_stima','GUIDA_SETTIMANA_PRECEDENTE_56H',detail);
 if(totali.guidaGiorno>caps.guidaGiorno)return result('non_compatibile_stima','GUIDA_GIORNALIERA_LIMITE_PRUDENZIALE_9H',detail);
 if(totali.guidaSettimana>caps.guidaSettimana)return result('non_compatibile_stima','GUIDA_SETTIMANALE_56H',detail);
 if(totali.guidaDueSettimane>caps.guidaDueSettimane)return result('non_compatibile_stima','GUIDA_BISETTIMANALE_90H',detail);
 if(totali.lavoroSettimana>caps.lavoroSettimana)return result('non_compatibile_stima','LAVORO_SETTIMANALE_60H',detail);
 let streak=0;for(const s of full){if(s.k==='pausa'&&n(s)>=45)streak=0;else if(guide(s)){streak+=n(s);if(streak>270)return result('non_compatibile_stima','GUIDA_CONTINUA_4H30',detail);}}
 const work=verificaRiposiIntermedi73(full);if(!work.ok)return result('non_compatibile_stima',work.motivo,detail);
 if(end-dutyStart>780||following.a-end<660)return result('non_compatibile_stima','RIPOSO_GIORNALIERO_REGOLARE_NON_PIANIFICABILE',detail);
 const weeklyDue=w.fineUltimoRiposo+6*1440;detail.scadenzaRiposoSettimanale=weeklyDue;
 if(end>weeklyDue||weeklyDue<=end+660&&following.a-end<2700)return result('non_compatibile_stima','RIPOSO_SETTIMANALE_REGOLARE_NON_PIANIFICABILE',detail);
 if(totali.lavoroSettimana>2880)return result('da_verificare','MEDIA_48H_QUATTRO_MESI_NECESSARIA',detail);
 if(dutyStart<420&&counts.lavoro>600)return result('da_verificare','LAVORO_NOTTURNO_CCNL_DA_VERIFICARE',detail);
 return result('compatibile_controlli_fixture',null,detail);
}
/** Evaluate nominal and stress independently with exact same history snapshot.
 * No partial totals retained as if they were complete. */
export function verificaOreResidue73(opt,registro){
 if(!opt?.z?.robusta||!opt.x?.driver?.id||!validDate(opt.x.data))return result('da_verificare','PROPOSTA_NON_VERIFICABILE');
 const nominale=checkOne(opt.x,opt.z.corretto.timeline,registro),stress=checkOne(opt.x,opt.z.stress.timeline,registro);
 const stato=[nominale,stress].some(a=>a.stato==='non_compatibile_stima')?'non_compatibile_stima':[nominale,stress].some(a=>a.stato==='da_verificare')?'da_verificare':'compatibile_controlli_fixture';
 return result(stato,stato==='compatibile_controlli_fixture'?null:([nominale,stress].find(a=>a.stato===stato)?.motivo??null),{nominale,stress});
}
/** Re-resolve the exact offered candidate; no arbitrary timeline loaded from
 * a table or reordered proposals. Does not release original bookings. */
export function riesaminaProposteOre73(input,proposte){
 if(!Array.isArray(input?.candidati)||!Array.isArray(proposte))return {...flags,motivo:'DATI_DA_VERIFICARE',righe:[]};
 const righe=[],seen=new Set();
 for(const p of proposte){
  if(!p||seen.has(p.id))return {...flags,motivo:'PROPOSTA_DUPLICATA',righe:[]};seen.add(p.id);
  const c=input.candidati.find(c=>c.x?.id===p.id&&c.x?.driver?.id===p.autista);
  let opt=c&&opzioniFlotta73(c.x,c.offerte).find(o=>o.offerta===p.offerta);
  if(opt&&p.pausaAttestata){opt=recuperaPausa73(opt,c.pauseAttestate);if(opt?.pausaAttestata!==p.pausaAttestata)opt=null;}
  const exact=opt&&opt.z.corretto.inizio===p.inizio&&opt.z.corretto.fine===p.fine&&opt.z.corretto.compensoCents===p.compensoCents;
  const z=exact?verificaOreResidue73(opt,c.registroOre):result('da_verificare','PROPOSTA_NON_VERIFICABILE');
  righe.push({id:p.id,autista:p.autista,cliente:p.cliente,inizio:p.inizio,fine:p.fine,compensoCents:p.compensoCents,...z,prenotazioneConservata:true});
 }
 return {...flags,motivo:null,righe};
}
