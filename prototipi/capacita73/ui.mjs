import {fixtureNavetta73} from './fixture.mjs';
import {dayIndex} from '../../engine.js';
const $=s=>document.querySelector(s),e=v=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR',maximumFractionDigits:2}).format(v/100),n=v=>new Intl.NumberFormat('it-IT',{maximumFractionDigits:1}).format(v),h=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
function render(){
 const mode=$('#mode').value,{r,input,date}=fixtureNavetta73(mode);if(!r.ok)throw Error(r.motivo+':'+r.dettaglio);
 const base=dayIndex(date)*1440,g=r.piano.byDriver[0],rs=r.economia.righe,amount=r.economia.programmatoCents,port=rs.reduce((s,x)=>s+(x.portoCents??0),0),fare=rs.reduce((s,x)=>s+(x.trasfertaCents??0),0);
 $('#amount').textContent=e(amount);$('#amount').dataset.cents=amount;$('#port').textContent=e(port);$('#fare').textContent=e(fare);
 $('#schedule').innerHTML=['M','P'].map((f,i)=>{const a=g.ev.per.filter(p=>Math.floor((p.begin-base)/60)<12?!i:!!i);const total=a.reduce((s,p)=>s+rs.find(x=>x.id===p.id).nettoCents,0);return '<div class="band"><h3><span>'+(i?'POMERIGGIO':'MATTINA')+'</span><span>'+e(total)+'</span></h3>'+(a.length?a.map(p=>{const t=g.trips.find(t=>t.id===p.id),row=rs.find(x=>x.id===p.id),kind=t.mag64?'Consegna pieno precedente':t.porto73?'Ritiro vuoto per piazzale':'Viaggio cliente demo',from=input.env.loc[t.ritiro].nome,to=input.env.loc[t.riconsegna].nome;return '<div class="move"><span class="when">'+h(p.begin-base)+'–'+h(p.end-base)+'</span><span><b>'+kind+'</b><br>'+from+' → '+(t.mag64||t.porto73?'':input.env.loc[t.destinazione].nome+' → ')+to+'</span><b>'+(row.portoCents===0?'Incluso':e(row.nettoCents))+'</b></div>';}).join(''):'<p class="small">Fascia libera</p>')+'</div>';}).join('');
 $('#status').dataset.recovered=r.capacita73?.recuperati??0;
 $('#status').textContent=mode==='recupero'?'Recuperato 1 viaggio: '+e(r.base.economia.programmatoCents)+' → '+e(amount)+' · nessun km a vuoto aggiuntivo.':'Conteggio: '+e(port)+' lavorato porto + '+e(fare)+' trasferta cliente. Nessun extra navetta.';
}
$('#mode').addEventListener('change',render);render();
const {base:b,optimized:a,months,drivers,demand,recovered,improved}=window.RESULTS,avg=x=>x.totalCents/months/drivers,ratio=x=>x.emptyKm/x.assigned;
const box=(label,value,description)=>'<div class="card"><div class="label">'+label+'</div><div class="value">'+value+'</div><div class="change">'+description+'</div></div>';
$('#metrics').innerHTML=[box('Richieste recuperate','+'+n(recovered),n(improved)+' mesi migliorati'),box('Compenso medio mensile',e(avg(a)),e(avg(b))+' prima'),box('Km vuoti per movimento',n(ratio(a)),n(ratio(b))+' prima'),box('Compenso medio feriale',e(a.weekCents/months/drivers/21),e(b.weekCents/months/drivers/21)+' prima'),box('Compenso base medio sabato',e(a.satCents/months/drivers/2),e(b.satCents/months/drivers/2)+' prima'),box('Movimenti assegnati',n(a.assigned),n(b.assigned)+' prima')].join('');
$('#detail').textContent=n(demand)+' richieste sintetiche complessive. I viaggi non assegnati restano visibili; nessun orario, disponibilità o accettazione viene inventato.';
