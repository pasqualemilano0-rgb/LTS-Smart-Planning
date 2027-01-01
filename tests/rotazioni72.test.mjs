import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, makeEnv, planTrips, normalizeTrip, evaluate, rng } from '../engine.js';
import { candidatiRotazioni, abbinaRotazioni, proponiRotazioni } from '../rotazioni72.mjs';
const data = '2027-01-12';
const env = makeEnv(['N', 'S', 'C', 'C2', 'BASE'].map(id => ({ id, nome: id, tipo: id.startsWith('C') ? 'cliente' : id === 'BASE' ? 'deposito' : 'porto', orari: { '*': [[0, 1440]] } })), Object.fromEntries(['N', 'S', 'C', 'C2', 'BASE'].map(a => [a, Object.fromEntries(['N', 'S', 'C', 'C2', 'BASE'].map(b => [b, a === b ? 0 : 20]))])));
const cfg = { ...DEFAULTS, portService: 0 };
const D = ['d1','d2','d3','d4'].map(id => ({ id, base: 'BASE', formati: ['40'], compagnie: ['MSC'], semirimorchio: false }));
const S = (id = 's', other = {}) => ({ id, cliente: ' Cliente Uno ', tipo: 'sgancio', ritiro: 'N', destinazione: 'C', formato: '40', compagnia: 'MSC', operazione: 'scarico', data, ora: '08:00', valore: 35, ...other });
const H = (id = 'h', other = {}) => ({ id, cliente: 'CLIENTE UNO', tipo: 'diretto', recupero: true, ritiro: 'C', destinazione: 'S', riconsegna: 'S', formato: '40', compagnia: 'MSC', operazione: 'scarico', data, ora: '10:00', valore: 35, ...other });
const O = { env, cfg }, cand = (t, d = D, extra = {}) => candidatiRotazioni(t, d, { ...O, ...extra });
const e = (s,h,attesa = 1) => ({ sgancio:s, aggancio:h, attesa, ammessi:[{id:'d1',attesa}], stato:'in_attesa_cliente' });
const cost = m => m.reduce((n,x) => n+x.attesa,0);
const deepFreeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };

test('cliente e sede, mezzi Napoli/Salerno, stesso giorno: proposta senza scegliere il numero', () => {
  const t = deepFreeze([S(),H()]); const C = cand(t);
  assert.equal(C.length,1); assert.equal(C[0].stato,'in_attesa_cliente'); assert.equal(C[0].ammessi.length,4);
  assert.equal(cand(t,D,{statoNumero:{h:'comunicato'}})[0].stato,'da_programmare');
  assert.equal(cand(t,D,{statoNumero:{h:'bloccato'}}).length,0);
  assert.ok(!JSON.stringify(C).includes('container')); assert.equal(t[1].container,undefined);
});
for(const [nome,h,s] of [
  ['cliente diverso',H('h',{cliente:'Altro'}),S()], ['sede diversa',H('h',{ritiro:'C2'}),S()], ['giorno diverso',H('h',{data:'2027-01-13'}),S()],
  ['aggancio precedente',H('h',{ora:'07:00'}),S()], ['orario identico',H('h',{ora:'08:00'}),S()], ['sgancio termina dopo l’appuntamento',H('h',{ora:'08:30'}),S()],
  ['annullato',H('h',{esec:'annullato'}),S()], ['eliminato',H('h',{eliminato:true}),S()], ['Drop & Hook già unitario',H(),S('s',{dh:true})],
  ['aggancio combinato',H('h',{dh:true}),S()], ['sgancio in corso',H(),S('s',{esec:'in_viaggio'})], ['concluso senza orari effettivi',H(),S('s',{esec:'completato'})],
  ['formato ignoto',H('h',{formato:undefined}),S()],['data impossibile',H('h',{data:'2027-02-30'}),S('s',{data:'2027-02-30'})],
  ['cliente assente',H('h',{cliente:''}),S('s',{cliente:''})], ['tappa dopo aggancio',H(),S('s',{via:[{sito:'C2',data,ora:'11:00'}]})], ['sgancio termina altrove',H(),S('s',{via:[{sito:'C2',data,ora:'09:00',svc:0}]})], ['rotazione oltre mezzanotte',H('h',{ora:'23:55'}),S('s',{ora:'22:00'})]
]) test('esclude '+nome,()=>assert.equal(cand([s,h]).length,0));

