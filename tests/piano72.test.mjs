import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, makeEnv, evaluate, normalizeTrip, planTrips, dayIndex, rng } from '../engine.js';
import { creaBase71, piano72 } from '../piano72.mjs';
import { piano72 as piano72Fase56 } from '../piano72-fase56.mjs';
import { creaBase72 } from '../base72-54.mjs';
import { planTrips55, statistichePlan55 } from '../plan-base72-55.mjs';
import { verify } from './verify.mjs';
const oggi='2027-01-11',data='2027-01-12', stamp='2027-01-11T09:00:00Z';
const meta={verificato:true,fonte:'titolare sintetico',rilevatoIl:stamp};
const cfg={...DEFAULTS,portService:0};
const ids=['B','N','S','C','C2'];
const env=makeEnv(ids.map(id=>({id,nome:id,tipo:id.startsWith('C')?'cliente':id==='B'?'deposito':'porto',orari:{'*':[[0,1440]]}})),Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,a===b?0:20]))])));
const ds=(n=3)=>Array.from({length:n},(_,i)=>({id:'D'+(i+1),nome:'Autista sintetico '+i,base:'B',formati:['40'],compagnie:['MSC'],semirimorchio:false}));
const drivers=ds();
const S=(id='s',etc={})=>({id,cliente:'UNO',tipo:'sgancio',operazione:'scarico',destinazione:'C',ritiro:'N',data,ora:'08:00',compagnia:'MSC',formato:'40',valore:35,...etc});
const H=(id='h',etc={})=>({id,cliente:'UNO',tipo:'diretto',recupero:true,ritiro:'C',destinazione:'S',riconsegna:'S',data,ora:'10:00',compagnia:'MSC',formato:'40',operazione:'scarico',valore:35,...etc});
const T=(id,ora,alt={})=>S(id,{tipo:'diretto',riconsegna:'N',ora,...alt});
const rate=(id,servizio,trasfertaCents,extra={})=>({id,cliente:'UNO',sede:'C',servizio,trasfertaCents,extraCents:0,...meta,...extra});
const tariffa=[rate('s','sgancio',3500),rate('h','aggancio',3500),rate('t','diretto',3500),rate('n','navetta',null,{navettaCents:800})];
const rule=(modo='singole')=>({id:'r',cliente:'UNO',sede:'C',servizio:'rotazione',modo,attribuzione:'sgancio',...meta});
const base=(trips,asg,d=drivers)=>({cfg,byDriver:d.map(driver=>{const ts=trips.filter(t=>asg[t.id]===driver.id).map(normalizeTrip).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));return {driver,trips:ts,ev:evaluate(driver,ts,env,cfg)};}),unassigned:trips.filter(t=>!asg[t.id]).map(t=>({id:t.id,code:'CAPACITA',reason:'non assegnato'}))});
const input=(trips=[S(),H()],asg={s:'D1',h:'D2'},extra={})=>({trips,drivers,env,cfg,oggi,pianoBase:base(trips,asg,extra.drivers??drivers),statoNumero:{h:'comunicato'},economia:{tariffe:tariffa,regoleRotazione:[rule()]},...extra});
const validate=(o,ts)=>{assert.equal(o.ok,true,o.motivo+": "+o.dettaglio);assert.equal(o.piano.kpi.assigned+o.piano.kpi.unassigned,ts.length);assert.deepEqual(verify(o.piano,ts,env),[]);assert.equal(new Set([...Object.keys(o.assegnazioni),...o.piano.unassigned.map(u=>u.id)]).size,ts.length);};
const deepFreeze=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.freeze(o);Object.values(o).forEach(deepFreeze);}return o;};

