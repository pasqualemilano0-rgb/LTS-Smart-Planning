/** Fase 12: dichiarazioni cliente/sede/servizio, separate dalle osservazioni.
 * Solo revisione fixture, non assegna, non sostituisce il piano né la tariffa.
 */
import {valutaGiornataMista73} from './giornataMista73.mjs';
import {stimaOrarioPiazzale73} from './navettaSct73.mjs';
import {parseTime} from './engine.js';
import {misuraEvento73} from './osservazioni73.mjs';
import {istante65} from './qualita65.mjs';
const txt=x=>typeof x==='string'&&x.trim().length>0&&x.length<=120;
const hm=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const time=s=>hm(s)?parseTime(s):null;
const fmt=m=>Number.isSafeInteger(m)&&m>=0&&m<1440?String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'):null;
const integer=x=>Number.isSafeInteger(x)&&x>0&&x<=1440;
const no=motivo=>({stato:'da_verificare',motivo,assegna:false,includeNelPiano:false,compensoCents:null});
export const DICHIARAZIONI_CLIENTI73=Object.freeze({
 Action:Object.freeze({servizio:'diretto',operazione:'scarico',tipo:'minimo_dichiarato',minuti:240,attesaCompresa:null,sede:'da_configurare'}),
 'Mondo Convenienza':Object.freeze({servizio:'diretto',operazione:'scarico',tipo:'minimo_dichiarato',minuti:240,attesaCompresa:null,sede:'da_configurare'}),
 'De Matteis':Object.freeze({servizio:'sgancio_aggancio',operazione:'coppia',tipo:'media_combinata_dichiarata',minuti:60,attesaCompresa:true,sede:'da_configurare'}),
 Prior:Object.freeze({servizio:'sgancio_aggancio',operazione:'coppia',tipo:'media_combinata_dichiarata',minuti:60,attesaCompresa:true,sede:'da_configurare'})
});
/** Exact site mapping must be explicitly configured; a family rule is never
 * used by name similarity, unknown site or an individual half of a pair.
 */