test('autista, formato, compagnia, indisponibilità e sostituzione del semirimorchio nella data',()=>{
  const d=[{...D[0],semirimorchio:true},{...D[1],formati:['20']},{...D[2],compagnie:['OTHER']},{...D[3],indisponibile:[data]}];
  assert.equal(cand([S(),H()],d).length,0);
  const sost={lista:[{autista:'d1',tipo:'semirimorchio',dal:data,al:data,valore:'no'}],anag:d};
  assert.deepEqual(cand([S(),H()],d,{sost})[0].ammessi.map(x=>x.id),['d1']);
});
test('blocchi: un solo autista, conflitto due autisti, approvato privo di riferimento',()=>{
  assert.deepEqual(cand([S(),H()],D,{confermati:{s:'d2'}})[0].ammessi.map(x=>x.id),['d2']);
  assert.equal(cand([S(),H()],D,{confermati:{s:'d2',h:'d1'}}).length,0);
  assert.equal(cand([S('s',{approvato:true}),H()]).length,0);
});
test('matching non greedy: massimizza cardinalità, poi attesa, con risultato stabile',()=>{
  const c=[e('a','x',1),e('a','y',3),e('b','x',2)];
  assert.deepEqual(abbinaRotazioni(c).map(x=>[x.sgancio,x.aggancio]),[['a','y'],['b','x']]);
  const d=[...c,e('b','y',10)]; assert.equal(cost(abbinaRotazioni(d)),5);
  assert.deepEqual(abbinaRotazioni(d),abbinaRotazioni([...d].reverse()));
});
// Oracolo indipendente: enumerazione di tutti i sottoinsiemi compatibili,
// massimo 4 sganci + 4 recuperi (8 viaggi), costi e archi casuali.
function oracle(C, rows, i=0, used=new Set()) {
  if(i===rows.length)return [0,0];
  let best=oracle(C,rows,i+1,used);
  for(const x of C.filter(x=>x.sgancio===rows[i]&&!used.has(x.aggancio))){
    const [n,c]=oracle(C,rows,i+1,new Set([...used,x.aggancio]));
    if(n+1>best[0]||(n+1===best[0]&&c+x.attesa<best[1]))best=[n+1,c+x.attesa];
  }
  return best;
}
for(let batch=0;batch<10;batch++) test('oracolo esauriente, 100 grafi casuali '+batch,()=>{
  const r=rng(182+batch); const rows=['a','b','c','d'], hs=['w','x','y','z'];
  for(let i=0;i<100;i++){
    const C=rows.flatMap(s=>hs.filter(()=>r()<.65).map(h=>e(s,h,Math.floor(r()*60))));
    const m=abbinaRotazioni(C); assert.deepEqual([m.length,cost(m)],oracle(C,rows));
    assert.equal(new Set(m.flatMap(p=>[p.sgancio,p.aggancio])).size,2*m.length);
    assert.deepEqual(m,abbinaRotazioni([...C].reverse()));
  }
});
function plan(ts, own, drivers=D){
  return {byDriver:drivers.map(d=>{const trips=ts.filter(t=>own[t.id]===d.id).map(normalizeTrip).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));return {driver:d,trips,ev:evaluate(d,trips,env,cfg)};}),unassigned:[]};
}
test('proposta a blocco: nessun viaggio perso, originale immutabile, niente tariffa o numero assegnato',()=>{
  const p=deepFreeze(plan([S(),H()],{s:'d1',h:'d2'})); const before=JSON.stringify(p);
  const out=proponiRotazioni(p,O);
  assert.equal(out.ok,true); assert.equal(out.rotazioni.length,1); assert.equal(out.assegnazioni.s,out.assegnazioni.h); assert.equal(out.massimoAbbinabile,1); assert.equal(out.daVerificare,true); assert.equal(JSON.stringify(p),before); assert.deepEqual(Object.keys(out.assegnazioni).sort(),['h','s']);
});
test('autista e orari approvati non si muovono; altro viaggio può raggiungerlo',()=>{
  const p=plan([S(),H()],{s:'d1',h:'d2'});
  const out=proponiRotazioni(p,{...O,confermati:{s:'d1'}}); assert.equal(out.rotazioni.length,1); assert.deepEqual(out.assegnazioni,{s:'d1',h:'d1'});
  assert.equal(proponiRotazioni(p,{...O,confermati:{s:'d1',h:'d2'}}).rotazioni.length,0);
  const wrong=structuredClone(p); wrong.byDriver[0].ev.per[0].end++; assert.equal(proponiRotazioni(wrong,{...O,confermati:{s:'d1'}}).ok,false);
});
test('conflitto in giornata: coppia isolata possibile, ma non inseribile senza spostare un terzo viaggio bloccato',()=>{
  const d=D.slice(0,2); const t=S('altro',{ora:'09:45',cliente:'Altro'});
  const z=S('altro2',{ora:'08:00',cliente:'Altro'});
  const p=plan([S(),H(),t,z],{s:'d1',h:'d2',altro:'d1',altro2:'d2'},d);
  const o=proponiRotazioni(p,{...O,confermati:{altro:'d1',altro2:'d2'}});
  assert.equal(o.ok,true);assert.equal(o.massimoAbbinabile,1);assert.equal(o.rotazioni.length,0); assert.deepEqual(o.assegnazioni,{s:'d1',altro:'d1',altro2:'d2',h:'d2'});
});
test('autista con attività pregressa non viene risimulato o modificato',()=>{
  const p=plan([S('s',{esec:'completato'}),H()],{s:'d1',h:'d2'});
  const o=proponiRotazioni(p,O);assert.equal(o.rotazioni.length,0);assert.deepEqual(o.assegnazioni,{s:'d1',h:'d2'});
});
test('nessun esito doppio, neppure ID speciali e input inconsistente',()=>{
  assert.throws(()=>cand([S('s'),H('s')]),/duplicato/);
  assert.throws(()=>abbinaRotazioni([e('a','a')]),/sia sgancio/);
  const p=plan([S('__proto__'),H()],{['__proto__']:'d1',h:'d2'}); const out=proponiRotazioni(p,O);assert.ok(Object.hasOwn(out.assegnazioni,'__proto__'));
  p.unassigned.push({id:'h'}); assert.throws(()=>proponiRotazioni(p,O),/assegnato e non assegnato/);
});
test('integrazione con vero planTrips: 25 autisti, richieste sintetiche, nessun effetto sul piano',()=>{
  const d=Array.from({length:25},(_,i)=>({...D[0],id:'D'+i}));
  const ts=Array.from({length:10},(_,i)=>[S('s'+i),H('h'+i)]).flat(); const p=deepFreeze(planTrips(ts,d,env,cfg));
  const o=proponiRotazioni(p,O);assert.equal(o.ok,true);assert.equal(Object.keys(o.assegnazioni).length,p.kpi.assigned);assert.equal(o.rotazioni.length,10);assert.equal(o.massimoAbbinabile,10);
  for(const v of d){const own=ts.filter(t=>o.assegnazioni[t.id]===v.id).map(normalizeTrip).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));assert.equal(evaluate(v,own,env,cfg).ok,true);}
});
test('una rotazione non può appropriarsi di un autista approvato incoerente con il piano base',()=>{
  const p=plan([S('s',{approvato:true,autista:'d2'}),H()],{s:'d1',h:'d2'});
  assert.equal(proponiRotazioni(p,O).ok,false);
});
test('un viaggio non assegnato non viene perso o promosso senza valutazione',()=>{
  const p=plan([S(),H()],{s:'d1',h:'d2'});p.unassigned.push({id:'extra',code:'CAPACITA'});
  const before=JSON.stringify(p), o=proponiRotazioni(deepFreeze(p),O);
  assert.equal(o.ok,true);assert.equal(Object.keys(o.assegnazioni).length,2);assert.equal(JSON.stringify(p),before);assert.ok(!Object.hasOwn(o.assegnazioni,'extra'));assert.deepEqual(o.nonAssegnati,['extra']);
});
test('proposta deterministica indipendente dall’ordine dei viaggi e dei driver',()=>{
  const ts=[S('s1'),H('h1'),S('s2',{ora:'09:00'}),H('h2',{ora:'11:00'})]; const own={s1:'d1',h1:'d2',s2:'d3',h2:'d4'};
  const a=proponiRotazioni(plan(ts,own),O),b=proponiRotazioni(plan([...ts].reverse(),own,[...D].reverse()),O);
  assert.deepEqual(a,b);assert.equal(a.rotazioni.length,2);
});
test('una unità Drop & Hook già combinata resta una sola unità e non partecipa al matching',()=>{
  const p=plan([S('dh',{tipo:'diretto',dh:true,riconsegna:'S'}),H()],{dh:'d1',h:'d2'});
  const o=proponiRotazioni(p,O);assert.equal(o.ok,true);assert.deepEqual(o.giaCombinati,['dh']);assert.equal(o.rotazioni.length,0);assert.deepEqual(o.assegnazioni,{dh:'d1',h:'d2'});
});