test('orchestrazione con baseline del percorso Suggerisci V7.1, senza modifiche',()=>{
  const ts=[S(),H()];const p=creaBase71({trips:ts,drivers,env,cfg,oggi});const r=piano72(input(ts,{}, {pianoBase:p}));validate(r,ts);assert.equal(r.bozza,true);assert.equal(r.daVerificare,true);
});
test('base legacy con autista assente viene rigenerata, non restituita come fallback valido',()=>{
  const ts=[S(),H()],a=drivers.map(d=>d.id==='D1'?{...d,indisponibile:[data]}:d);
  const r=piano72(input(ts,{s:'D1',h:'D2'},{drivers:a,pianoBase:base(ts,{s:'D1',h:'D2'}),maxTentativi:0}));validate(r,ts);assert.equal(r.baseRiparata,true);assert.notEqual(r.assegnazioni.s,'D1');assert.equal(r.piano.kpi.assigned,2);
});
test('partenza reale prima della finestra non passa; riassegna richiesta su altro autista',()=>{
  const ts=[S()],r=piano72(input(ts,{s:'D1'},{disponibilita:[{autista:'D1',data,stato:'parziale',finestre:[['08:00','12:00']],...meta}],maxTentativi:0}));validate(r,ts);assert.equal(r.baseRiparata,true);assert.notEqual(r.assegnazioni.s,'D1');
});
test('nessun autista disponibile: richieste tutte non assegnate, nessuna perdita',()=>{
  const ts=[S(),H()],a=drivers.map(d=>({...d,indisponibile:[data]}));const r=piano72(input(ts,{s:'D1',h:'D2'},{drivers:a,pianoBase:base(ts,{s:'D1',h:'D2'}),maxTentativi:0}));validate(r,ts);assert.equal(r.piano.kpi.unassigned,2);assert.equal(r.piano.kpi.assigned,0);
});
test('assenza verificata di autista approvato: NO-GO, mai blocco spostato o base invalida',()=>{
  const ts=[S('s',{approvato:true,autista:'D1',valore:35})];const a=drivers.map(d=>d.id==='D1'?{...d,indisponibile:[data]}:d);
  const r=piano72(input(ts,{s:'D1'},{drivers:a,pianoBase:base(ts,{s:'D1'})}));assert.equal(r.ok,false);assert.equal(r.piano,null);assert.equal(r.motivo,'BASE_CON_BLOCCHI_NON_CONVALIDABILI');
});
test('orario e autista approvati invariati, persino se tentativo di miglioramento possibile',()=>{
  const ts=[S('s',{approvato:true,autista:'D1',valore:35}),H()];const arg=input(ts,{s:'D1',h:'D2'}),p=arg.pianoBase.byDriver[0].ev.per[0];const r=piano72(arg);validate(r,ts);assert.equal(r.assegnazioni.s,'D1');const q=r.piano.byDriver[0].ev.per.find(x=>x.id==='s');assert.deepEqual([q.begin,q.end],[p.begin,p.end]);
});
test('blocco senza orario o non assegnato non genera nuova proposta',()=>{
  const ts=[S('s',{approvato:true,autista:'D1',valore:35})];const p=base(ts,{s:'D1'});p.byDriver[0].ev.per=[];assert.equal(piano72(input(ts,{s:'D1'},{pianoBase:p})).motivo,'ORARIO_BLOCCATO_NON_VERIFICABILE');
  assert.equal(piano72(input(ts,{})).motivo,'BLOCCO_NON_ASSEGNATO');
});
test('storico completato escluso dal motore, occupazione verificata limita i turni futuri',()=>{
  const finished=S('done',{autista:'D1',esec:'completato',tsIn:Date.parse('2027-01-12T06:30:00Z'),tsFine:Date.parse('2027-01-12T07:30:00Z')});
  const planned=S(),ts=[finished,planned];const r=piano72(input(ts,{s:'D1'},{pianoBase:base([planned],{s:'D1'}),osservatoIl:'2027-01-12T08:00:00Z',maxTentativi:0}));validate(r,[planned]);assert.equal(r.nonRiprogrammati[0].id,'done');assert.notEqual(r.assegnazioni.s,'D1');
});
test('base incoerente con duplicati o richieste mancanti rifiutata',()=>{
  const ts=[S(),H()],p=base(ts,{s:'D1',h:'D2'});p.unassigned.push({id:'s',code:'x',reason:'x'});assert.equal(piano72(input(ts,{}, {pianoBase:p})).motivo,'BASE_INCOERENTE');
  assert.throws(()=>piano72(input([S('s'),H('s')],{})),/duplicato/);
});
test('timeout zero restituisce la base convalidata, inalterata',()=>{
  const ts=[S(),H()];const arg=input(ts);const before=JSON.stringify(arg.pianoBase);const r=piano72({...arg,tempoMs:0});validate(r,ts);assert.equal(r.motivo,'LIMITE_RICERCA');assert.equal(r.tempoEsaurito,true);assert.deepEqual(r.assegnazioni,r.base.assegnazioni);assert.equal(JSON.stringify(arg.pianoBase),before);
});
test('limite tentativi effettivo, nessuna perdita anche se ricerca interrotta',()=>{
  const ts=[S(),H()],r=piano72(input(ts,{s:'D1',h:'D2'},{maxTentativi:1}));validate(r,ts);assert.ok(r.tentativi<=1);assert.equal(r.tempoEsaurito,true);
});
test('netto ignoto: non applica compenso inventato né un miglioramento economico fittizio',()=>{
  const ts=[S(),H()],r=piano72(input(ts,{s:'D1',h:'D2'},{economia:{},maxVuotoAggiuntivoMin:100}));validate(r,ts);assert.equal(r.metriche.nettoCents,null);assert.deepEqual(r.assegnazioni,r.base.assegnazioni);
});
test('una trasferta legittima riduce netto: evidenzia alternativa, non la sceglie in silenzio',()=>{
  const ts=[S(),H()],r=piano72(input(ts,{s:'D1',h:'D2'},{economia:{tariffe:tariffa,regoleRotazione:[rule('unica_stesso_autista')]}}));validate(r,ts);assert.equal(r.base.metriche.nettoCents,7000);assert.equal(r.metriche.nettoCents,7000);assert.ok(r.alternativaDaValutare);assert.equal(r.alternativaDaValutare.motivo,'NETTO_INFERIORE');assert.equal(r.alternativaDaValutare.metriche.nettoCents,3500);
});
test('coppia già consecutiva nel piano legacy è valorizzata una volta anche nel baseline',()=>{
  const ts=[S(),H()],r=piano72(input(ts,{s:'D1',h:'D1'},{economia:{tariffe:tariffa,regoleRotazione:[rule('unica_stesso_autista')]},maxTentativi:0}));validate(r,ts);assert.equal(r.base.metriche.nettoCents,3500);assert.equal(r.rotazioni.length,1);
});
test('abbinamento a blocco e compensi: piano equo già con coppie sbilanciate, una nuova rotazione migliora senza peggiorare netto',()=>{
  const ts=[S('s1'),H('h1'),S('s2',{ora:'13:00'}),H('h2',{ora:'15:00'})];
  const a=ds(2),r=piano72(input(ts,{s1:'D1',h1:'D2',s2:'D1',h2:'D1'},{drivers:a,statoNumero:{h1:'comunicato',h2:'comunicato'},maxTentativi:80}));
  validate(r,ts);assert.equal(r.metriche.nettoCents,14000);assert.equal(r.base.metriche.rotazioniProposte,1);assert.equal(r.metriche.rotazioniProposte,2);assert.equal(r.metriche.dispersioneCents,0);for(const q of r.rotazioni)assert.equal(r.assegnazioni[q.sgancio],r.assegnazioni[q.aggancio]);
});
test('riequilibrio su netto effettivo: autista pieno cede unità senza perdere richieste',()=>{
  const ts=[T('a','07:00'),T('b','10:00'),T('c','13:00'),T('d','16:00')];const a=ds(2),asg={a:'D1',b:'D1',c:'D1',d:'D1'};
  const r=piano72(input(ts,asg,{drivers:a,pianoBase:base(ts,asg,a),maxVuotoAggiuntivoMin:100,maxTentativi:80}));validate(r,ts);assert.ok(r.metriche.dispersioneCents<r.base.metriche.dispersioneCents);assert.equal(r.metriche.nettoCents,r.base.metriche.nettoCents);assert.ok(Object.values(r.assegnazioni).includes('D2'));
});
test('rotazione in attesa cliente non conteggiata come effettiva',()=>{
  const ts=[S(),H()],r=piano72(input(ts,{s:'D1',h:'D1'},{statoNumero:{},maxTentativi:0}));validate(r,ts);assert.equal(r.metriche.rotazioniProposte,0);assert.equal(r.metriche.rotazioniInAttesa,1);
});
test('assenza non peggiora dispersione: autista assente non incluso nel denominatore',()=>{
  const ts=[S(),H()],a=drivers.map(d=>d.id==='D3'?{...d,indisponibile:[data]}:d);const r=piano72(input(ts,{s:'D1',h:'D2'},{drivers:a,maxTentativi:0}));validate(r,ts);assert.equal(r.metriche.autistiConGiorniPotenziali,2);assert.equal(r.metriche.dispersioneCents,0);
});
test('tutto puro: piano, autisti, tariffe e storico restano identici',()=>{
  const arg=input();const before=JSON.stringify({trips:arg.trips,drivers:arg.drivers,economia:arg.economia,pianoBase:arg.pianoBase});deepFreeze(arg);piano72(arg);assert.equal(JSON.stringify({trips:arg.trips,drivers:arg.drivers,economia:arg.economia,pianoBase:arg.pianoBase}),before);
});
test('25 autisti, richieste sintetiche, convalida indipendente e confronto senza perdite',()=>{
  const a=ds(25),ts=Array.from({length:10},(_,i)=>[S('s'+i),H('h'+i)]).flat(),n=Object.fromEntries(ts.filter(t=>t.recupero).map(t=>[t.id,'comunicato']));
  const p=planTrips(ts,a,env,cfg),r=piano72(input(ts,{}, {drivers:a,pianoBase:p,statoNumero:n,maxTentativi:30,tempoMs:1500}));validate(r,ts);assert.equal(r.piano.kpi.assigned,20);assert.ok(r.metriche.nettoCents>=r.base.metriche.nettoCents);assert.ok(r.tentativi<=30);
});
test('hard gate V7.1 di sede rimossa e booking impedisce reinserimento anche con capacità libera',()=>{
  const ts=[S('s'),H('h')],p=base(ts,{});p.unassigned[0].code='SEDE_RIMOSSA';p.unassigned[0].reason='Sede non attiva';p.unassigned[1].code='BOOKING_NON_ACCETTATO';p.unassigned[1].reason='Booking non accettato';
  const r=piano72(input(ts,{}, {pianoBase:p,maxTentativi:30,maxVuotoAggiuntivoMin:100}));validate(r,ts);assert.equal(r.piano.kpi.assigned,0);assert.deepEqual(r.piano.unassigned.map(u=>u.code).sort(),['BOOKING_NON_ACCETTATO','SEDE_RIMOSSA']);
});
test('gate operativo esplicito applicato anche alla rigenerazione della base',()=>{
  const ts=[S()],r=piano72(input(ts,{s:'D1'},{esclusioniOperative:[{id:'s',code:'SEDE_RIMOSSA',reason:'non attiva'}],maxTentativi:0}));validate(r,ts);assert.equal(r.piano.kpi.assigned,0);assert.equal(r.piano.unassigned[0].code,'SEDE_RIMOSSA');
});
test('gate per compatibilità operativa verificata: nessuna mossa può aggirarlo',()=>{
  const ts=[S()],r=piano72(input(ts,{s:'D1'},{ammessoOperativo:(d,t)=>d.id==='D2',maxTentativi:100}));validate(r,ts);assert.equal(r.assegnazioni.s,'D2');
});
test('stale base approvata con dati viaggio differenti: non ripianificare',()=>{
  const ts=[S('s',{approvato:true,autista:'D1',valore:40})],p=base([S('s',{approvato:true,autista:'D1',valore:35})],{s:'D1'});
  assert.equal(piano72(input(ts,{s:'D1'},{pianoBase:p})).motivo,'VIAGGIO_BLOCCATO_MODIFICATO');
});
test('tempo preparazione esaurito con base legacy invalida: partizione parziale valida, non fallback invalido',()=>{
  const ts=[S()],a=drivers.map(d=>({...d,indisponibile:[data]}));const r=piano72(input(ts,{s:'D1'},{drivers:a,pianoBase:base(ts,{s:'D1'}),maxTempoRiparazioneMs:0,maxTentativi:0}));validate(r,ts);assert.equal(r.riparazioneEsaurita,true);assert.equal(r.piano.kpi.assigned,0);assert.equal(r.piano.unassigned[0].code,'LIMITE_RIPARAZIONE72');
});
test('legame economico confermato tra autisti diversi non conta come rotazione fisica, identità conservata',()=>{
  const ts=[S(),H()],r=piano72(input(ts,{s:'D1',h:'D2'},{economia:{tariffe:tariffa,regoleRotazione:[rule('singole')],rotazioniNote:[{sgancio:'s',aggancio:'h',stato:'confermata',...meta}]}}));validate(r,ts);assert.deepEqual(r.assegnazioni,{h:'D2',s:'D1'});assert.equal(r.metriche.rotazioniProposte,0);assert.equal(r.metriche.legamiEconomiciAutistiDiversi,1);
});
test('legame solo economico con orari incoerenti: piano valido, associazione da verificare',()=>{
  const ts=[S(),H('h',{ora:'08:15'})],r=piano72(input(ts,{s:'D1',h:'D2'},{economia:{tariffe:tariffa,regoleRotazione:[rule('unica_anche_autisti_diversi')],rotazioniNote:[{sgancio:'s',aggancio:'h',stato:'confermata',...meta}]}}));validate(r,ts);assert.equal(r.piano.kpi.assigned,2);assert.equal(r.rotazioni[0].stato,'da_verificare');assert.equal(r.metriche.rotazioniProposte,0);assert.equal(r.metriche.nettoCents,null);
});
test('numero non comunicato in coppia non ancora assegnata: candidato distinto dal risultato',()=>{
  const ts=[S(),H()],r=piano72(input(ts,{s:'D1',h:'D2'},{statoNumero:{},maxTentativi:5}));validate(r,ts);assert.equal(r.metriche.rotazioniProposte,0);assert.deepEqual(r.candidatiInAttesa,[{sgancio:'s',aggancio:'h',stato:'in_attesa_cliente'}]);
});
test('obiettivi verificati non vincolanti: il residuo raggiungibile orienta il netto a parità di dispersione',()=>{
  const a=ds(2),ts=[T('a','07:00'),T('b','10:00'),T('c','13:00')],asg={a:'D1',b:'D2',c:'D2'};
  const archivio=(autista,totaleCents)=>({autista,mese:'2027-01',totaleCents,finoAl:'2027-01-10',giorniLavorati:totaleCents?['2027-01-04']:[],parziale:false,tariffeMancanti:0,...meta,fonte:'registro'});
  const e={tariffe:tariffa,regoleRotazione:[rule()],obiettivi:{mensileCents:10000},maturato:{D1:archivio('D1',0),D2:archivio('D2',10000)},offerteResidue:[{id:'o',massimoCents:10000,limiteSuperiore:true,...meta}],offerteComplete:true};
  const r=piano72(input(ts,asg,{drivers:a,pianoBase:base(ts,asg,a),economia:e,maxTentativi:100,maxVuotoAggiuntivoMin:100}));validate(r,ts);
  assert.ok(r.pressioneCents<r.base.pressioneCents);assert.equal(r.metriche.dispersioneCents,r.base.metriche.dispersioneCents);assert.equal(r.metriche.nettoCents,r.base.metriche.nettoCents);
});
test('navetta ricalcolata dalle sequenze finali, una volta per giorno e tariffa nuova distinta da cfg legacy',()=>{
  const envN=makeEnv([{id:'N',nome:'Napoli',tipo:'porto',porto:'NA',orari:{'*':[[0,1440]]}},{id:'S',nome:'Salerno',tipo:'porto',porto:'SA',orari:{'*':[[0,1440]]}},{id:'C',nome:'Cliente',tipo:'cliente',orari:{'*':[[0,1440]]}}],{N:{S:20,C:20},S:{N:20,C:20},C:{N:20,S:20}});
  const d=[{...drivers[0],base:'N'}],ts=[T('a','08:00',{ritiro:'S'}),T('b','13:00',{ritiro:'S'})],p=planTrips(ts,d,envN,cfg);
  assert.equal(p.byDriver[0].ev.navs.length,2);const r=piano72(input(ts,{}, {drivers:d,env:envN,pianoBase:p,maxTentativi:0}));assert.equal(r.ok,true,r.dettaglio);assert.deepEqual(verify(r.piano,ts,envN),[]);assert.equal(r.metriche.nettoCents,7800);assert.equal(r.economia.righe.reduce((n,x)=>n+x.navettaCents,0),800);
});
test('callback operativa incoerente durante la verifica: non restituire fallback non riconvalidabile',()=>{
  const ts=[S()],r=piano72(input(ts,{s:'D1'},{maxTentativi:0,ammessoOperativo:(()=>{let calls=0;return ()=>++calls===1;})()}));assert.equal(r.ok,false);assert.equal(r.motivo,'NESSUNA_BASE_RICONVALIDABILE');assert.equal(r.piano,null);
});
test('legame non verificato rifiutato, non inferisce stato cliente o tariffa',()=>{
  const r=piano72(input([S(),H()],{s:'D1',h:'D2'},{economia:{tariffe:tariffa,rotazioniNote:[{sgancio:'s',aggancio:'h',stato:'confermata'}]}}));assert.equal(r.ok,false);assert.equal(r.motivo,'ROTAZIONE_NOTA_INCOERENTE');
});
// 100 scenari sintetici indipendenti, dimensione piccola: nessun viaggio perso,
// nessuna violazione segnalata dal validatore separato, guardrail economici.
for(let batch=0;batch<5;batch++)test('proprietà su 20 scenari variati '+batch,()=>{
  const rnd=rng(795+batch);for(let n=0;n<20;n++){
    const d=ds(3).map((x,i)=>i===2&&rnd()<.3?{...x,indisponibile:[data]}:x),ts=[];
    for(let i=0;i<4;i++){const hh=6+2*i,ora=String(hh).padStart(2,'0')+':00';ts.push(i%2?H('x'+i,{ora}):S('x'+i,{ora}));}
    const p=planTrips(ts,d,env,cfg),nstate={x1:rnd()<.5?'comunicato':'da_comunicare',x3:'comunicato'};
    const r=piano72(input(ts,{}, {drivers:d,pianoBase:p,statoNumero:nstate,economia:{tariffe:tariffa,regoleRotazione:[rule(rnd()<.5?'singole':'unica_stesso_autista')]},maxTentativi:12,tempoMs:500,maxVuotoAggiuntivoMin:40}));
    validate(r,ts);assert.ok(r.metriche.assegnati>=r.base.metriche.assegnati);assert.ok(r.metriche.ritardi<=r.base.metriche.ritardi);assert.ok(r.metriche.vuotoMin<=r.base.metriche.vuotoMin+40);if(r.base.metriche.nettoCents!=null)assert.ok(r.metriche.nettoCents>=r.base.metriche.nettoCents);assert.ok(r.tentativi<=12);
    for(const g of r.piano.byDriver)if(g.driver.indisponibile?.includes(data))assert.equal(g.trips.length,0);
  }
});

