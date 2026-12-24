import test from 'node:test';
import assert from 'node:assert/strict';
import { dayIndex, rng, DEFAULTS, makeEnv, planTrips } from '../engine.js';
import { regolaEconomica72, calcolaEconomia72, creaValutatoreEconomia72, navetteDaPiano72, obiettiviModificabili72, fabbisogno72, raggiungibilita72 } from '../economia72.mjs';
import { proponiRotazioni } from '../rotazioni72.mjs';
const oggi='2027-01-11',data='2027-01-12', stamp='2027-01-11T09:00:00Z';
const meta={verificato:true,fonte:'titolare (sintetico)',rilevatoIl:stamp};
const S=(id='s',etc={})=>({id,cliente:' Uno ',tipo:'sgancio',operazione:'scarico',destinazione:'C',ritiro:'N',data,ora:'08:00',...etc});
const H=(id='h',etc={})=>({id,cliente:'UNO',tipo:'diretto',recupero:true,ritiro:'C',destinazione:'S',data,ora:'10:00',...etc});
const tariffa=(id,servizio,trasfertaCents,extraCents=0,extra={})=>({id,cliente:'UNO',sede:'C',servizio,trasfertaCents,extraCents,...meta,...extra});
const ts=[tariffa('ts','sgancio',3500,100),tariffa('th','aggancio',3500,200),tariffa('tn','navetta',null,0,{navettaCents:800})];
const rule=(modo,extra={})=>({id:'r',cliente:'UNO',sede:'C',servizio:'rotazione',modo,attribuzione:'sgancio',...meta,...extra});
const pair=(extra={})=>({sgancio:'s',aggancio:'h',stato:'da_programmare',autista:'D1',...extra});
const opts={trips:[S(),H()],assegnazioni:{s:'D1',h:'D1'},tariffe:ts,navette:[],oggi};
const calc=(extra={})=>calcolaEconomia72({...opts,...extra});
const get=(r,id)=>r.righe.find(x=>x.id===id);
const ro=(modo,extra={})=>calc({rotazioni:[pair()],regoleRotazione:[rule(modo)],...extra});
const nav=(viaggio,min,extra={})=>({autista:'D1',viaggio,data,minuto:dayIndex(data)*1440+min,...extra});
const deepFreeze=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.freeze(o);Object.values(o).forEach(deepFreeze);}return o;};