export function configuraProfiloCliente73(d){
 if(!d||d.modalita!=='simulazione'||d.fonte!=='fixture sintetica'||d.verificato!==true||!txt(d.riferimento)||!txt(d.cliente)||!txt(d.sede)||!txt(d.servizio)||!['carico','scarico','coppia'].includes(d.operazione))return no('IDENTITA_PROFILO_DA_VERIFICARE73');
 const known=Object.hasOwn(DICHIARAZIONI_CLIENTI73,d.cliente)?DICHIARAZIONI_CLIENTI73[d.cliente]:null;
 if(known&&(known.servizio!==d.servizio||known.operazione!==d.operazione))return no('SERVIZIO_O_OPERAZIONE_NON_COPERTA73');
 const pair=d.operazione==='coppia'&&d.servizio==='sgancio_aggancio';
 if(pair&&(!txt(d.sedeSgancio)||!txt(d.sedeAggancio)||!txt(d.ambitoCoppia)))return no('SEDI_COPPIA_DA_VERIFICARE73');
 // A same-site pair requires a positive, exact declaration. Keep the existing
 // two-site profile contract when no geometry was specified in an older fixture.
 if(pair){const same=d.sedeSgancio===d.sedeAggancio;if(same?d.geometriaCoppia!=='stessa_sede':d.geometriaCoppia!=null&&d.geometriaCoppia!=='sedi_distinte')return no('GEOMETRIA_COPPIA_DA_VERIFICARE73');}
 if(!pair&&(d.sedeSgancio!=null||d.sedeAggancio!=null||d.ambitoCoppia!=null||d.geometriaCoppia!=null))return no('SEDI_COPPIA_NON_APPLICABILI73');
 // Operator evidence is immutable; custom fixture parameters can only use
 // a separate explicitly configured synthetic profile.
 const durata=known?{tipo:known.tipo,minuti:known.minuti,attesaCompresa:known.attesaCompresa,fonte:known.operazione==='coppia'?'dichiarazione operatore 26/12/2026':'dichiarazione operatore'}:d.durata==null?null:{...d.durata};
 if(durata&&(!integer(durata.minuti)||!['minimo_dichiarato','media_dichiarata','media_combinata_dichiarata','durata_fixture'].includes(durata.tipo)||pair&&durata.tipo!=='media_combinata_dichiarata'||!pair&&durata.tipo==='media_combinata_dichiarata'||!known&&durata.fonte!=='fixture sintetica'))return no('DURATA_DA_VERIFICARE73');
 let finestra=null;
 if(d.finestra!=null){const f=d.finestra;if(pair||f.fonte!=='fixture sintetica'||f.verificato!==true||!txt(f.riferimento)||!/^\d{4}-\d{2}-\d{2}$/.test(f.data??'')||time(f.da)==null||time(f.a)==null||time(f.a)<=time(f.da))return no('FINESTRA_DA_VERIFICARE73');finestra={...f};}
 let accordo=null;
 if(d.accordo!=null){const a=d.accordo;if(!pair||a.fonte!=='fixture sintetica'||a.verificato!==true||a.numeroTrasferte!==1||!txt(a.riferimento)||a.cliente!==d.cliente||a.sede!==d.sede||a.sedeSgancio!==d.sedeSgancio||a.sedeAggancio!==d.sedeAggancio||a.ambitoCoppia!==d.ambitoCoppia||d.geometriaCoppia!=null&&a.geometriaCoppia!==d.geometriaCoppia)return no('ACCORDO_DA_VERIFICARE73');accordo={...a};}
 return {stato:'profilo_simulato',assegna:false,includeNelPiano:false,compensoCents:null,profilo:{modalita:d.modalita,fonte:d.fonte,verificato:true,riferimento:d.riferimento,cliente:d.cliente,sede:d.sede,servizio:d.servizio,operazione:d.operazione,sedeSgancio:d.sedeSgancio??null,sedeAggancio:d.sedeAggancio??null,ambitoCoppia:d.ambitoCoppia??null,...(d.geometriaCoppia!=null?{geometriaCoppia:d.geometriaCoppia}:{}),durata,finestra,accordo,misurato:false}};
}
const match=(p,t)=>p.cliente===t.cliente&&p.sede===t.destinazione&&p.servizio===t.tipo&&p.operazione===t.operazione;
/** Lower bound may disprove an end deadline but can never certify a robust
 * appointment. Use earliest mathematical return (no assumed waiting/rest)
 * with the same exact route and known gate service, never shift an appointment.
 */