test('regressione 5.1: link cliente non congela autista assente, entrambi recuperati con gli altri viaggi',()=>{
  const ts=[S(),H(),T('z','13:00')],a=drivers.map(d=>d.id==='D1'?{...d,indisponibile:[data]}:d),p=base(ts,{s:'D1',h:'D2',z:'D3'});
  const note={sgancio:'s',aggancio:'h',stato:'confermata',autista:'D1',...meta},r=piano72(input(ts,{}, {drivers:a,pianoBase:p,economia:{tariffe:tariffa,regoleRotazione:[rule('unica_anche_autisti_diversi')],rotazioniNote:[note]},maxTentativi:0}));validate(r,ts);
  assert.equal(r.baseRiparata,true);assert.equal(r.piano.kpi.assigned,3);assert.notEqual(r.assegnazioni.s,'D1');assert.equal(r.assegnazioni.z,'D3');assert.equal(r.rotazioni[0].coerente,true);assert.equal(note.autista,'D1');
});
test('legame incompleto non blocca le altre richieste, componente economica non presunta',()=>{
  const ts=[S(),H(),T('z','13:00')],p=base(ts,{s:'D1',z:'D3'});p.unassigned[0].code='BOOKING_NON_ACCETTATO';p.unassigned[0].reason='gate noto';
  const r=piano72(input(ts,{}, {pianoBase:p,economia:{tariffe:tariffa,regoleRotazione:[rule('unica_anche_autisti_diversi')],rotazioniNote:[{sgancio:'s',aggancio:'h',stato:'confermata',...meta}]},maxTentativi:0}));validate(r,ts);
  assert.equal(r.piano.kpi.assigned,2);assert.equal(r.rotazioni[0].coerente,false);assert.equal(r.economia.righe.find(x=>x.id==='s').trasfertaCents,null);assert.equal(r.economia.righe.find(x=>x.id==='z').nettoCents,3500);assert.equal(r.piano.unassigned[0].code,'BOOKING_NON_ACCETTATO');
});
test('dipendenza operativa distinta: recupero non assegnato se lo sgancio non può precederlo',()=>{
  const ts=[S(),H('h',{ora:'08:15'}),T('z','13:00')],r=piano72(input(ts,{s:'D1',h:'D2',z:'D3'},{economia:{tariffe:tariffa,regoleRotazione:[rule('singole')],rotazioniNote:[{sgancio:'s',aggancio:'h',stato:'confermata',dipendenzaOperativa:true,...meta}]},maxTentativi:0}));validate(r,ts);
  assert.equal(r.piano.kpi.assigned,2);assert.equal(r.assegnazioni.h,undefined);assert.equal(r.piano.unassigned.find(x=>x.id==='h').code,'DIPENDENZA_OPERATIVA72');assert.ok(r.assegnazioni.z);
});
test('dipendenza operativa con recupero realmente approvato incoerente non è aggirabile',()=>{
  const ts=[S(),H('h',{ora:'08:15',approvato:true,autista:'D2',valore:35})],r=piano72(input(ts,{s:'D1',h:'D2'},{economia:{tariffe:tariffa,regoleRotazione:[rule('singole')],rotazioniNote:[{sgancio:'s',aggancio:'h',stato:'confermata',dipendenzaOperativa:true,...meta}]}}));assert.equal(r.ok,false);assert.equal(r.piano,null);
});
test('nota cliente con approvazione vera resta bloccata: non può essere scambiata con altra assegnazione',()=>{
  const ts=[S('s',{approvato:true,autista:'D1',valore:35}),H()],a=drivers.map(d=>d.id==='D1'?{...d,indisponibile:[data]}:d),r=piano72(input(ts,{s:'D1',h:'D2'},{drivers:a,pianoBase:base(ts,{s:'D1',h:'D2'}),economia:{tariffe:tariffa,regoleRotazione:[rule()],rotazioniNote:[{sgancio:'s',aggancio:'h',stato:'confermata',...meta}]}}));assert.equal(r.ok,false);assert.equal(r.motivo,'BASE_CON_BLOCCHI_NON_CONVALIDABILI');
});
test('numero ignoto non viene resuscitato dalla nota economica confermata',()=>{
 const ts=[S(),H()],r=piano72(input(ts,{s:'D1',h:'D1'},{statoNumero:{h:'da_comunicare'},economia:{tariffe:tariffa,regoleRotazione:[rule('unica_stesso_autista')],rotazioniNote:[{sgancio:'s',aggancio:'h',stato:'confermata',...meta}]},maxTentativi:0}));validate(r,ts);assert.equal(r.rotazioni[0].stato,'in_attesa_cliente');assert.equal(r.metriche.rotazioniProposte,0);assert.equal(r.metriche.nettoCents,null);
});
test('una riparazione a budget 0 conserva le sequenze già valide dei non interessati',()=>{
 const ts=[S(),H(),T('z','13:00')],a=drivers.map(d=>d.id==='D1'?{...d,indisponibile:[data]}:d),p=base(ts,{s:'D1',h:'D2',z:'D3'}),r=piano72(input(ts,{},{drivers:a,pianoBase:p,maxTempoRiparazioneMs:0,maxTentativi:0}));validate(r,ts);assert.equal(r.piano.kpi.assigned,2);assert.equal(r.assegnazioni.z,'D3');assert.equal(r.assegnazioni.h,'D2');assert.equal(r.assegnazioni.s,undefined);
});
test('cache ricerca non altera il risultato: valutazioni effettive non maggiori dei tentativi',()=>{
 const ts=[T('a','07:00'),T('b','10:00'),T('c','13:00'),T('d','16:00')],r=piano72(input(ts,{a:'D1',b:'D1',c:'D1',d:'D1'},{maxTentativi:120,maxVuotoAggiuntivoMin:100}));validate(r,ts);assert.ok(r.valutazioniEffettive<=r.tentativi);assert.ok(r.metriche.dispersioneCents<=r.base.metriche.dispersioneCents);
});

