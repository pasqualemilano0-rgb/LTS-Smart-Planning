const D=window.DATI_TEMPI73,$=id=>document.getElementById(id),n=(tag,txt='',cls='')=>{const el=document.createElement(tag);el.className=cls;el.textContent=txt;return el;};
const nf=new Intl.NumberFormat('it-IT'),money=v=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(v),num=x=>nf.format(x);
function render(){
 const mode=$('mode').value,s=D[mode],p=s.prudente,conditional=mode==='conditional',warn=$('status');
 warn.textContent=conditional?'IPOTESI NON CONFERMATA · direzioni depositi assunte per prova':'Vincoli confermati · direzioni depositi non indicate, richieste escluse';warn.dataset.warning='1';warn.dataset.mode=mode;
 const metrics=$('metrics');metrics.replaceChildren();metrics.dataset.assigned=String(p.assigned);metrics.dataset.demand=String(s.demand);
 for(const [label,value] of [['Richieste assegnate',num(p.assigned)+' / '+num(s.demand)],['Giornate-autista disponibili',num(p.available)],['Operazioni con tempo dichiarato',num(p.knownGate)],['Base feriale/autista disponibile',money(p.ferialeMedia)]]){const e=n('article','','card');e.append(n('b',value),n('span',label));metrics.append(e);}
 $('compare').replaceChildren();for(const [k,l] of [['baseline','Calibrazione fase 10'],['prudente','Tempi estesi · 20 min depositi'],['favorevole','Tempi estesi · 15 min depositi']]){const a=s[k],r=n('div','','barrow'),label=n('div','','barlabel'),track=n('div','','track'),fill=n('div','','fill '+k);label.append(n('span',l),n('b',num(a.assigned)));fill.style.width=(100*a.assigned/s.demand)+'%';track.append(fill);r.append(label,track);$('compare').append(r);}
 $('replay').textContent=num(s.invalidGroups)+' sequenze del vecchio piano non più compatibili con le nuove medie, in '+num(s.invalidDays)+' giornate. Il nuovo piano è ricalcolato, non dichiarato automaticamente migliore.';
 $('example').replaceChildren();if(s.preview){$('example').append(n('div',s.preview.autista+' · '+money(s.preview.cents/100)+' base sintetica','sub'));for(const t of s.preview.rows){const e=n('div','','move'+(t.lp?'':' ordinary'));e.append(n('b',t.inizio+'–'+t.fine+' · '+(t.lp?'Lavorato porto':'Viaggio cliente '+t.cliente)),n('div',t.from+' → '+t.to+' · '+money(t.cents/100),'sub'));$('example').append(e);}}
 $('limits').textContent=num(s.sct.compatibili)+' su '+num(s.sct.richieste)+' blocchi SCT preliminarmente compatibili con l’apertura. '+(conditional?'I depositi sono abilitati soltanto nella fixture condizionale.':'Non vengono inventate autorizzazioni dei depositi.');
}
$('mode').addEventListener('change',render);render();
