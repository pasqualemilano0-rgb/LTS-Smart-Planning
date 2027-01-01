import test from 'node:test';
import assert from 'node:assert/strict';
import {leggiSnapshotLocale73} from '../lettorePorto73.mjs';
import {idAmbito} from '../core60.mjs';
import {conMeta} from '../lavoro.js';
const at=Date.parse('2027-01-12T10:00:00Z'),scope={account:'fixture',profilo:'test'};
const snap=()=>conMeta({v:2,salvato:'2027-01-12T10:00:00Z',cfg:{},locations:[],tt:{},drivers:[],trips:[],sospesi:[],seq:10,locks:{},tomb:{},prog:{}},{rev:1,writer:'test'});
async function setup({base=false}={}){
 const id=await idAmbito(scope),session={...scope,id,base,ready:true,bloccato:false},modes=[],keys=[],values={'w:state':snap(),'m:reale-test:obs':[{id:'o1',tipo:'booking',origine:'reale',cid:'bk',dati:{id:'bk'}},{id:'o2',tipo:'nota',origine:'reale',dati:{secret:'fixture esclusa'}},{id:'o3',tipo:'container',origine:'simulazione',dati:{id:'non valida'}},{id:'o4',tipo:'nave',origine:'reale',cid:'bk',dati:{booking:'bk',stato:'confermato'}}],'x:ambito':scope,'x:ambito-base':scope};
 const db={name:base?'lts-sp-core':'lts-sp-a-'+id,transaction(store,mode){modes.push(mode);assert.equal(store,'kv');let n=0;const tx={mode,objectStore(){return {get(k){keys.push(k);const r={};queueMicrotask(()=>{r.result=structuredClone(values[k]);r.onsuccess();if(++n===4)queueMicrotask(()=>tx.oncomplete());});return r;}};},abort(){tx.onabort?.();}};return tx;}};
 return {db,session,modes,keys,values};
}
test('una sola transazione readonly, solo stato corrente/memoria attiva e marcatori; nessun record estraneo in output',async()=>{
 const x=await setup(),before=JSON.stringify(x.values),r=await leggiSnapshotLocale73({db:x.db,stato:()=>x.session,ora:()=>at});
 assert.deepEqual(x.modes,['readonly']);assert.deepEqual(x.keys,['w:state','m:reale-test:obs','x:ambito','x:ambito-base']);assert.deepEqual(r.obs.map(o=>o.id),['o1']);assert.equal(r.navi.length,1);assert.equal(r.snapshot.tipo,'locale');assert.equal(JSON.stringify(x.values),before);
});
test('ambito base corretto, altro profilo o database non possono essere letti',async()=>{
 const x=await setup({base:true});assert.ok((await leggiSnapshotLocale73({db:x.db,stato:()=>x.session,ora:()=>at})).solaLettura);
 const y=await setup();y.db.name='lts-sp-core';await assert.rejects(leggiSnapshotLocale73({db:y.db,stato:()=>y.session,ora:()=>at}),/ambito diverso/);assert.equal(y.modes.length,0);
 const z=await setup();z.values['x:ambito']={account:'altro',profilo:'test'};await assert.rejects(leggiSnapshotLocale73({db:z.db,stato:()=>z.session,ora:()=>at}),/Marcatori/);
});
test('cambio di sessione durante transazione: risposta negata',async()=>{
 const x=await setup();let i=0;await assert.rejects(leggiSnapshotLocale73({db:x.db,stato:()=>++i>2?{...x.session,ready:false}:x.session,ora:()=>at}),/Ambito cambiato/);assert.deepEqual(x.modes,['readonly']);
});
test('stato corrotto o memoria mancante: no backup, no recupero implicito',async()=>{
 const x=await setup();x.values['w:state'].seq++;await assert.rejects(leggiSnapshotLocale73({db:x.db,stato:()=>x.session,ora:()=>at}),/non integro/);assert.ok(!x.keys.includes('w:prev'));
 const y=await setup();delete y.values['m:reale-test:obs'];await assert.rejects(leggiSnapshotLocale73({db:y.db,stato:()=>y.session,ora:()=>at}),/non integro/);
});
