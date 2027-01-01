import test from 'node:test';
import assert from 'node:assert/strict';
import {vincoloExtra62} from '../preferenza62.mjs';
import {calcolaEconomia72} from '../economia72.mjs';
import {piano72} from '../piano72.mjs';
import {DEFAULTS,makeEnv} from '../engine.js';
import {verify} from './verify.mjs';
const a='2027-01-16',b='2027-01-23';
const meta={verificato:true,fonte:'collaudo sintetico',rilevatoIl:'2027-01-10T00:00:00Z'};
const p=(paid,stats={},rotazioni=[])=>({economia:{righe:paid.map(([data,cents,extra={}],i)=>({id:String(i),data,extraVoci:[{codice:'sabatoTrasferta',stato:'programmato',cents}],...extra}))},metriche:{assegnati:2,vuotoMin:60,ritardi:0,minutiRitardo:0,rotazioniProposte:0,...stats},rotazioni});
const one=p([[a,5400]]),two=p([[a,5400],[a,5400]]);
test('stesse richieste, più indennità senza vantaggio operativo: rifiuta la redistribuzione',()=>{
 assert.equal(vincoloExtra62(two,one),'EXTRA_SENZA_BENEFICIO_OPERATIVO');
 assert.equal(vincoloExtra62(p([[a,5400],[a,5400]],{vuotoMin:61}),one),'VUOTO_AGGIUNTIVO_PER_EXTRA');
 assert.equal(vincoloExtra62(p([[a,5400],[a,5400]],{vuotoMin:59}),one),null);
});
test('non distrugge una rotazione fisica già valida, nemmeno se sostituita da un’altra',()=>{
 const old=[{sgancio:'x',aggancio:'y',fisica:true,coerente:true,legameEconomico:true}];
 const changed=[{...old[0],fisica:false},{sgancio:'m',aggancio:'n',fisica:true}];
 assert.equal(vincoloExtra62(p([[a,5400],[a,5400]],{vuotoMin:40,rotazioniProposte:1},changed),p([[a,5400]],{rotazioniProposte:1},old)),'ROTAZIONE_SPEZZATA_PER_EXTRA');
});
test('un vero guadagno logistico consente una nuova indennità legittima',()=>{
 assert.equal(vincoloExtra62(p([[a,5400],[a,5400]],{assegnati:3,vuotoMin:80}),one),null);
 assert.equal(vincoloExtra62(two,p([[a,5400]],{ritardi:1,minutiRitardo:10})),null);
 assert.equal(vincoloExtra62(p([[a,5400],[a,5400]],{rotazioniProposte:1}),one),null);
});
test('aumenti per data non compensati da riduzioni in un altro giorno',()=>{
 assert.equal(vincoloExtra62(p([[b,5400],[b,5400]]),p([[a,5400],[b,5400]])),'EXTRA_SENZA_BENEFICIO_OPERATIVO');
 assert.equal(vincoloExtra62(p([[a,6000]]),one),'EXTRA_SENZA_BENEFICIO_OPERATIVO');
});
test('legacy, zero, completati, congelati e importi ignoti non generano nuove indennità',()=>{
 assert.equal(vincoloExtra62(p([[a,0],[a,5400,{congelato:true}],[a,5400,{completato:true}],[a,null]]),p([])),null);
 assert.equal(vincoloExtra62(p([]),p([])),null);
 assert.equal(vincoloExtra62(p([[a,5400],[b,5400]]),p([[a,5400],[b,5400]])),null);
});
test('integrazione: due viaggi compatibili, stesso autista base; il compenso non induce una divisione senza beneficio',()=>{
 const ids=['N','C'],cfg={...DEFAULTS,portService:0},env=makeEnv(ids.map(id=>({id,nome:id,tipo:id==='N'?'porto':'cliente',orari:{'*':[[0,1440]]}})),Object.fromEntries(ids.map(a=>[a,Object.fromEntries(ids.map(b=>[b,a===b?0:20]))])));
 const drivers=[1,2].map(n=>({id:'D'+n,base:'N',formati:['40'],compagnie:['MSC'],semirimorchio:false}));
 const trips=['07:00','13:00'].map((ora,i)=>({id:'t'+i,cliente:'UNO',tipo:'diretto',operazione:'scarico',destinazione:'C',ritiro:'N',riconsegna:'N',data:a,ora,formato:'40',compagnia:'MSC',valore:20,extraDettaglio:{servizi:['sabatoTrasferta'],...meta}}));
 const tariffe=[{id:'t',cliente:'UNO',sede:'C',servizio:'diretto',trasfertaCents:2000,extraCents:0,...meta}];
 const regoleExtra=[{id:'e',cliente:'UNO',sede:'C',servizio:'diretto',codice:'sabatoTrasferta',extraCents:5400,...meta}];
 const args={trips,drivers,env,cfg,oggi:'2027-01-11',economia:{tariffe,regoleExtra},maxTentativi:100};
 const stock=piano72({...args,maxTentativi:0,confermati:{t0:'D1',t1:'D1'}});
 assert(stock.ok,stock.motivo);assert.equal(stock.metriche.assegnati,2);
 // A caller-supplied feasible base is not a lock.
 const control=piano72({...args,pianoBase:stock.piano});assert(control.ok,control.motivo);assert.equal(new Set(Object.values(control.assegnazioni)).size,2);assert.equal(control.economia.programmatoCents,14800);
 const o=piano72({...args,pianoBase:stock.piano,proteggiExtra62:true});
 assert(o.ok,o.motivo);assert.deepEqual(verify(o.piano,trips,env),[]);assert.equal(o.metriche.assegnati,2);
 assert.ok(o.scartiExtra?.EXTRA_SENZA_BENEFICIO_OPERATIVO>0);assert.equal(new Set(Object.values(o.assegnazioni)).size,1);assert.equal(o.economia.programmatoCents,9400);
 // Actual assignment of both drivers legitimately earns both allowances.
 const direct=calcolaEconomia72({trips,assegnazioni:{t0:'D1',t1:'D2'},tariffe,regoleExtra,navette:[],oggi:args.oggi});
 assert.equal(direct.programmatoCents,14800);
});