test('5.2: un saldo globale ignoto non congela lo scambio di soli importi noti',()=>{
  const a=ds(3),ts=[T('a','07:00'),T('b','10:00'),T('c','13:00'),T('d','16:00'),T('ignota','09:00',{cliente:'SCONOSCIUTO'})];
  const asg={a:'D1',b:'D1',c:'D1',d:'D1',ignota:'D3'},r=piano72(input(ts,asg,{drivers:a,pianoBase:base(ts,asg,a),maxVuotoAggiuntivoMin:100,maxTentativi:100}));
  validate(r,ts);assert.equal(r.metriche.nettoCents,null);assert.equal(r.base.metriche.nettoCents,null);
  assert.deepEqual(r.economia.righe.find(x=>x.id==='ignota'),r.base.economia.righe.find(x=>x.id==='ignota'));
  assert.equal(r.economia.programmatoNotoCents,r.base.economia.programmatoNotoCents);
  const known=id=>r.economia.righe.filter(x=>x.autista===id&&x.nettoCents!=null).reduce((n,x)=>n+x.nettoCents,0);
  assert.ok(known('D2')>0);assert.ok(Math.abs(known('D1')-known('D2'))<14000);
});

test('5.2: il matching include richieste non assegnate se la coppia incrementa capacità senza sacrificare il saldo noto',()=>{
  const a=ds(2),ts=[T('a','07:00'),T('b','15:00'),S('s',{ora:'08:00'}),H('h',{ora:'10:00'})];
  const asg={a:'D1',b:'D1'},r=piano72(input(ts,asg,{drivers:a,pianoBase:base(ts,asg,a),maxVuotoAggiuntivoMin:100,maxTentativi:30}));
  validate(r,ts);assert.equal(r.piano.kpi.assigned,4);assert.equal(r.metriche.rotazioniProposte,1);
  assert.equal(r.assegnazioni.s,r.assegnazioni.h);assert.ok(r.metriche.nettoCents>=r.base.metriche.nettoCents);
  assert.ok(r.metriche.dispersioneCents<=r.base.metriche.dispersioneCents);assert.ok(r.tentativi<=30);
});