export function riesaminaProfiloCliente73(x,config){
 const q=configuraProfiloCliente73(config);
 if(q.stato!=='profilo_simulato')return q;
 const p=q.profilo,t=x?.viaggio;
 if(x?.navetta?.modalita!=='simulazione'||!t||!match(p,t))return no('PROFILO_NON_CORRISPONDENTE73');
 const base=valutaGiornataMista73(x),out={...no('DURATA_DA_VERIFICARE73'),profilo:p,nominale:base,robusta:false,nominaleIncoerente:false};
 if(base.stato!=='compatibile_stima')return {...out,motivo:'NOMINALE_DA_VERIFICARE73'};
 if(p.durata?.tipo!=='minimo_dichiarato')return out;
 const min=p.durata.minuti,rr=base.timeline.filter(z=>z.blocco==='cliente'),pick=rr.find(z=>z.k==='servizio'&&z.a===t.ritiro),ret=rr.findLast(z=>z.k==='servizio'&&z.a===t.riconsegna);
 const legs=[[t.ritiro,t.destinazione],[t.destinazione,t.riconsegna],[t.riconsegna,x.navetta.piazzale]].map(([a,b])=>x.env.tt?.[a]?.[b]);
 const start=time(t.ora),yard=time(stimaOrarioPiazzale73({data:t.data})?.a),cut=time(x.provaCliente?.riconsegna?.a);
 if(!pick||!ret||[start,yard,cut].some(n=>n==null)||legs.some(n=>!integer(n))||!integer(pick.minuti)||!integer(ret.minuti))return {...out,motivo:'PERCORSO_DA_VERIFICARE73'};
 const finCli=start+pick.minuti+legs[0]+min;
 const finGate=finCli+legs[1]+ret.minuti,finYard=finGate+legs[2];
 const maxC=p.finestra?.data===t.data?time(p.finestra.a):null;
 const reasons=[];
 if(maxC!=null&&finCli>maxC)reasons.push('LIMITE_FINESTRA_CLIENTE73');
 if(finGate>cut)reasons.push('LIMITE_RICONSEGNA73');
 if(finYard>yard)reasons.push('LIMITE_RIENTRO_PIAZZALE73');
 if(x.ordine==='cliente_navetta'&&finYard+(x.cfg?.breakMin??45)>time(x.navetta.partenza))reasons.push('LIMITE_PAUSA_E_NAVETTA73');
 return {...out,stato:reasons.length?'incompatibile_limite':'da_verificare',motivo:reasons[0]??'MINIMO_NON_SUFFICIENTE_PER_ROBUSTEZZA73',motivi:reasons,nominaleIncoerente:x.provaCliente.servizioMin<min,minimoMin:min,limiti:{fineClienteNonPrima:fmt(finCli),fineRiconsegnaNonPrima:fmt(finGate),rientroNonPrima:fmt(finYard)},appuntamento:t.ora};
}
/** A pair mean is not a forecast of either operation and doesn't infer a rate. */
export function riesaminaCoppiaCliente73(config,richiesta){
 const q=configuraProfiloCliente73(config);if(q.stato!=='profilo_simulato')return q;const p=q.profilo;
 if(richiesta?.modalita!=='simulazione'||richiesta.cliente!==p.cliente||richiesta.sede!==p.sede||richiesta.servizio!==p.servizio||richiesta.operazione!=='coppia'||p.operazione!=='coppia'||richiesta.sedeSgancio!==p.sedeSgancio||richiesta.sedeAggancio!==p.sedeAggancio||richiesta.ambitoCoppia!==p.ambitoCoppia||p.geometriaCoppia!=null&&richiesta.geometriaCoppia!==p.geometriaCoppia||!txt(richiesta.idCoppia))return no('COPPIA_NON_CORRISPONDENTE73');
 return {...no('MEDIA_NON_CERTIFICA_ORARI73'),profilo:p,durataCombinataMediaMin:p.durata?.tipo==='media_combinata_dichiarata'?p.durata.minuti:null,sgancioMin:null,aggancioMin:null,percorrenzaMin:null,numeroTrasferte:p.accordo?.numeroTrasferte??null,appuntamento:null,robusta:false};
}
/** Explicit identity link around existing event validator. Declarations never
 * become measured observations. An observed event remains distinct from
 * synthetic examples, never feeds an automatic profile update. */
export function misuraProfiloCliente73(config,evento,legame,{now=Date.now()}={}){
 const q=configuraProfiloCliente73(config);if(q.stato!=='profilo_simulato')return q;const p=q.profilo;
 if(p.operazione==='coppia'||legame?.verificato!==true||!txt(legame.riferimento)||legame.cliente!==p.cliente||legame.sede!==p.sede||legame.servizio!==p.servizio||legame.operazione!==p.operazione||legame.idEvento!==evento?.idEvento||legame.idViaggio!==evento?.idViaggio||evento?.sito!==p.sede||evento.tipo!=='cliente'||evento.operazione!==p.operazione+'_merce'||legame.tipoDati!==evento.tipoDati||legame.fonte!==(evento.tipoDati==='sintetici'?'fixture sintetica':'operatore'))return no('IDENTITA_OSSERVAZIONE_DA_VERIFICARE73');
 const m=misuraEvento73(evento,{tipoDati:evento.tipoDati,now});
 if(!m.utilizzabile)return no('OSSERVAZIONE_DA_VERIFICARE73');
 return {stato:'osservazione_separata',tipoDati:evento.tipoDati,misurato:evento.tipoDati==='osservati',dichiarazione:p.durata,misure:m.misure,aggiornaMotore:false,assegna:false,includeNelPiano:false,compensoCents:null};
}
/** Paired event durations use independently recorded arrival/exit at each
 * site, excluding road/interval between them. Never fabricate a 30+30 split. */
