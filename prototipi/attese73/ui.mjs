import {demoAttese73} from './fixture.mjs';
import {dayIndex} from '../../engine.js';
const $=s=>document.querySelector(s),e=v=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(v/100),n=v=>new Intl.NumberFormat('it-IT',{maximumFractionDigits:1}).format(v),h=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'),duration=m=>Math.floor(m/60)+'h '+String(m%60).padStart(2,'0')+'m';
function render(){
 const mode=$('#mode').value,{r,input,date}=demoAttese73(mode);if(!r.ok||!r.attese73)throw Error(r.motivo+':'+r.dettaglio);
 const base=r.baseAttese73,diag=r.attese73,saved=diag.attesaPrimaMin-diag.attesaDopoMin,day=dayIndex(date)*1440;
 $('#saved').textContent=saved+' min';$('#saved').dataset.minutes=saved;$('#pay').textContent=e(r.economia.programmatoCents);$('#pay').dataset.cents=r.economia.programmatoCents;$('#moves').textContent=r.metriche.assegnati+' / '+base.metriche.assegnati;
 const schedule=(label,p)=>{const g=p.piano.byDriver[0];return '<div class="driver"><h3>'+label+' <span class="amount">'+duration(g.ev.wait)+'</span></h3>'+g.ev.per.map((v,i)=>{const t=g.trips.find(t=>t.id===v.id),desc=t.mag64?'Consegna pieno':t.porto73?'Ritiro vuoto':'Cliente demo',from=input.env.loc[t.ritiro].nome,to=input.env.loc[t.riconsegna].nome;return '<div class="move"><span class="when">'+h(v.begin-day)+'–'+h(v.end-day)+'</span><span><b>'+desc+'</b><br>'+from+' → '+(t.mag64||t.porto73?'':input.env.loc[t.destinazione].nome+' → ')+to+'</span><b>'+(t.id==='C'?t.ora:'')+'</b></div>';}).join('')+'<div class="route">Impegno pianificato: <strong>'+duration(g.ev.engaged)+'</strong></div></div>';};
 $('#compare').innerHTML=schedule('PRIMA · attese',base)+schedule('PROPOSTA · attese',r);$('#status').dataset.changed=diag.mosse.length;$('#status').textContent=saved?'Proposta: ritiro per il cliente alle 12:15 invece delle 13:00. '+saved+' min in meno di attesa e impegno; stessi €35 e gli stessi tre movimenti.':'Piano iniziale conservato: nessuna alternativa utilizzabile. Nessuno spostamento automatico.';
}
$('#mode').addEventListener('change',render);render();
const {base:b,optimized:a,months,drivers,demand,changes,improved}=window.RESULTS;
const box=(label,value,description)=>'<div class="card"><div class="label">'+label+'</div><div class="value">'+value+'</div><div class="change">'+description+'</div></div>';
const pct=(x,y)=>n((1-x/y)*100)+'%';
$('#metrics').innerHTML=[box('Attese pianificate','−'+pct(a.waitMin,b.waitMin),n((b.waitMin-a.waitMin)/60)+' ore su 400 mesi'),box('Impegno pianificato','−'+pct(a.engagedMin,b.engagedMin),n((b.engagedMin-a.engagedMin)/60)+' ore su 400 mesi'),box('Appuntamenti flessibili',n(changes),n(improved)+' mesi migliorati'),box('Compenso base medio mensile',e(a.totalCents/months/drivers),'Invariato'),box('Movimenti assegnati',n(a.assigned),'Invariati'),box('Km vuoti per movimento',n(a.emptyKm/a.assigned),'Nessun aumento')].join('');
$('#detail').textContent=n(demand)+' richieste sintetiche complessive. Stesso insieme assegnato nei due scenari.';