test('5.2: una tariffa ignota che cambia proprietario non diventa miglioramento economico noto',()=>{
  const a=ds(3),ts=[T('a','07:00'),T('u','10:00',{cliente:'IGNOTO'}),T('b','13:00')];
  const asg={a:'D1',u:'D1',b:'D2'},r=piano72(input(ts,asg,{drivers:a,pianoBase:base(ts,asg,a),maxVuotoAggiuntivoMin:100,maxTentativi:120}));
  validate(r,ts);assert.equal(r.metriche.nettoCents,null);
  assert.deepEqual(r.economia.righe.find(x=>x.id==='u'),r.base.economia.righe.find(x=>x.id==='u'));
  assert.equal(r.assegnazioni.u,'D1');
});

test('5.2: sequenze memoizzate nella ricerca, verifica finale e tetto tentativi rispettati',()=>{
  const a=ds(4),ts=[T('a','07:00'),T('b','10:00'),T('c','13:00'),T('d','16:00')],asg={a:'D1',b:'D1',c:'D1',d:'D1'};
  const r=piano72(input(ts,asg,{drivers:a,pianoBase:base(ts,asg,a),maxVuotoAggiuntivoMin:100,maxTentativi:100}));validate(r,ts);
  assert.ok(r.riusoSequenze>=0);assert.ok(r.valutazioniEffettive<=r.tentativi&&r.tentativi<=100);
  assert.ok(r.metriche.dispersioneCents<=r.base.metriche.dispersioneCents);
});


