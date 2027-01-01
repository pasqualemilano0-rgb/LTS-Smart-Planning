import {memoriaOperativa73,parseContesti73CSV,templateContesti73,CAMPI_CONTESTO73} from '../../memoriaOperativa73.mjs';
import {parseOsservazioni73CSV} from '../../osservazioni73-csv.mjs';
import {auditOsservazioni73,CAMPI73} from '../../osservazioni73.mjs';
import {parsePermanenze73CSV,CAMPI_PERMANENZE73} from '../../permanenzeCliente73.mjs';
import {demoMemoria73} from './fixture.mjs';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const min=x=>Number.isFinite(x)?x.toLocaleString('it-IT')+' min':'—';
let report=memoriaOperativa73({tipoDati:'osservati'});
function show(r){
 report=r;$('mode').textContent=r.tipoDati==='sintetici'?'ESEMPIO SINTETICO · non è storico reale':'DATI OSSERVATI DICHIARATI · nessuna verifica indipendente';
 $('mode').className='banner '+(r.tipoDati==='sintetici'?'demo':'observed');
 $('stats').innerHTML=[['Eventi con contesto',r.events.length],['Note storiche separate',r.noteStoriche.length],['Confronti previsto / effettivo',r.confronti],['Da verificare',r.invalidiF8+r.invalidiNote+r.warnings.length]].map(([k,v])=>'<article class="card"><small>'+esc(k)+'</small><strong>'+v+'</strong></article>').join('');
 $('profiles').innerHTML=r.profili.length?r.profili.map(p=>{const s=p.scope,m=p.metriche.permanenzaMin??p.metriche.transitoLordoMin;return '<article class="card profile"><span class="pill">'+esc(p.stato.replaceAll('_',' '))+'</span><h3>'+esc(s.cliente)+' · '+esc(s.sede??s.da+' → '+s.a)+'</h3><p>'+esc(s.servizio)+' / '+esc(s.operazione)+' · '+esc(s.giorno)+' · '+esc(s.fascia)+' · '+esc(s.fonte)+'</p><div class="detail"><span>Campione <b>'+p.n+' eventi / '+p.giorni+' giorni</b></span><span>Media totale <b>'+min(m.media)+'</b></span><span>Mediana / P90 <b>'+min(m.mediana)+' / '+min(m.p90)+'</b></span><span>Scostamento medio <b>'+min(p.scostamenti.media)+' (n='+p.scostamenti.n+')</b></span></div></article>'}).join(''):'<p class="empty">Nessun campione reale importato. Usa i CSV delle schede di rilevazione già disponibili e associa il contesto esplicito.</p>';
 $('events').innerHTML=r.events.slice(0,40).map(e=>'<article class="card event"><h3>'+esc(e.scope.cliente)+' · '+esc(e.scope.sede??e.scope.da+' → '+e.scope.a)+'</h3><small>'+esc(e.data)+' · '+esc(e.idEvento)+'</small><div class="detail"><span>Previsto <b>'+min(e.previstoMin)+'</b></span><span>Effettivo lordo <b>'+min(e.effettivoMin)+'</b></span><span>Scostamento <b>'+min(e.scostamentoMin)+'</b></span><span>Attesa lorda / servizio <b>'+min(e.misure.attesaLordaMin)+' / '+min(e.misure.servizioMin)+'</b></span></div></article>').join('')||'<p class="empty">Nessun evento da confrontare.</p>';
 $('notes').innerHTML=r.noteStoriche.map(n=>'<article class="card event"><h3>'+esc(n.cliente)+' · '+esc(n.sede)+'</h3><small>'+esc(n.data)+' · '+esc(n.categoria)+'</small><p>Totale riferito: <b>'+min(n.totaleConfermatoMin)+'</b> · non misurato</p></article>').join('')||'<p class="empty">Nessuna nota storica importata.</p>';
 $('warnings').textContent=r.warnings.slice(0,20).map(w=>w.idEvento+': '+w.motivo).join('\n')||'Nessuna anomalia di contesto segnalata.';
}
function download(name,content,type='text/csv'){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.href=u;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
async function read(id,limit=8*1024*1024){const f=$(id).files[0];if(!f)return '';if(f.size>limit)throw Error('File troppo grande');return await f.text();}
async function guarded(fn){$('error').textContent='';try{await fn();}catch(e){$('error').textContent=e.message;show(memoriaOperativa73({tipoDati:'osservati'}));}}
$('demo').onclick=()=>{show(memoriaOperativa73(demoMemoria73()));$('error').textContent='';};
$('reset').onclick=()=>{for(const id of ['f8','ctx','f12'])$(id).value='';show(memoriaOperativa73({tipoDati:'osservati'}));$('error').textContent='';};
$('import').onclick=()=>guarded(async()=>{const f=await read('f8'),c=await read('ctx',4*1024*1024),n=await read('f12',2*1024*1024);show(memoriaOperativa73({tipoDati:'osservati',righe:f?parseOsservazioni73CSV(f):[],contesti:c?parseContesti73CSV(c):[],note:n?parsePermanenze73CSV(n):[]}));});
$('template').onclick=()=>guarded(async()=>{const f=await read('f8');if(!f){download('LTS_contesti_73.csv',templateContesti73());return;}const a=auditOsservazioni73({tipoDati:'osservati',righe:parseOsservazioni73CSV(f)});if(a.report.invalidi)throw Error('Correggere prima le righe F8 in quarantena');download('LTS_contesti_73.csv',templateContesti73()+a.righe.map(r=>CAMPI_CONTESTO73.map(k=>r[k]??'').join(';')).join('\r\n')+'\r\n');});
$('f8template').onclick=()=>download('LTS_osservazioni_F8.csv','\uFEFF'+CAMPI73.join(';')+'\r\n');
$('f12template').onclick=()=>download('LTS_note_F12.csv','\uFEFF'+CAMPI_PERMANENZE73.join(';')+'\r\n');
$('export').onclick=()=>download('LTS_memoria_'+report.tipoDati+'.json',JSON.stringify(report,null,2),'application/json');
show(report);
