import {fixtureNavettaSct73 as fixture} from './fixture.mjs';
import {scegliNavettaSct73} from '../../navettaSct73.mjs';
const $=id=>document.getElementById(id),nf=new Intl.NumberFormat('it-IT'),n=(tag,txt='',cls='')=>{let e=document.createElement(tag);e.className=cls;e.textContent=txt;return e;};
const t=window.SCT73_DATA.tot;for(const [id,x] of [['before',t.prima],['after',t.dopo],['recovered',t.recuperate]])$(id).textContent=nf.format(x);
$('summary').textContent=nf.format(t.gateCompatibili)+' ingressi compatibili con il solo orario SCT, ma '+nf.format(t.prima)+' itinerari compatibili all’orario originario. '+nf.format(t.dopo)+' compatibilità dopo le sole alternative consentite; '+nf.format(t.candidati-t.dopo)+' candidati restano esclusi.';
const labels={preparazione:'Piazzale · preparazione',andata:'Piazzale → SCT · pieno',visita_sct:'SCT · scarico + ritiro vuoto',ritorno:'SCT → Piazzale · vuoto',consegna_piazzale:'Piazzale · consegna vuoto'};
const motivi={ORARIO_SCT73:'Orario SCT non compatibile',FINESTRA_MOVIMENTI73:'Le finestre dei due movimenti non coprono tutta la visita',PROVE_MOVIMENTI_DISTINTE73:'Rilascio o accettazione non confermati',FUORI_DISPONIBILITA:'Autista non disponibile nell’intervallo',ORARIO_PIAZZALE73:'Piazzale fuori orario o da verificare',DATI_NAVETTA73:'Dati non validi'};
function render(){
 const mode=$('scenario').value,partenza=$('partenza').value,sab=mode==='sabato',flex=mode==='flessibile',x=fixture({data:sab?'2027-01-16':'2027-01-13',partenza,flessibile:flex,alternative:flex?['06:00','06:15','06:30']:[],assente:mode==='assente',cutoff:sab?'13:00':'18:00',fascia:partenza>='12:00'?'P':'M'});
 if(mode==='revoca')x.richiesta.ritiro.stato='attesa';
 const r=scegliNavettaSct73(x),p=r.proposta,ok=p.stato==='compatibile_stima';
 const status=$('status');status.dataset.stato=p.stato;status.dataset.spostata=String(r.spostata);status.dataset.warning=ok?'0':'1';status.dataset.minuti=String(p.minutiSct??'');
 status.textContent=ok?(r.spostata?'Compatibile in simulazione · alternativa proposta '+p.partenza:'Compatibile in simulazione · da confermare'):motivi[p.motivo]??String(p.motivo??'Dati da verificare');
 $('steps').replaceChildren();for(const x of p.timeline??[]){const e=n('div','','stage'+(x.tipo==='visita_sct'?' gate':''));e.append(n('b',x.da+'–'+x.a),n('span',labels[x.tipo]),n('strong',x.minuti+' min'));$('steps').append(e);}
 $('details').textContent=p.impegnoMin!=null?'Impegno stimato '+Math.floor(p.impegnoMin/60)+' h '+(p.impegnoMin%60)+' min · guida '+p.guidaMin+' min. Ore pregresse da verificare.':'Nessuna durata o abbinamento confermato.';
 $('pay').textContent=p.compensoCents===1500?'€15':'Da verificare';$('pay').dataset.cents=String(p.compensoCents??'');
 $('mix').textContent=ok&&p.compensoCents===1500&&p.fascia==='M'?'Esempio economico: €15 mattina + viaggio cliente €20 pomeriggio = €35. Tariffa ipotetica; percorso, fascia e ore del cliente ancora da convalidare.':'Il blocco non genera automaticamente una seconda fascia né una trasferta.';
}
$('scenario').addEventListener('change',()=>{$('partenza').value=$('scenario').value==='sabato'?'08:55':$('scenario').value==='flessibile'?'05:30':'06:00';render();});
$('partenza').addEventListener('change',render);render();