test('5.3: prefiltra interposizione di viaggio approvato senza toccare blocco né perdere richieste',()=>{
  const a=ds(3),ts=[S(),T('z','09:00',{approvato:true,autista:'D1',valore:35}),H('h',{ora:'12:00'})],asg={s:'D1',z:'D1',h:'D2'};
  const p=base(ts,asg,a),r=piano72(input(ts,asg,{drivers:a,pianoBase:p,maxTentativi:120,maxVuotoAggiuntivoMin:100}));validate(r,ts);
  assert.equal(r.assegnazioni.z,'D1');const before=p.byDriver[0].ev.per.find(x=>x.id==='z'),after=r.piano.byDriver[0].ev.per.find(x=>x.id==='z');assert.deepEqual([after.begin,after.end],[before.begin,before.end]);
  assert.ok(r.scartiRicerca.interposizione>0);assert.equal(r.piano.kpi.assigned,3);
});
test('5.3: il riequilibrio tutela insieme minimo, dispersione e netto noto',()=>{
  const a=ds(4),ts=[T('a','07:00'),T('b','10:00'),T('c','13:00'),T('d','16:00')],asg={a:'D1',b:'D1',c:'D2',d:'D3'};
  const r=piano72(input(ts,asg,{drivers:a,pianoBase:base(ts,asg,a),maxTentativi:100,maxVuotoAggiuntivoMin:100}));validate(r,ts);
  assert.equal(r.metriche.rotazioniProposte,0);assert.ok(r.metriche.minimoGiornoCents>r.base.metriche.minimoGiornoCents);assert.ok(r.metriche.dispersioneCents<r.base.metriche.dispersioneCents);assert.equal(r.metriche.nettoCents,r.base.metriche.nettoCents);
});

