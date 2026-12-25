import {fixtureNavettaSct73 as fixture} from './fixture.mjs';
import {scegliNavettaSct73} from '../../navettaSct73.mjs';
const $=id=>document.getElementById(id),nf=new Intl.NumberFormat('it-IT'),n=(tag,txt='',cls='')=>{let e=document.createElement(tag);e.className=cls;e.textContent=txt;return e;};
const {previous,declared,traffic,combined}=window.SCT73_DATA, t=declared.tot;
for(const [id,x] of [['before',previous.tot.dopo],['after',declared.tot.dopo],['recovered',combined.tot.dopo]])$(id).textContent=nf.format(x);
$('summary').textContent='Stesse 400 giornate: '+nf.format(t.prima)+' candidati compatibili all’orario originario; '+nf.format(t.dopo)+' dopo alternative esplicite. '+nf.format(t.recuperate)+' recuperati, '+nf.format(t.candidati-t.dopo)+' ancora esclusi o da verificare. Traffico +25%: '+nf.format(traffic.tot.dopo)+'; aggiungendo 10 minuti ipotetici di attesa per operazione al piazzale: '+nf.format(combined.tot.dopo)+' compatibili.';
const labels={preparazione:'Piazzale · preparazione',andata:'Piazzale → SCT · pieno',visita_sct:'SCT · scarico + ritiro vuoto',ritorno:'SCT → Piazzale · vuoto',consegna_piazzale:'Piazzale · consegna vuoto'};
const motivi={CALENDARIO_PIAZZALE_FUORI_ORARIO73:'Carico o rientro fuori orario piazzale',ORARIO_SCT73:'Orario SCT non compatibile',FINESTRA_MOVIMENTI73:'Le finestre dei due movimenti non coprono tutta la visita',PROVE_MOVIMENTI_DISTINTE73:'Rilascio o accettazione non confermati',FUORI_DISPONIBILITA:'Autista non disponibile nell’intervallo',ORARIO_PIAZZALE73:'Piazzale fuori orario o da verificare',DATI_NAVETTA73:'Dati non validi'};
function render(){
 const mode=$('scenario').value,profilo=$('profilo').value,profiloPercorrenza=profilo==='dichiarato'?'dichiarato':'stress25',profiloPiazzale=profilo==='combined'?'attesa10':'dichiarato',partenza=$('partenza').value,sab=mode==='sabato',flex=mode==='flessibile',x=fixture({profiloPercorrenza,profiloPiazzale,calendarioPiazzale:'dichiarato',data:sab?'2027-01-16':'2027-01-13',partenza,flessibile:flex,alternative:flex?['12:00','12:15','12:30']:[],assente:mode==='assente',cutoff:sab?'13:00':'18:00',fascia:partenza>='12:00'?'P':'M'});
 if(mode==='revoca')x.richiesta.ritiro.stato='attesa';
 const r=scegliNavettaSct73(x),p=r.proposta,ok=p.stato==='compatibile_stima';
 $('totale').textContent=(profiloPercorrenza==='stress25'?330:300)+' min, piazzale escluso';
 const status=$('status');status.dataset.stato=p.stato;status.dataset.spostata=String(r.spostata);status.dataset.warning=ok?'0':'1';status.dataset.minuti=String(p.minutiSct??'');
 status.textContent=ok?(r.spostata?'Compatibile in simulazione · alternativa proposta '+p.partenza:'Compatibile in simulazione · da confermare'):motivi[p.motivo]??String(p.motivo??'Dati da verificare');
 $('steps').replaceChildren();for(const x of p.timeline??[]){const e=n('div','','stage'+(x.tipo==='visita_sct'?' gate':''));e.append(n('b',x.da+'–'+x.a),n('span',labels[x.tipo]+(p.piazzale?.attesaAggiuntivaIpotesiMin&&['preparazione','consegna_piazzale'].includes(x.tipo)?' (+10 min attesa ipotetica)':'')),n('strong',x.minuti+' min'));$('steps').append(e);}
 $('details').textContent=p.impegnoMin!=null?'Impegno stimato '+Math.floor(p.impegnoMin/60)+' h '+(p.impegnoMin%60)+' min · guida '+p.guidaMin+' min. Ore pregresse da verificare.':'Nessuna durata o abbinamento confermato.';
 $('pay').textContent=p.compensoCents===1500?'€15':'Da verificare';$('pay').dataset.cents=String(p.compensoCents??'');
 $('mix').textContent=ok&&p.compensoCents===1500?('Esempio economico: navetta '+(p.fascia==='M'?'mattina':'pomeriggio')+' €15 + viaggio cliente €20 nell’altra fascia = €35. Tariffa ipotetica; percorso, fascia e ore del cliente ancora da convalidare.'):ok?'L’esempio attraversa il limite della fascia simulata: fascia e compenso da verificare. Nessuna seconda fascia o trasferta automatica.':'Nessuna assegnazione o quota confermata.';
}
$('scenario').addEventListener('change',()=>{$('partenza').value=$('scenario').value==='sabato'?'07:50':$('scenario').value==='flessibile'?'13:00':'07:00';render();});
$('partenza').addEventListener('change',render);$('profilo').addEventListener('change',render);render();
