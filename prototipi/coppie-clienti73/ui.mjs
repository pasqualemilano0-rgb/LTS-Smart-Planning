import {fixtureCoppia73 as fixture,NOW_DEMO} from './fixture.mjs';
import {registraCoppia73,auditCoppie73,parseCoppie73CSV,esportaCoppie73CSV} from '../../coppieClienti73.mjs';
import {stampLocale73} from '../../osservazioni73.mjs';
import {configuraProfiloCliente73} from '../../profiloCliente73.mjs';
const $=id=>document.getElementById(id),put=(id,v)=>$(id).textContent=v??'Da verificare',fields=['profilo','sedeProfilo','ambitoCoppia','idCoppia','sedeSgancio','sedeAggancio','data','idEventoSgancio','idEventoAggancio','arrivoSgancio','uscitaSgancio','arrivoAggancio','uscitaAggancio','rilevatoIlSgancio','rilevatoIlAggancio','riferimento'];
let mode='sintetici',righe=[],profili=[];
const opts=()=>({now:mode==='sintetici'?NOW_DEMO:Date.now()});
function demo(){
 const q=fixture($('cliente').value,$('geometria').value),r=q.row;
 for(const k of fields)$(k).value=k.startsWith('arrivo')||k.startsWith('uscita')?r[k].slice(11,19):k.startsWith('rilevatoIl')?r[k].slice(0,19):r[k];
 $('offset').value='+01:00';$('verificato').checked=true;
}
function clear(){for(const k of fields)$(k).value='';$('offset').value='';$('verificato').checked=false;}
function setMode(m){
 if(mode!==m&&righe.length){put('collectionStatus','Esporta e svuota la raccolta prima di cambiare tipo dati.');return;}
 if(mode!==m)profili=[];mode=m;$('demo').classList.toggle('selected',m==='sintetici');$('observed').classList.toggle('selected',m==='osservati');
 put('datasetTitle',m==='sintetici'?'Esempio sintetico':'Rilevazione operatore');
 put('datasetNote',m==='sintetici'?'Alias e orari fittizi, nessuna ubicazione reale assunta.':'Nessun orario o alias precompilato: inserisci solo eventi realmente rilevati.');
 if(m==='sintetici')demo();else clear();put('collectionStatus','');render();
}
function profile(){
 return {modalita:'simulazione',fonte:'fixture sintetica',verificato:$('verificato').checked,riferimento:$('profilo').value,cliente:$('cliente').value,sede:$('sedeProfilo').value,servizio:'sgancio_aggancio',operazione:'coppia',sedeSgancio:$('sedeSgancio').value,sedeAggancio:$('sedeAggancio').value,ambitoCoppia:$('ambitoCoppia').value,geometriaCoppia:$('geometria').value};
}
function row(){
 const r=Object.fromEntries(fields.map(k=>[k,$(k).value]));for(const k of ['arrivoSgancio','uscitaSgancio','arrivoAggancio','uscitaAggancio'])r[k]=stampLocale73(r.data+'T'+r[k],$('offset').value);for(const k of ['rilevatoIlSgancio','rilevatoIlAggancio'])r[k]=stampLocale73(r[k],$('offset').value);
 return {...r,tipoDati:mode,cliente:$('cliente').value,geometriaCoppia:$('geometria').value,fonte:mode==='sintetici'?'fixture sintetica':'operatore',verificato:$('verificato').checked};
}
function evalForm(){try{return registraCoppia73(row(),[profile()],opts())}catch{return {stato:'da_verificare',motivo:'DATA_OFFSET_DA_VERIFICARE73'}}}
const format=v=>v==null?'Da verificare':v+' min';
function render(){
 const same=$('geometria').value==='stessa_sede';put('geometryCard',same?'Stessa sede':'Sedi distinte');put('boundaryNote',same?'Stessa sede: inserisci i confini dei due eventi anche se il veicolo non esce dalla struttura.':'Sedi distinte: inserisci arrivo e uscita di ciascuna operazione; l’intervallo non è automaticamente guida.');
 const a=evalForm();$('status').dataset.stato=a.stato;put('status',a.stato==='osservazione_separata'?(mode==='sintetici'?'Fixture valida · non reale':'Dichiarazione operatore acquisibile'):'Da verificare · '+a.motivo);
 const m=a.misure;put('sg',format(m?.sgancioLordoMin));put('ag',format(m?.aggancioLordoMin));put('sum',format(m?.totaleOperazioniMin));put('gap',format(m?.intervalloTraOperazioniMin));$('add').disabled=a.stato!=='osservazione_separata';
 put('profileCount',String(profili.length));put('count',String(righe.length));put('eventCount',String(2*righe.length));$('export').disabled=!righe.length;$('resetCollection').disabled=!(righe.length||profili.length);
 $('records').replaceChildren(...righe.map(r=>{const li=document.createElement('li');li.textContent=r.idCoppia+' · '+r.cliente+' · '+(r.geometriaCoppia==='stessa_sede'?'stessa sede':'sedi distinte');return li;}));
}
// Existing mapping may not be silently reassigned to a new identity.
function candidateProfiles(){
 const p=profile(),a=configuraProfiloCliente73(p);
 const safe=x=>typeof x==='string'&&x===x.trim()&&/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(x);
 if(a.stato!=='profilo_simulato'||![p.riferimento,p.cliente,p.sede,p.ambitoCoppia,p.sedeSgancio,p.sedeAggancio].every(safe)){put('collectionStatus','Mappatura esplicita non valida: controlla identità, relazione e alias.');return null;}
 const old=profili.find(q=>q.riferimento===p.riferimento);
 if(old&&JSON.stringify(old)!==JSON.stringify(p)){put('collectionStatus','Mappatura già registrata: usa un riferimento profilo distinto.');return null;}
 return old?profili:[...profili,p];
}
function merge(incoming){
 if(!incoming.length){put('collectionStatus','CSV vuoto: nessun dato aggiunto.');return;}
 const pp=candidateProfiles();if(!pp)return;const all=[...righe,...incoming];
 if(incoming.some(r=>r.tipoDati!==mode)){put('collectionStatus','CSV di un tipo dati diverso: nessun dato aggiunto.');return;}
 const result=auditCoppie73(all,pp,opts());
 if(result.quarantena.length){put('collectionStatus','Non aggiunto · '+result.quarantena.length+' righe in quarantena: '+[...new Set(result.quarantena.map(z=>z.motivo))].join(', '));return;}
 righe=all;profili=pp;put('collectionStatus',incoming.length+' coppia/e aggiunta/e, nessuna duplicazione.');render();
}
$('demo').onclick=()=>setMode('sintetici');$('observed').onclick=()=>setMode('osservati');
$('geometria').onchange=()=>{if(mode==='sintetici')demo();render();};$('cliente').onchange=()=>{if(mode==='sintetici')demo();render();};
for(const el of $('form').querySelectorAll('input,select'))if(!['geometria','cliente'].includes(el.id))el.addEventListener('change',render);
$('mapProfile').onclick=()=>{const pp=candidateProfiles();if(pp){profili=pp;put('collectionStatus','Mappatura dichiarata in memoria, nessun evento aggiunto.');render();}};
$('add').onclick=()=>{try{merge([row()]);}catch{put('collectionStatus','Riga non valida, nessun dato aggiunto.');}};
$('importFile').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>2*1024*1024)throw Error('CSV troppo grande');merge(parseCoppie73CSV(await file.text()));}catch(err){put('collectionStatus','Importazione rifiutata: '+err.message);}finally{e.target.value='';}};
$('export').onclick=()=>{try{const a=document.createElement('a'),url=URL.createObjectURL(new Blob([esportaCoppie73CSV(righe,profili,opts())],{type:'text/csv;charset=utf-8'}));a.href=url;a.download='LTS_coppie_'+mode+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(err){put('collectionStatus',err.message);}};
$('resetCollection').onclick=()=>{if(!confirm('Eliminare solo la raccolta in memoria? Esporta prima il CSV.'))return;righe=[];profili=[];put('collectionStatus','Raccolta locale svuotata.');render();};
$('form').onsubmit=e=>e.preventDefault();
setMode('sintetici');