test('5.3: rotazione con trasferta unica può essere accettata insieme a una richiesta residua reale',()=>{
  const a=ds(2),ts=[S(),H(),T('r','13:00')],asg={s:'D1',h:'D2'};
  const r=piano72(input(ts,asg,{drivers:a,pianoBase:base(ts,asg,a),economia:{tariffe:tariffa,regoleRotazione:[rule('unica_stesso_autista')]},maxTentativi:120,maxVuotoAggiuntivoMin:100}));validate(r,ts);
  assert.equal(r.piano.kpi.assigned,3);assert.equal(r.metriche.rotazioniProposte,1);assert.equal(r.metriche.nettoCents,r.base.metriche.nettoCents);assert.equal(r.metriche.minimoGiornoCents,r.base.metriche.minimoGiornoCents);
});
test('5.3: prefiltri non trasformano disponibilità ignota in assenza né aggirano quella verificata',()=>{
  const a=ds(3).map(d=>d.id==='D3'?{...d,indisponibile:[data]}:d),ts=[T('a','07:00'),T('b','10:00'),T('c','13:00')],asg={a:'D1',b:'D1',c:'D1'};
  const r=piano72(input(ts,asg,{drivers:a,pianoBase:base(ts,asg,a),maxVuotoAggiuntivoMin:100,maxTentativi:100}));validate(r,ts);
  assert.ok(Object.values(r.assegnazioni).includes('D2'));assert.ok(!Object.values(r.assegnazioni).includes('D3'));
});


test('5.4: base isolata memoizzata è identica al percorso legacy, con assenze, esclusioni e blocchi',()=>{
  const a=ds(6).map((d,i)=>i===4?{...d,indisponibile:[data]}:i===5?{...d,semirimorchio:true}:d),ts=[S('s1'),H('h1'),T('z','13:00'),T('w','16:00'),T('no','18:00')];
  const args={trips:ts,drivers:a,env,cfg,oggi,confermati:{z:'D2'},esclusioniOperative:[{id:'no',code:'BOOKING_NON_ACCETTATO',reason:'non accettato'}],tuttiViaggi:[]};
  const legacy=creaBase71(args),memo=creaBase72({...args,snapshotPuro:true}),plain=creaBase72(args);assert.deepEqual(memo.piano,legacy);assert.deepEqual(plain.piano,legacy);assert.equal(plain.cache,null);assert.ok(memo.cache.calls>=memo.cache.hits);assert.equal(memo.cache.calls,memo.cache.hits+memo.cache.misses);
});
test('5.4: la scelta base puro non modifica assegnazioni approvate o risultato verificato',()=>{
  const ts=[S(),H(),T('z','13:00')],args={trips:ts,drivers,env,cfg,oggi,economia:{tariffe:tariffa,regoleRotazione:[rule()]},statoNumero:{h:'comunicato'},maxTentativi:80,maxVuotoAggiuntivoMin:100};
  const a=piano72(args),b=piano72({...args,baseSnapshotPuro:true});validate(a,ts);validate(b,ts);assert.deepEqual(b.assegnazioni,a.assegnazioni);assert.deepEqual(b.metriche,a.metriche);
});
test('5.4: vuoto ridotto con due trasferte note equivalenti, senza perdere equità o rotazioni',()=>{
  const a=ds(2).map((d,i)=>({...d,base:i?'S':'N'})),ts=[T('a','08:00',{ritiro:'S'}),T('b','08:00',{ritiro:'N'})],asg={a:'D1',b:'D2'},p=base(ts,asg,a);
  const r=piano72(input(ts,asg,{drivers:a,pianoBase:p,maxTentativi:120,maxVuotoAggiuntivoMin:0}));validate(r,ts);assert.equal(r.metriche.assegnati,2);assert.equal(r.metriche.nettoCents,r.base.metriche.nettoCents);assert.equal(r.metriche.minimoGiornoCents,r.base.metriche.minimoGiornoCents);assert.equal(r.metriche.dispersioneCents,r.base.metriche.dispersioneCents);assert.ok(r.metriche.vuotoMin<r.base.metriche.vuotoMin);
});