export function misuraCoppiaCliente73(config,eventi,{now=Date.now()}={}){
 const q=configuraProfiloCliente73(config);if(q.stato!=='profilo_simulato')return q;const p=q.profilo;
 if(p.operazione!=='coppia'||!Array.isArray(eventi)||eventi.length!==2)return no('COPPIA_OSSERVAZIONI_DA_VERIFICARE73');
 const [a,b]=eventi;const tipo=a?.tipoDati;
 const valid=(e,op,sede)=>e?.cliente===p.cliente&&e.sede===sede&&e.operazione===op&&e.servizio===p.servizio&&e.ambitoCoppia===p.ambitoCoppia&&(p.geometriaCoppia==null||e.geometriaCoppia===p.geometriaCoppia)&&e.verificato===true&&txt(e.idCoppia)&&txt(e.idEvento)&&txt(e.riferimento)&&e.tipoDati===tipo&&['osservati','sintetici'].includes(tipo)&&e.fonte===(tipo==='sintetici'?'fixture sintetica':'operatore');
 if(!valid(a,'sgancio',p.sedeSgancio)||!valid(b,'aggancio',p.sedeAggancio)||a.idCoppia!==b.idCoppia||a.idEvento===b.idEvento)return no('COPPIA_OSSERVAZIONI_DA_VERIFICARE73');
 const stamps=[a.arrivo,a.uscita,b.arrivo,b.uscita].map(istante65),rilevati=[a.rilevatoIl,b.rilevatoIl].map(istante65);
 if(!Number.isFinite(now)||[...stamps,...rilevati].some(x=>x==null||x>now)||stamps[1]<=stamps[0]||stamps[2]<stamps[1]||stamps[3]<=stamps[2]||stamps[1]>rilevati[0]||stamps[3]>rilevati[1])return no('COPPIA_ORARI_DA_VERIFICARE73');
 const sg=(stamps[1]-stamps[0])/60000,ag=(stamps[3]-stamps[2])/60000,gap=(stamps[2]-stamps[1])/60000;
 return {stato:'osservazione_separata',tipoDati:tipo,misurato:tipo==='osservati',dichiarazione:p.durata,misure:{sgancioLordoMin:sg,aggancioLordoMin:ag,totaleOperazioniMin:sg+ag,intervalloTraOperazioniMin:gap,percorrenzaMin:null},aggiornaMotore:false,assegna:false,includeNelPiano:false,compensoCents:null};
}
/** A declared service-only window can disprove a lower bound, but never
 * certify an upper duration, a trip assignment or terminal feasibility. */
export function verificaFinestraProfiloCliente73(config,richiesta){
 const q=configuraProfiloCliente73(config);if(q.stato!=='profilo_simulato')return q;
 const p=q.profilo,f=p.finestra;
 if(!f||richiesta?.modalita!=='simulazione'||richiesta.cliente!==p.cliente||richiesta.sede!==p.sede||richiesta.servizio!==p.servizio||richiesta.operazione!==p.operazione||richiesta.data!==f.data||richiesta.fonte!=='fixture sintetica'||richiesta.verificato!==true||!txt(richiesta.riferimento)||time(richiesta.inizioServizio)==null)return no('FINESTRA_O_APPUNTAMENTO_DA_VERIFICARE73');
 const start=time(richiesta.inizioServizio),finish=time(f.a),dur=p.durata;
 if(start<time(f.da)||start>=finish)return {...no('INIZIO_FUORI_FINESTRA73'),stato:'incompatibile_limite',profilo:p,robusta:false};
 if(dur?.tipo!=='minimo_dichiarato')return {...no('DURATA_NON_LIMITANTE73'),profilo:p,robusta:false};
 const available=finish-start;
 return {...no(dur.minuti>available?'MINIMO_SUPERA_FINESTRA73':'MINIMO_NON_SUFFICIENTE_PER_ROBUSTEZZA73'),stato:dur.minuti>available?'incompatibile_limite':'da_verificare',profilo:p,robusta:false,minimoMin:dur.minuti,disponibiliMin:available,inizioServizio:richiesta.inizioServizio,fineNonPrima:fmt(start+dur.minuti)};
}
