import {clienteFixture73 as f,coppiaFixture73 as c} from './fixture.mjs';
import {configuraProfiloCliente73 as cfg,riesaminaProfiloCliente73 as r,riesaminaCoppiaCliente73 as pair,verificaFinestraProfiloCliente73 as window,misuraProfiloCliente73 as measure,misuraCoppiaCliente73 as pairMeasure} from '../../profiloCliente73.mjs';
const $=id=>document.getElementById(id),put=(id,v)=>$(id).textContent=v??'Da verificare';
const paired=()=>['De Matteis','Prior'].includes($('cliente').value);
function reset(){const p=paired();$('sede').value=p?'COPPIA-DEMO':'CLI';$('scenario').value=p?'coppia':$('cliente').value==='Mondo Convenienza'?'solo':'misto';$('servizio').value=p?'Sgancio + aggancio':'Scarico';$('inizio').value='08:00';$('fine').value='14:00';$('durata').value='120';$('sgancio').value='NAPOLI-DEMO';$('aggancio').value='SALERNO-DEMO';$('identita').checked=true;$('accordo').checked=false;render();}
function render(){
 const client=$('cliente').value,p=paired(),custom=client==='Altro demo';
 for(const id of ['pairA','pairB','accordoBox'])$(id).hidden=!p;for(const e of document.querySelectorAll('.singolo'))e.hidden=p||$('scenario').value!=='solo';$('custom').hidden=!custom;
 for(const o of $('scenario').options)o.disabled=p?o.value!=='coppia':o.value==='coppia';
 const declaration=$('identita').checked,sede=$('sede').value.trim(),now=Date.parse('2027-01-14T00:00:00Z');
 let z,info,obs;
 if(p){
  const q=c(client,{accordo:$('accordo').checked});q.profilo={...q.profilo,sede,sedeSgancio:$('sgancio').value,sedeAggancio:$('aggancio').value,verificato:declaration};
  if(q.profilo.accordo)q.profilo.accordo={...q.profilo.accordo,sede,sedeSgancio:q.profilo.sedeSgancio,sedeAggancio:q.profilo.sedeAggancio};
  q.richiesta={...q.richiesta,sede,sedeSgancio:q.profilo.sedeSgancio,sedeAggancio:q.profilo.sedeAggancio};z=pair(q.profilo,q.richiesta);
  if(z.profilo){
   const m={cliente:client,servizio:'sgancio_aggancio',ambitoCoppia:q.profilo.ambitoCoppia,verificato:true,idCoppia:'C-DEMO',tipoDati:'sintetici',fonte:'fixture sintetica',riferimento:'OBS-DEMO',rilevatoIl:'2027-01-13T12:00:00+01:00'};
   obs=pairMeasure(q.profilo,[{...m,idEvento:'E1',sede:q.profilo.sedeSgancio,operazione:'sgancio',arrivo:'2027-01-13T08:00:00+01:00',uscita:'2027-01-13T08:20:00+01:00'},{...m,idEvento:'E2',sede:q.profilo.sedeAggancio,operazione:'aggancio',arrivo:'2027-01-13T09:30:00+01:00',uscita:'2027-01-13T10:20:00+01:00'}],{now});
   info='Media combinata 60 min, attesa inclusa. Nessuna divisione 30+30, nessuna durata stradale dedotta. Una trasferta solo con accordo della coppia esatta.';
  }
 }else{
  const q=f(client,{finestra:{da:$('inizio').value,a:$('fine').value}});q.profilo={...q.profilo,sede,verificato:declaration,...(custom?{durata:{tipo:'minimo_dichiarato',minuti:Number($('durata').value),fonte:'fixture sintetica'}}:{})};
  const solo=$('scenario').value==='solo',req={modalita:'simulazione',cliente:client,sede,servizio:'diretto',operazione:'scarico',data:q.x.viaggio.data,fonte:'fixture sintetica',verificato:true,riferimento:'SLOT-DEMO',inizioServizio:$('inizio').value};
  z=solo?window(q.profilo,req):r(q.x,{...q.profilo,finestra:null});
  if(z.profilo){
   const m={tipoDati:'sintetici',idEvento:'E1',idViaggio:'V1',autista:'D1',data:'2027-01-13',tipo:'cliente',sito:sede,operazione:'scarico_merce',arrivo:'2027-01-13T08:00:00+01:00',inizioServizio:'2027-01-13T08:30:00+01:00',fineServizio:'2027-01-13T12:40:00+01:00',uscita:'2027-01-13T12:50:00+01:00',statoPause:'nessuna',fonte:'fixture',rilevatoIl:'2027-01-13T13:00:00+01:00',verificato:true};
   obs=measure(q.profilo,m,{verificato:true,riferimento:'OBS-DEMO',cliente:client,sede,servizio:'diretto',operazione:'scarico',idEvento:'E1',idViaggio:'V1',tipoDati:'sintetici',fonte:'fixture sintetica'},{now});
   info=solo?'Finestra di servizio soltanto: il minimo non è un limite superiore, né prova fattibilità del viaggio.':'Appuntamento demo invariato 13:15. Verifica del minimo senza attese extra: NCT 17:00, piazzale 18:00. Nominale originale conservato, non assegnabile.';
  }
 }
 const d=z.profilo?.durata,desc=d?(d.tipo==='minimo_dichiarato'?'≥ ':'Media ')+d.minuti+' min'+(d.attesaCompresa===true?' · attesa inclusa':''):'Da verificare';
 const impossible=z.stato==='incompatibile_limite';$('status').dataset.stato=z.stato;$('status').dataset.warning='1';put('status',impossible?'Non compatibile con il limite minimo':'Da verificare · nessuna certificazione');
 put('decl',desc);put('limite',z.limiti?'Rientro non prima '+(z.limiti.rientroNonPrima??'fine giornata'):z.disponibiliMin!=null?z.disponibiliMin+' min disponibili':null);put('trasferte',z.numeroTrasferte!=null?String(z.numeroTrasferte):null);put('details',info??'Identità, sede o finestra non confermate.');
 put('obsDeclared',desc);put('obsMeasured',obs?.misure?.totaleOperazioniMin!=null?obs.misure.totaleOperazioniMin+' min (20 + 50 osservati nella fixture)':obs?.misure?.servizioMin!=null?obs.misure.servizioMin+' min di servizio':null);
 put('obsWait',obs?.misure?.intervalloTraOperazioniMin!=null?obs.misure.intervalloTraOperazioniMin+' min fra operazioni (guida ignota)':obs?.misure?.attesaLordaMin!=null?obs.misure.attesaLordaMin+' min attesa lorda':null);
}
$('cliente').addEventListener('change',reset);$('reset').addEventListener('click',reset);
for(const el of document.querySelectorAll('input,select'))if(el.id!=='cliente')el.addEventListener('change',render);
reset();