test('5.5: planTrips ottimizzato identico a engine per 60 casi, anche con blocchi',()=>{
  const rnd=rng(75501);for(let n=0;n<60;n++){const a=ds(3+n%3).map((d,i)=>i===1&&n%3===0?{...d,indisponibile:[data]}:d),ts=Array.from({length:3+n%5},(_,i)=>T('f'+i,String(7+Math.floor(rnd()*10)).padStart(2,'0')+':00',{cliente:'UNO'}));const locks=n%4===0?{f0:'D1'}:{};const stats=statistichePlan55();assert.deepEqual(planTrips55(ts,a,env,cfg,{locks},stats),planTrips(ts,a,env,cfg,{locks}));assert.equal(stats.calls,stats.hits+stats.misses);}
});
test('5.5: base pura nuova e precedente identiche anche con esclusioni e ricerca multi-turno',()=>{
  const a=ds(6),ts=[S(),H(),T('z','13:00'),T('w','16:00'),T('no','18:00')],args={trips:ts,drivers:a,env,cfg,oggi,confermati:{z:'D2'},esclusioniOperative:[{id:'no',code:'BOOKING_NON_ACCETTATO',reason:'non accettato'}],tuttiViaggi:[],snapshotPuro:true};
  const old=creaBase72({...args,plan55:false}),next=creaBase72(args);assert.deepEqual(next.piano,old.piano);assert.deepEqual(next.piano,creaBase71(args));assert.ok(next.planCache.soloHits>=0);assert.equal(old.planCache,null);
});
test('5.5: sovrapposizione obbligatoria filtrata solo in snapshot puro; nessuna richiesta persa',()=>{
  const a=ds(3),ts=[T('a','07:00'),T('b','07:15'),T('c','10:00'),T('d','10:15'),T('e','13:00')],asg={a:'D1',b:'D2',c:'D1',d:'D2',e:'D1'};
  const common=input(ts,asg,{drivers:a,pianoBase:base(ts,asg,a),maxVuotoAggiuntivoMin:100,maxTentativi:120}),strict=piano72({...common,ricercaSnapshotPuro:true}),ordinary=piano72(common);validate(strict,ts);validate(ordinary,ts);assert.equal(strict.piano.kpi.assigned,5);assert.ok(strict.metriche.nettoCents>=strict.base.metriche.nettoCents);assert.equal(ordinary.scartiRicerca.sovrapposizioneCerta,0);assert.ok(strict.scartiRicerca.sovrapposizioneCerta>=0);
});


test('5.5: chiusura del porto conserva esattamente il motivo legacy',()=>{
  const closed=makeEnv(ids.map(id=>({id,nome:id,tipo:id.startsWith('C')?'cliente':id==='B'?'deposito':'porto',orari:{'*':id==='N'?[[0,360]]:[[0,1440]]}})),Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,a===b?0:20]))])));
  const t=[S('closed')],p=planTrips(t,drivers,closed,cfg);assert.equal(p.unassigned[0].code,'PORTO_CHIUSO');assert.deepEqual(planTrips55(t,drivers,closed,cfg),p);
});

test('5.6: ultimo passaggio non supera il budget e non opera nel contesto dinamico o a contabilità ignota',()=>{
  const ts=[S(),H()],a=ds(2),asg={s:'D1',h:'D2'};
  for(const extra of [{ammessoOperativo:()=>true},{economia:{tariffe:[],regoleRotazione:[rule()]}},{maxTentativi:0},{ricercaSnapshotPuro:false}]){
    const r=piano72Fase56(input(ts,asg,{drivers:a,pianoBase:base(ts,asg,a),ricercaSnapshotPuro:true,maxTentativi:80,maxVuotoAggiuntivoMin:0,...extra}));
    validate(r,ts);assert.equal(r.diagnosiRotazioni.ultimoPassaggioProvate,0);assert.equal(r.diagnosiRotazioni.ultimoPassaggioAccettate,0);assert.ok(r.tentativi<=(extra.maxTentativi??80));
  }
});
test('5.6: il passaggio finale non promuove container non comunicati né modifica richieste approvate',()=>{
  const ts=[S('s',{approvato:true,autista:'D1'}),H()],a=ds(2),asg={s:'D1',h:'D2'},p=base(ts,asg,a);
  const r=piano72Fase56(input(ts,asg,{drivers:a,pianoBase:p,statoNumero:{h:'in_attesa_cliente'},ricercaSnapshotPuro:true,maxTentativi:80}));
  validate(r,ts);assert.equal(r.assegnazioni.s,'D1');assert.equal(r.metriche.rotazioniProposte,0);assert.equal(r.diagnosiRotazioni.ultimoPassaggioAccettate,0);assert.ok(r.tentativi<=80);
});