test('specificità cliente/sede/servizio, zero esplicito, date di validità',()=>{
  const key={cliente:' uno ',sede:'C',servizio:'SGANCIO',data};
  const broad=tariffa('b','*',900,0,{cliente:'*',sede:'*'}),exact=tariffa('a','sgancio',0,0);
  assert.equal(regolaEconomica72([broad,exact],key).regola.trasfertaCents,0);
  assert.equal(regolaEconomica72([broad,{...exact,dal:'2027-02-01'}],key).regola.id,'b');
  assert.equal(regolaEconomica72([broad,{...exact,dal:'2027-02-01',al:'2027-01-01'}],key).stato,'da_verificare');
});
test('parità di specificità in conflitto non sceglie una tariffa per ordine di inserimento',()=>{
  const a=tariffa('a','sgancio',100),b=tariffa('b','sgancio',200);
  const key={cliente:'UNO',sede:'C',servizio:'sgancio',data};assert.equal(regolaEconomica72([a,b],key).motivo,'REGOLA_IN_CONFLITTO');assert.deepEqual(regolaEconomica72([a,b],key),regolaEconomica72([b,a],key));
});
test('regola più specifica non verificata non ripiega su quella generica',()=>{
  const broad=tariffa('b','*',900,0,{cliente:'*',sede:'*'}),exact=tariffa('a','sgancio',100,0,{verificato:false});
  assert.equal(regolaEconomica72([broad,exact],{cliente:'UNO',sede:'C',servizio:'sgancio',data}).motivo,'REGOLA_NON_VERIFICATA');
});
test('regole e importi mancanti non diventano zero, anche con valore storico senza dettaglio',()=>{
  const r=calc({trips:[S('s',{valore:62}),H()],tariffe:ts.slice(1)});assert.equal(get(r,'s').nettoCents,null);assert.equal(r.programmatoCents,null);assert.equal(r.programmatoNotoCents,3700);
});
test('extra mancante e centesimi invalidi sono ignoti; zero è valido',()=>{
  const r=calc({tariffe:[tariffa('a','sgancio',1.25,0),tariffa('b','aggancio',0,null)]});assert.equal(r.programmatoCents,null);assert.equal(get(r,'h').trasfertaCents,0);assert.equal(get(r,'h').extraCents,null);
});
test('nessuna regola universale, una rotazione con regola ignota resta da verificare',()=>{
  const r=calc({rotazioni:[pair()]});assert.equal(r.programmatoCents,null);assert.ok(get(r,'s').avvisi.includes('REGOLA_ROTAZIONE_DA_VERIFICARE'));
});
test('tariffa singola per leg: totali esatti ed extra separati',()=>{
  const r=ro('singole');assert.equal(r.programmatoCents,7300);assert.equal(r.lordoTrasferteBozzeCents,7000);assert.equal(r.nettoTrasferteBozzeCents,7000);
});
test('stesso autista una trasferta, extra su entrambi i viaggi, niente duplicazione',()=>{
  const r=ro('unica_stesso_autista');assert.equal(r.programmatoCents,3800);assert.equal(get(r,'h').trasfertaCents,0);assert.equal(get(r,'h').extraCents,200);assert.equal(r.nettoTrasferteBozzeCents,3500);
});
test('autisti diversi possono avere due trasferte se la regola lo stabilisce',()=>{
  const r=ro('unica_stesso_autista',{assegnazioni:{s:'D1',h:'D2'},rotazioni:[pair({autista:undefined,...meta})]});assert.equal(r.programmatoCents,7300);
});
test('autisti diversi: unica trasferta attribuita secondo regola esplicita, senza spostare extra',()=>{
  const r=ro('unica_anche_autisti_diversi',{assegnazioni:{s:'D1',h:'D2'},rotazioni:[pair({autista:undefined,...meta})],regoleRotazione:[rule('unica_anche_autisti_diversi',{attribuzione:'aggancio'})]});
  assert.equal(r.programmatoCents,3800);assert.equal(get(r,'s').nettoCents,100);assert.equal(get(r,'h').nettoCents,3700);
});
test('abbinamento tra autisti diversi senza conferma del collegamento: non ridurre',()=>{
  const r=ro('unica_anche_autisti_diversi',{assegnazioni:{s:'D1',h:'D2'},rotazioni:[pair({autista:undefined})]});assert.equal(r.programmatoCents,null);assert.ok(get(r,'s').avvisi.includes('ABBINAMENTO_ROTAZIONE_DA_VERIFICARE'));
});
test('importi diversi: nessun importo scelto automaticamente, importo unico esplicito ammesso',()=>{
  const tariffe=[ts[0],{...ts[1],trasfertaCents:5500}];
  const a=ro('unica_stesso_autista',{tariffe});assert.equal(a.programmatoCents,null);
  const b=ro('unica_stesso_autista',{tariffe,regoleRotazione:[rule('unica_stesso_autista',{importoUnicoCents:4200})]});assert.equal(b.programmatoCents,4500);
});
test('manca una tariffa: non si dichiara una trasferta unica economicamente verificata',()=>assert.equal(ro('unica_stesso_autista',{tariffe:[ts[0]]}).programmatoCents,null));
test('numero non comunicato: niente sconto presunto, non conta come rotazione reale',()=>{
  const r=ro('unica_stesso_autista',{rotazioni:[pair({stato:'in_attesa_cliente'})]});assert.equal(r.programmatoCents,null);assert.ok(get(r,'s').avvisi.includes('ROTAZIONE_IN_ATTESA_CLIENTE'));
});
for(const [name,trips]of [['sede diversa',[S(),H('h',{ritiro:'D'})]],['cliente diverso',[S(),H('h',{cliente:'ALTRO'})]],['giorno diverso',[S(),H('h',{data:'2027-01-13'})]],['ordine errato',[S(),H('h',{ora:'07:00'})]],['già Drop & Hook',[S('s',{dh:true}),H()]]])test('rotazione rifiutata: '+name,()=>assert.throws(()=>ro('unica_stesso_autista',{trips}),/non coerente/));
test('rotazioni duplicate o ID viaggi duplicati rifiutati, ricalcoli idempotenti',()=>{
  assert.throws(()=>ro('singole',{rotazioni:[pair(),pair()]}),/duplicata/);assert.throws(()=>calc({trips:[S('s'),H('s')]}),/duplicato/);assert.deepEqual(ro('unica_stesso_autista'),ro('unica_stesso_autista'));
});
test('approvato e maturato non vengono ritariffati, nessun trasferimento automatico',()=>{
  const a=S('s',{approvato:true,autista:'D1',valore:80.25}),b=H('h',{esec:'completato',autista:'D1',valore:35});
  const x=calc({trips:[a,b],tariffe:[]});assert.equal(get(x,'s').nettoCents,8025);assert.equal(get(x,'h').nettoCents,3500);assert.equal(x.programmatoCents,8025);
  assert.throws(()=>calc({trips:[a,b],assegnazioni:{s:'D2',h:'D1'}}),/congelata incoerente/);
});
test('revoca di tariffa storica: non ricostruire valore oscurato, non inventare autista',()=>{
  const r=calc({trips:[S('s',{approvato:true,autista:'D1',valore:null}),H('h',{esec:'completato',valore:70})]});assert.equal(get(r,'s').nettoCents,null);assert.equal(get(r,'h'),undefined);assert.equal(r.anomalie.length,1);
});
test('un viaggio congelato nella coppia non cambia compenso: il restante è da verificare',()=>{
  const r=ro('unica_stesso_autista',{trips:[S('s',{approvato:true,autista:'D1',valore:51}),H()]});assert.equal(get(r,'s').nettoCents,5100);assert.equal(get(r,'h').trasfertaCents,null);assert.equal(r.programmatoCents,null);
});
test('navetta una volta per giorno, separata dalla trasferta e extra, anche se duplicata',()=>{
  const r=ro('unica_stesso_autista',{navette:[nav('h',550),nav('s',400),nav('s',400)]});assert.equal(r.programmatoCents,4600);assert.equal(get(r,'s').navettaCents,800);assert.equal(get(r,'h').navettaCents,0);
});
test('navetta due autisti, stesso giorno: un compenso per ciascuno',()=>{
  const r=calc({assegnazioni:{s:'D1',h:'D2'},navette:[nav('s',400),nav('h',550,{autista:'D2'})]});assert.equal(r.programmatoCents,8900);
});
test('navetta già contabilizzata: nessun secondo pagamento',()=>{
  const r=calc({navette:[nav('s',400),nav('h',550)],statoNavetta:[{autista:'D1',data,stato:'contabilizzata',...meta}]});assert.equal(r.programmatoCents,7300);
});
test('navetta oggi, stato storico ignoto: costo non inventato; esplicito nessuna permette una',()=>{
  const navette=[nav('s',400)];const r=calc({oggi:data,navette});assert.equal(r.programmatoCents,null);assert.ok(get(r,'s').avvisi.includes('NAVETTA_DA_VERIFICARE'));
  assert.equal(calc({oggi:data,navette,statoNavetta:[{autista:'D1',data,stato:'nessuna',...meta}]}).programmatoCents,8100);
});
test('navetta prima di un viaggio congelato richiede verifica, non duplicare',()=>{
  const r=calc({trips:[S('s',{approvato:true,autista:'D1',valore:45}),H()],navette:[nav('s',400),nav('h',550)]});assert.equal(get(r,'s').nettoCents,4500);assert.equal(get(r,'h').navettaCents,null);
});
test('navetta con importo mancante, conflitto orario o evento incoerente',()=>{
  assert.equal(calc({navette:[nav('s',400)],tariffe:ts.slice(0,2)}).programmatoCents,null);
  assert.equal(calc({navette:[nav('s',400),nav('h',400)]}).programmatoCents,null);
  assert.throws(()=>calc({navette:[nav('s',400,{autista:'D3'})]}),/incoerente/);
});
test('navette su giorni differenti per stessa riga sommate senza sovrascrittura',()=>{
  const d2='2027-01-13',r=calc({navette:[nav('s',400),nav('s',400,{data:d2,minuto:dayIndex(d2)*1440+400})]});assert.equal(get(r,'s').navettaCents,1600);assert.equal(get(r,'s').navetteGiorni.length,2);
});
test('nessuna riscrittura dell’input o delle tariffe: importi storici protetti anche con obiettivo nuovo',()=>{
  const x=deepFreeze({...opts,navette:[nav('s',400)],rotazioni:[pair()],regoleRotazione:[rule('unica_stesso_autista')]});const before=JSON.stringify(x);calcolaEconomia72(x);assert.equal(JSON.stringify(x),before);
});
test('obiettivi liberi e non obbligatori, zero valido, disattivabili senza default',()=>{
  const base=deepFreeze({mensileCents:98000,ferialeCents:3500});assert.deepEqual(obiettiviModificabili72(base,{mensileCents:125000,ferialeCents:null}),{mensileCents:125000,ferialeCents:null});assert.deepEqual(obiettiviModificabili72(),{mensileCents:null,ferialeCents:null});assert.throws(()=>obiettiviModificabili72(base,{mensileCents:-1}),/non valido/);assert.equal(base.mensileCents,98000);
});
const driver={id:'D1',indisponibile:['2027-01-14']};
const archive={autista:'D1',mese:'2027-01',totaleCents:20000,finoAl:'2027-01-10',giorniLavorati:['2027-01-04','2027-01-05','2027-01-09'],parziale:false,tariffeMancanti:0,...meta,fonte:'registro'};
const calendar=['2027-01-12','2027-01-13','2027-01-14','2027-01-15','2027-01-16','2027-01-17','2027-01-18'];
const availability=calendar.map(data=>({autista:'D1',data,stato:'disponibile',...meta}));
const F=(extra={})=>fabbisogno72({driver,oggi,obiettivi:{mensileCents:50000,ferialeCents:2000},storico:archive,righe:ro('unica_stesso_autista').righe,calendario:calendar,calendarioCompleto:true,festivi:['2027-01-18'],disponibilita:availability,...extra});
test('residuo ricalcolato da maturato verificato e netto programmato: solo giorni utili, nessuna quota sabati',()=>{
  const f=F();assert.equal(f.maturatoCents,20000);assert.equal(f.programmatoCents,3800);assert.equal(f.residuoCents,26200);assert.equal(f.giorniResidui.utiliCerti,3);assert.deepEqual(f.giorniResidui.assenze,['2027-01-14']);assert.equal(f.necessarioGiornoCertoCents,8734);assert.deepEqual(f.sabatiLavorati,['2027-01-09']);assert.equal(f.mediaGiornalieraCents,6667);assert.equal(f.vincolante,false);
});
test('assenza completa non entra nei giorni utili; disponibilità ignota solo potenziale',()=>{
  const f=F({disponibilita:[]});assert.equal(f.giorniResidui.utiliCerti,0);assert.equal(f.giorniResidui.utiliPotenziali,3);assert.equal(f.necessarioGiornoCertoCents,null);assert.equal(f.necessarioGiornoPotenzialeCents,8734);
});
test('calendario incompleto non prova assenza di giorni, nessun fabbisogno inventato',()=>{
  const f=F({calendario:[],calendarioCompleto:false});assert.equal(f.nessunaGiornata,false);assert.equal(f.necessarioGiornoPotenzialeCents,null);assert.ok(f.avvisi.includes('CALENDARIO_DA_VERIFICARE'));
});
test('obiettivo cambiato ricalcola solo residuo, archivio e piano uguali',()=>{
  const a=F(),b=F({obiettivi:{mensileCents:10000}});assert.equal(b.residuoCents,0);assert.equal(a.maturatoCents,b.maturatoCents);assert.equal(a.programmatoCents,b.programmatoCents);assert.equal(b.necessarioGiornoPotenzialeCents,0);
});
test('sorgente manuale e archivio parziale distinti da maturato verificato',()=>{
  const a=F({storico:{...archive,fonte:'manuale'}});assert.equal(a.maturatoCents,null);assert.equal(a.maturatoDichiaratoCents,20000);assert.equal(a.residuoCents,null);
  assert.equal(F({storico:{...archive,parziale:true}}).residuoCents,null);assert.equal(F({storico:{...archive,tariffeMancanti:1}}).residuoCents,null);
});
test('giorni lavorati distinti, assenza non penalizza e importi conclusi locali non si sommano di nuovo',()=>{
  const finished=calc({trips:[S('s',{esec:'completato',autista:'D1',valore:90,data:'2027-01-05'})]}).righe;
  const f=F({righe:finished,storico:{...archive,giorniLavorati:[...archive.giorniLavorati,'2027-01-05']}});assert.equal(f.maturatoCents,20000);assert.equal(f.mediaGiornalieraCents,6667);assert.equal(f.programmatoCents,0);
});
test('viaggio non concluso in giorno già coperto dall’archivio: netto futuro da verificare',()=>{
  const r=calc({trips:[S('s',{data:'2027-01-08'})]}).righe;const f=F({righe:r});assert.equal(f.programmatoCents,null);assert.equal(f.residuoCents,null);assert.ok(f.avvisi.includes('SOVRAPPOSIZIONE_ARCHIVIO_DA_VERIFICARE'));
});
test('sabato effettivo programmato: compenso da tariffa, non quota arbitraria',()=>{
  const r=calc({trips:[S('s',{data:'2027-01-16'})]}).righe;const f=F({righe:r});assert.deepEqual(f.sabatiProgrammati,['2027-01-16']);assert.equal(f.sabatiProgrammatoCents,3600);assert.equal(f.giorniResidui.giorni.some(g=>g.data==='2027-01-16'),false);
});
test('navetta partita mese precedente: non spostare il compenso nel mese dell’appuntamento',()=>{
  const feb='2027-02-01',jan='2027-01-31';const r=calc({trips:[S('s',{data:feb})],navette:[nav('s',1400,{data:jan,minuto:dayIndex(jan)*1440+1400})]}).righe;
  const f=F({oggi:feb,righe:r,storico:{...archive,mese:'2027-02',finoAl:jan,totaleCents:0,giorniLavorati:[]}});assert.equal(f.programmatoCents,3600);assert.equal(f.maturatoCents,0);
});
const offer=(id,max,comp,extra={})=>({id,massimoCents:max,compatibili:comp,compatibilitaCompleta:true,limiteSuperiore:true,...meta,...extra});
test('impossibile per volume solo con limite superiore completo e verificato',()=>{
  const fabbisogni=[{autista:'D1',residuoCents:300},{autista:'D2',residuoCents:400}],offerte=[offer('a',500,['D1','D2'])];
  const a=raggiungibilita72({fabbisogni,offerte,completo:true});assert.equal(a.stato,'impossibile_per_volume');assert.equal(a.scopertoCents,200);assert.equal(a.vincolante,false);
  assert.equal(raggiungibilita72({fabbisogni,offerte}).stato,'da_verificare');assert.equal(raggiungibilita72({fabbisogni,offerte:[{...offerte[0],massimoCents:null}],completo:true}).stato,'da_verificare');
});
test('volume totale sufficiente ma incompatibilità nota rende un singolo obiettivo impossibile',()=>{
  const f=[{autista:'D1',residuoCents:300},{autista:'D2',residuoCents:400}];const r=raggiungibilita72({fabbisogni:f,offerte:[offer('a',900,['D1']),offer('b',200,['D2'])],completo:true});assert.equal(r.stato,'non_dimostrato');assert.equal(r.autisti[1].stato,'impossibile_per_autista');assert.equal(r.autisti[1].residuoRaggiungibileCents,200);assert.equal(r.autisti[1].scopertoCents,200);
});
test('compatibilità sconosciuta non esclude e non dimostra impossibilità',()=>{
  const r=raggiungibilita72({fabbisogni:[{autista:'D2',residuoCents:200}],offerte:[offer('a',300,['D1'],{compatibilitaCompleta:false})],completo:true});assert.equal(r.autisti[0].stato,'non_dimostrato');
});
// Oracolo indipendente: tutte le assegnazioni (fino a 4 autisti, 8 viaggi),
// nessuna falsa dichiarazione di impossibilità sul limite superiore.
for(let batch=0;batch<10;batch++)test('oracolo raggiungibilità: 50 casi '+batch,()=>{
  const r=rng(90+batch),D=['A','B','C','D'];
  for(let n=0;n<50;n++){
    const N=4+Math.floor(r()*5),F=D.map(autista=>({autista,residuoCents:Math.floor(r()*180)})),O=Array.from({length:N},(_,i)=>offer('o'+i,Math.floor(r()*150),D.filter(()=>r()<.65)));
    const result=raggiungibilita72({fabbisogni:F,offerte:O,completo:true});let all=false;const any=new Set();
    const go=(i,counts)=>{if(i===O.length){let ok=true;for(const f of F){if(counts[f.autista]>=f.residuoCents)any.add(f.autista);else ok=false;}if(ok)all=true;return;}go(i+1,counts);for(const d of O[i].compatibili){counts[d]+=O[i].massimoCents;go(i+1,counts);counts[d]-=O[i].massimoCents;}};
    go(0,{A:0,B:0,C:0,D:0});if(result.stato==='impossibile_per_volume')assert.equal(all,false);for(const x of result.autisti)if(x.stato==='impossibile_per_autista')assert.equal(any.has(x.autista),false);
  }
});
test('connessione ai moduli isolati Fasi 1-2: piano del motore, abbinamento e calcolo senza modificare il piano',()=>{
  const env=makeEnv(['B','N','C','S'].map(id=>({id,nome:id,tipo:id==='C'?'cliente':id==='B'?'deposito':'porto',orari:{'*':[[0,1440]]}})),Object.fromEntries(['B','N','C','S'].map(a=>[a,Object.fromEntries(['B','N','C','S'].map(b=>[b,a===b?0:20]))])));
  const D=[{id:'D1',base:'B',formati:['40'],compagnie:['MSC'],semirimorchio:false},{id:'D2',base:'B',formati:['40'],compagnie:['MSC'],semirimorchio:false}];
  const trips=[S('s',{compagnia:'MSC',formato:'40'}),H('h',{compagnia:'MSC',formato:'40',riconsegna:'S',operazione:'scarico'})];
  const cfg={...DEFAULTS,portService:0},p=deepFreeze(planTrips(trips,D,env,cfg)),r=proponiRotazioni(p,{env,cfg,statoNumero:{h:'comunicato'}});assert.equal(r.rotazioni.length,1);
  const e=calc({trips,assegnazioni:r.assegnazioni,rotazioni:r.rotazioni,regoleRotazione:[rule('unica_stesso_autista')],navette:navetteDaPiano72(p)});assert.equal(e.programmatoCents,3800);
});
test('archivio non recente conserva maturato alla data, senza dichiarare residuo esatto',()=>{
  const f=F({storico:{...archive,finoAl:'2027-01-09'}});assert.equal(f.maturatoCents,20000);assert.equal(f.maturatoAl,'2027-01-09');assert.equal(f.residuoCents,null);assert.ok(f.avvisi.includes('ARCHIVIO_NON_AGGIORNATO'));
});
test('maturato parziale, dichiarato e verificato restano separati; righe duplicate rifiutate',()=>{
  const f=F({storico:{...archive,parziale:true}});assert.equal(f.maturatoCents,null);assert.equal(f.maturatoParzialeCents,20000);assert.equal(f.maturatoDichiaratoCents,null);
  const righe=calc().righe;assert.throws(()=>F({righe:[...righe,...righe]}),/duplicato/);assert.equal(F({anomalie:[{id:'x',codice:'COMPENSO_CONGELATO_SENZA_AUTISTA'}]}).residuoCents,null);
});
test('oracolo somme per 500 gruppi: navetta giornaliera unica, centesimi esatti, ripetizioni idempotenti',()=>{
  const random=rng(870);
  for(let i=0;i<500;i++){
    const amount=Math.floor(random()*10000),extra1=Math.floor(random()*1000),extra2=Math.floor(random()*1000),nrate=Math.floor(random()*1000),same=random()<.5;
    const modo=['singole','unica_stesso_autista','unica_anche_autisti_diversi'][Math.floor(random()*3)];
    const tariffe=[tariffa('a','sgancio',amount,extra1),tariffa('b','aggancio',amount,extra2),tariffa('n','navetta',null,0,{navettaCents:nrate})];
    const assegnazioni={s:'D1',h:same?'D1':'D2'},p=same?pair():pair({autista:undefined,...meta}),navette=[nav('s',400),nav('h',550,{autista:assegnazioni.h}),nav('s',400)];
    const arg={...opts,assegnazioni,tariffe,rotazioni:[p],regoleRotazione:[rule(modo)],navette};const a=calcolaEconomia72(arg),b=calcolaEconomia72({...arg,trips:[...arg.trips].reverse(),navette:[...navette].reverse(),tariffe:[...tariffe].reverse()});
    const trasferte=modo==='singole'||(modo==='unica_stesso_autista'&&!same)?2:1,expected=trasferte*amount+extra1+extra2+(same?1:2)*nrate;
    assert.equal(a.programmatoCents,expected);assert.equal(a.nettoTrasferteBozzeCents,trasferte*amount);assert.deepEqual(a,b);
  }
});
test('eventi navetta non disponibili: non presumerne assenza; sito tariffario speciale non indovinato',()=>{
  const r=calc({navette:null});assert.equal(r.programmatoCents,null);assert.ok(get(r,'s').avvisi.includes('NAVETTE_NON_VERIFICATE'));
  assert.equal(get(calc({trips:[S('s',{mag64:{tipo:'recupero'}})]}),'s').trasfertaCents,null);
});
test('obiettivo feriale informativo confrontato col programmato; sabato solo tariffa reale',()=>{
  const r=calc({trips:[S('s'),H('h',{data:'2027-01-16'})]}).righe;const f=F({righe:r});
  assert.deepEqual(f.giornaliere,[{data:'2027-01-12',programmatoCents:3600,obiettivoCents:2000,scostamentoCents:1600},{data:'2027-01-16',programmatoCents:3700,obiettivoCents:null,scostamentoCents:null}]);
});
test('regola rotazione per servizio specifico, senza ereditare quella generica',()=>{
  const r=ro('singole',{rotazioni:[pair({servizioTariffario:'rotazione_prior'})],regoleRotazione:[rule('singole'),{...rule('unica_stesso_autista'),id:'speciale',servizio:'rotazione_prior'}]});assert.equal(r.programmatoCents,3800);
  assert.equal(ro('singole',{rotazioni:[pair({servizioTariffario:'ignoto'})]}).programmatoCents,null);
});
test('legame cliente con un solo viaggio assegnato: nessuna attribuzione unica inventata',()=>{
 const r=calc({assegnazioni:{s:'D1'},rotazioni:[pair({autista:undefined,legameEconomico:true,coerente:false,stato:'da_verificare',...meta})],regoleRotazione:[rule('unica_anche_autisti_diversi')]});assert.equal(r.programmatoCents,null);assert.ok(get(r,'s').avvisi.includes('LEGAME_ECONOMICO_DA_VERIFICARE'));assert.equal(get(r,'s').extraCents,100);
});
test('legame non coerente con due leg non riduce né inventa trasferte',()=>{
 const r=calc({rotazioni:[pair({autista:undefined,legameEconomico:true,coerente:false,stato:'da_verificare',...meta})],regoleRotazione:[rule('unica_stesso_autista')]});assert.equal(r.programmatoCents,null);assert.equal(get(r,'h').trasfertaCents,null);assert.equal(get(r,'s').extraCents,100);
});


