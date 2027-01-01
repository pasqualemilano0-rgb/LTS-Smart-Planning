import {demoIntegrata73} from './fixture.mjs';
const $=id=>document.getElementById(id), node=(tag,text='',cls='')=>{const el=document.createElement(tag);el.textContent=text;el.className=cls;return el;};
const euro=c=>c==null?'Da verificare':new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(c/100);
function render(){
 const mode=$('mode').value,r=demoIntegrata73(mode),p=r.proposta,s=r.riepilogoFasi;
 $('context').textContent='Dati sintetici • mercoledì 13 gennaio • '+(mode==='assente'?'nessun autista disponibile su 25':'un autista disponibile su 25')+'. Nessuna modifica ai viaggi.';
 $('metrics').replaceChildren();$('schedule').replaceChildren();$('checks').replaceChildren();
 if(!r.ok||!p||!s){$('status').textContent='Proposta non validata';$('status').dataset.warning='1';return;}
 const wait=s.attese?.attesaPrimaMin-s.attese?.attesaDopoMin||0;
 $('status').textContent=s.assegnati===3?'Proposta controllata · '+(wait?'attesa di piano ridotta':'orari protetti'):'Attenzione · richieste non assegnate';
 $('status').dataset.warning=s.assegnati===3?'0':'1';$('status').dataset.assigned=String(s.assegnati);
 for(const [label,value] of [['Richieste assegnate',s.assegnati+'/3'],['Compenso programmato',euro(s.compensoCents)],['Attesa di piano evitata',wait+' min'],['Movimenti porto',(p.economia.righe.filter(t=>t.portoCents!=null).length).toString()]]){
  const c=node('article','','card');c.append(node('b',value),node('span',label));$('metrics').append(c);
 }
 $('metrics').dataset.cents=String(s.compensoCents);$('metrics').dataset.saved=String(wait);
 for(const g of p.piano.byDriver.filter(g=>g.trips.length)){
  $('schedule').append(node('div',g.driver.nome+' · '+g.driver.id,'sub'));
  for(const t of g.trips){const lp=t.servizio==='Lavorato Porto',row=node('div','','move'+(lp?'':' ordinary')),name=lp?(t.porto73.pienoVuoto==='pieno'?'Ritiro pieno SCT':'Ritiro vuoto SCT')+' → piazzale':'Viaggio cliente demo';
   const tariff=p.economia.righe.find(x=>x.id===t.id);row.append(node('b',t.ora+'  •  '+name),node('div',lp?(tariff.portoCents===1500?'Quota mattina €15':'Stessa fascia · quota già conteggiata'):'Trasferta '+euro(tariff.nettoCents),'sub'));$('schedule').append(row);
  }
 }
 for(const u of p.piano.unassigned){const row=node('div','','move ordinary');row.append(node('b',u.id+' · non assegnato'),node('div',u.reason??u.code,'sub'));$('schedule').append(row);}
 for(const [label,val,warn] of [['Calendario e autorizzazioni',r.diagnostica.every(d=>!d.errors.length)?'Verificati nel test':'Da verificare',r.diagnostica.some(d=>d.errors.length)],['Disponibilità autisti',s.assegnati?'Rispettata':'Nessuna assegnazione',!s.assegnati],['Compensi','Fasce senza duplicati',false],['Appuntamenti',wait?'Alternativa esplicita':'Conservati',false],['Posizionamenti e capacità','Valutati · '+(s.posizionamenti?.mosse??0)+' scambi / '+(s.capacita?.recuperati??0)+' recuperi',false]]){
  const row=node('div','','row');row.append(node('span',label),node('b',val,warn?'warn':''));$('checks').append(row);
 }
 $('calibration').textContent=r.calibrazione.utilizzabili+' osservazioni sintetiche utilizzabili · '+r.calibrazione.candidati.length+' campioni reali per calibrazione. Dati del motore invariati.';
}
$('mode').addEventListener('change',render);render();
