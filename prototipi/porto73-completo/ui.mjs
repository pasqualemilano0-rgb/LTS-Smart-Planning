import {eseguiDemo73} from './fixture.mjs';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const euro=v=>Number.isSafeInteger(v)?new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR',maximumFractionDigits:v%100?2:0,minimumFractionDigits:v%100?2:0}).format(v/100):'Da verificare';
const hh=n=>Number.isFinite(n)?String(Math.floor(((n%1440)+1440)%1440/60)).padStart(2,'0')+':'+String(((n%60)+60)%60).padStart(2,'0'):'—';
const lpLabel=t=>({ritiro_vuoto_magazzino:'Ritiro vuoto → magazzino',ritiro_pieno_magazzino:'Ritiro pieno → magazzino',ritiro_vuoto_viaggio:'Ritiro vuoto → viaggio',ritiro_pieno_viaggio:'Ritiro pieno → viaggio'}[t.porto73?.tipo]??'Consegna pieno precedente');
const termLabel=t=>({NA:'CO.NA.TE.CO.',TFG:'Terminal Flavio Gioia'}[t.porto73?t.ritiro:t.destinazione]??'Terminal demo');
const stateLabel=x=>x==='mista'?'Mista':x==='giornata_intera'?'Giornata intera':x==='mezza_giornata'?'Mezza giornata':'Viaggi ordinari';
const sumRows=rs=>rs.some(x=>x.nettoCents==null)?null:rs.reduce((n,r)=>n+r.nettoCents,0);
let model=null,view='smart';
const metric=(label,value,sub)=>'<div class="metric"><small>'+esc(label)+'</small><b>'+esc(value)+'</b><em>'+esc(sub)+'</em></div>';
function displayMetrics(r,p){
 if(!r.ok||!p?.metriche){$('metrics').innerHTML=metric('Proposta','Non disponibile','Snapshot da verificare')+metric('Movimentazioni porto','—','Nessun accredito')+metric('Compenso','—','Nessuna stima')+metric('Vuoto','—','Non calcolato');return;}
 const q=p.metriche,c=p.porto73,lp=p.piano.byDriver.flatMap(g=>g.trips).filter(t=>t.mag64?.tipo==='porto'||t.porto73).length,lpReq=model.requests.filter(t=>t.porto).length;
 $('metrics').innerHTML=metric('Movimentazioni porto',lp+' / '+lpReq,'Assegnate / richieste')+metric('Viaggi totali',q.assegnati+' / '+model.requests.length,'Convalida nominale')+metric('Compenso proposto',euro(q.nettoCents),'Stima, non maturato')+metric('Tempo a vuoto',String(Math.round(q.vuotoMin))+' min',view==='smart'?'Base '+r.proposta.base.metriche.vuotoMin+' min':'Prima della ricerca');
}
function band(p,g,band){
 const slots=g.ev.per.filter(x=>(x.begin%1440<720?'M':'P')===band),by=new Map(p.economia.righe.map(r=>[r.id,r])),trips=new Map(g.trips.map(t=>[t.id,t]));
 const rs=slots.map(x=>by.get(x.id)).filter(Boolean);
 let html='<div class="band"><div class="mobilelabel">'+(band==='M'?'Mattina · 06–12':'Pomeriggio · 12–18')+'</div>';
 if(!slots.length)return html+'<div class="empty">Nessun viaggio assegnato</div></div>';
 for(const x of slots){const t=trips.get(x.id),q=by.get(x.id),lp=t.mag64?.tipo==='porto'||!!t.porto73,value=lp?(q?.portoCents===0?(q?.porto73?.stato==='gia_contabilizzato'?'Fascia già contabilizzata':'Già incluso nella fascia'):q?.portoCents==null?'Quota da verificare':euro(q.portoCents)+' fascia'):euro(q?.nettoCents);
  html+='<div class="job '+(lp?'porto':'')+'"><strong>'+esc(lp?lpLabel(t):t.cliente)+'</strong><span>'+esc(x.id)+(lp?' · '+esc(termLabel(t)):'')+' · '+hh(x.begin)+'–'+hh(x.end)+'</span><span>'+esc(value)+'</span>'+(q&&Object.hasOwn(q,'portoSabatoCents')&&q.portoSabatoCents==null?'<span>Extra sabato da verificare</span>':'')+'</div>';
 }
 return html+'<div class="band-total">Totale fascia: '+esc(euro(sumRows(rs)))+'</div></div>';
}
function renderPlan(r,p){
 if(!r.ok||!p?.piano){$('content').innerHTML='<h2>Nessuna proposta convalidata</h2><p class="muted">La sorgente non permette una nuova programmazione. Apri Da verificare per i motivi.</p>';return;}
 const rows=p.piano.byDriver.map(g=>{
  const d=p.porto73?.giornate.find(x=>x.autista===g.driver.id),tot=sumRows(p.economia.righe.filter(x=>x.autista===g.driver.id));
  return '<article class="driver-row"><div class="dname"><strong>'+esc(g.driver.nome)+'</strong><span class="tag '+(d?.modo==='mista'?'mix':'')+'">'+esc(stateLabel(d?.modo))+'</span></div>'+band(p,g,'M')+band(p,g,'P')+'<div class="total">'+esc(euro(tot))+'<small>proposto</small></div></article>';
 }).join('');
 const un=p.piano.unassigned.length,blocked=un?'<div class="notice"><b>'+un+' richieste da verificare o non assegnate.</b> Nessuna richiesta viene eliminata.</div>':'';
 $('content').innerHTML='<h2>'+(view==='base'?'Base convalidata':'Proposta intelligente')+'</h2><p class="muted">Posizioni intere, quote uniche per fascia e fasce senza sovrapposizioni.</p><div class="schedule"><div class="schedule-heading"><span>Autista</span><span>Mattina · 06:00–12:00</span><span>Pomeriggio · 12:00–18:00</span><span>Compenso</span></div>'+rows+'</div>'+blocked;
}
function renderReview(r){
 const declared=r.diagnostica;
 const resolved=new Set(declared.map(d=>d.id)),extra=(r.proposta?.piano?.unassigned??[]).filter(u=>!resolved.has(u.id)||declared.find(d=>d.id===u.id)?.stato==='verificato_nello_snapshot');
 const items=declared.map(d=>{
  const ok=d.stato==='verificato_nello_snapshot',p=d.fonti?.booking,f=d.fonti?.finestra,rit=d.fonti?.ritiro;
  return '<details class="proof" '+(!ok?'open':'')+'><summary><span>'+esc(d.id)+' · '+esc(d.fascia==='M'?'Mattina':d.fascia==='P'?'Pomeriggio':'Fascia non verificata')+'</span><span class="tag '+(ok?'mix':'bad')+'">'+(ok?'Verificato nello snapshot':'Bloccato')+'</span></summary>'
   +'<div class="line">Posizione: '+esc(d.posizione??'Da verificare')+' · container demo '+esc(d.container??'—')+'</div>'
   +(p?'<div class="line">Booking: '+esc(p.usati)+' / '+esc(p.autorizzati)+' unità già utilizzate · revisione '+esc(p.rev)+'</div>':'')
   +(rit?'<div class="line">Rilascio: '+esc(rit.riferimento)+' · '+esc(rit.apertura)+' → '+esc(rit.cutoff)+'</div>':'')+(f?'<div class="line">Finestra: '+esc(f.apertura??'—')+' → '+esc(f.cutoff??'—')+'</div>':'')
   +'<ul>'+d.errors.map(e=>'<li class="bad">'+esc(e.testo)+'</li>').join('')+d.warnings.map(e=>'<li>'+esc(e.testo)+'</li>').join('')+'</ul></details>';
 }).join('');
 $('content').innerHTML='<h2>Controlli e fonti</h2><p class="muted">Una singola scheda per consegna. L’esito riguarda lo snapshot dimostrativo, non lo stato effettivo del terminal.</p><div class="review-list">'+items+extra.map(u=>'<div class="proof"><strong>'+esc(u.id)+'</strong><p class="line">'+esc(u.reason)+'</p></div>').join('')+'</div>';
}
function render(){
 const r=model.r,p=view==='base'?r.proposta?.base:r.proposta;
 const n=r.diagnostica.filter(d=>d.stato!=='verificato_nello_snapshot').length;
 const warning=r.diagnostica.reduce((a,d)=>a+d.warnings.filter(w=>w.codice==='DA_PREPARARE73').length,0),sab=r.diagnostica.some(d=>d.warnings.some(w=>w.codice==='EXTRA_SABATO_PORTO_DA_VERIFICARE73'));
 document.querySelector('.datebox b').textContent=new Intl.DateTimeFormat('it-IT',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(model.data+'T00:00:00Z'));
 $('badge').textContent=String(r.proposta?.piano?.unassigned?.length??n);
 $('state').className='statusline '+(!r.ok?'bad':n?'warn':'');
 $('state').textContent=!r.ok?'NO-GO · Snapshot non valido. Nessun piano utilizzabile.':n?'Attenzione · '+(n===1?'1 consegna bloccata':n+' consegne bloccate')+'. Proposta parziale, nessuna cancellazione.':'Proposta convalidata nello snapshot demo · '+warning+' consegne da preparare.';
 if(sab)$('state').textContent+=' Extra sabato porto da verificare; orari terminal ipotetici.';
 displayMetrics(r,p);if(view==='review')renderReview(r);else renderPlan(r,p);
 document.querySelectorAll('.viewbtn').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
}
function recalc(){
 $('generate').disabled=true;
 try{model=eseguiDemo73($('scenario').value);view=model.r.ok?'smart':'review';render();}
 catch(e){$('state').className='statusline bad';$('state').textContent='Anteprima non convalidabile. Nessun dato salvato.';$('metrics').innerHTML='';$('content').textContent='Errore del modello dimostrativo.';console.error(e);}
 finally{$('generate').disabled=false;}
}
$('generate').addEventListener('click',recalc);document.querySelectorAll('.viewbtn').forEach(b=>b.addEventListener('click',()=>{if(model){view=b.dataset.view;render();}}));
recalc();
