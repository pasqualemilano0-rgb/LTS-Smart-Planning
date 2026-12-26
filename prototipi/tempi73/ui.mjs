import {stimaPermanenza73,stimaVisitaSct73} from '../../tempiTerminal73.mjs';
import {verificaCalendarioTerminal73} from '../../calendarioTerminal73.mjs';
import {parseTime} from '../../engine.js';
const $=id=>document.getElementById(id),n=(tag,txt,cls='')=>{const el=document.createElement(tag);el.className=cls;el.textContent=txt;return el;};
const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
function render(){
 const mode=$('operation').value,data=$('date').value,ingresso=$('entry').value,a=parseTime(ingresso);let r;
 $('dateHuman').textContent=data&&/^\d{4}-\d{2}-\d{2}$/.test(data)?'Data selezionata: '+data.split('-').reverse().join('/')+' · ingresso '+ingresso:'';
 if(mode==='sct_combined')r=stimaVisitaSct73({data,ingresso,consegna:'scarico_pieno',ritiro:'ritiro_vuoto',stessaVisita:true});
 else {const terminal=mode.startsWith('ct')?'conateco':'sct',operazione=mode==='ct_drop'?'consegna_pieno':mode==='ct_pick'?'ritiro_pieno':'ritiro_pieno',s=stimaPermanenza73({terminal,operazione,data});
  if(s.minuti==null||a==null)r={minuti:null,stato:'da_verificare'};
  else{const uscitaStimata=a+s.minuti<=1440?hm(a+s.minuti):null,q=uscitaStimata?verificaCalendarioTerminal73({id:terminal,operazione,data,ingresso,uscita:uscitaStimata}):{stato:'fuori_orario'};r={minuti:s.minuti,stato:q.stato,uscitaStimata};}
 }
 const status=$('status'),timeline=$('timeline');status.dataset.stato=r.stato;status.dataset.minuti=String(r.minuti);status.dataset.warning=r.stato==='compatibile_orario_ordinario'?'0':'1';timeline.replaceChildren();
 if(r.minuti==null){status.textContent='Tempo non disponibile · da verificare';$('detail').textContent='Non si inventa una durata individuale SCT, né si divide il blocco di 180 minuti.';return;}
 status.textContent=r.stato==='compatibile_orario_ordinario'?'Compatibile con apertura ordinaria dichiarata':r.stato==='fuori_orario'?'Non compatibile con orario terminal':'Apertura da verificare';
 timeline.append(n('b',ingresso),n('div',r.minuti+' min · attesa inclusa','bar'),n('b',r.uscitaStimata??'oltre giornata'));
 $('detail').textContent=mode==='sct_combined'?'Un unico blocco. Non sono noti gli orari intermedi di scarico e carico.':'Permanenza totale: nessuna attesa aggiunta alla media operativa.';
}
for(const id of ['operation','date','entry'])$(id).addEventListener('change',render);render();