test('5.3: memoizzazione esatta su regole mancanti, conflitti, jolly, giorni e navette',()=>{
  const inputs=[ts,[...ts,tariffa('conflict','sgancio',4200)],[...ts,tariffa('wild','*',900,0,{cliente:'*',sede:'*'}),tariffa('invalid','aggancio',3500,0,{dal:'2027-02-01',al:'2027-01-01'})],[...ts.slice(1)]];
  for(const rates of inputs)for(const mode of ['singole','unica_stesso_autista','unica_anche_autisti_diversi']){
    const rules=[rule(mode)],memo=creaValutatoreEconomia72(rates,rules);deepFreeze(rates);deepFreeze(rules);
    for(const plan of [{...opts,navette:[nav('s',400),nav('h',600)]},{...opts,rotazioni:[pair()]},{...opts,assegnazioni:{s:'D2',h:'D1'}},{...opts,trips:[S('s',{cliente:'Altro'}),H()]},{...opts,trips:[S('s',{approvato:true,autista:'D1',valore:34}),H()]}]){
      assert.deepEqual(memo(plan),calcolaEconomia72({...plan,tariffe:rates,regoleRotazione:rules}));
      assert.deepEqual(memo(plan),calcolaEconomia72({...plan,tariffe:rates,regoleRotazione:rules}));
    }
  }
});
