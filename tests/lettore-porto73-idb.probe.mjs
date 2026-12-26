/** Run only in isolated browser test context with a uniquely named fixture DB.
 * No connection to existing app databases; delete only the DB created here. */
import {idAmbito} from '../core60.mjs';
import {conMeta} from '../lavoro.js';
import {leggiSnapshotLocale73} from '../lettorePorto73.mjs';
export async function provaIdbPorto73(){
 if(location.protocol!=='file:')throw Error('Eseguire esclusivamente dal file di test isolato');
 let checks=0;const check=(v,m)=>{if(!v)throw Error(m);checks++;};
 const scope={account:'fixture-'+crypto.randomUUID(),profilo:'test'},id=await idAmbito(scope),name='lts-sp-a-'+id,at=Date.parse('2027-01-12T10:00:00Z');
 const session={...scope,id,base:false,ready:true,bloccato:false},raw=conMeta({v:2,salvato:new Date(at).toISOString(),cfg:{},locations:[],tt:{},drivers:[],trips:[],sospesi:[],seq:10,locks:{},tomb:{},prog:{}},{rev:1,writer:'fixture'});
 const obs=[{id:'one',tipo:'booking',origine:'reale',cid:'bk',dati:{id:'bk'}},{id:'two',tipo:'nota',origine:'reale',dati:{x:'fixture non pertinente'}}];
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 try{
  await new Promise((resolve,reject)=>{const tx=db.transaction('kv','readwrite'),o=tx.objectStore('kv');o.put(raw,'w:state');o.put(obs,'m:reale-test:obs');o.put(scope,'x:ambito');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
  const readAll=()=>new Promise((resolve,reject)=>{const tx=db.transaction('kv','readonly'),o=tx.objectStore('kv'),a=o.getAllKeys(),b=o.getAll();tx.oncomplete=()=>resolve(JSON.stringify([a.result,b.result]));tx.onerror=()=>reject(tx.error);});
  const before=await readAll(),modes=[],proxy={name:db.name,transaction:(k,m)=>{modes.push(m);return db.transaction(k,m);}};
  const r=await leggiSnapshotLocale73({db:proxy,stato:()=>session,ora:()=>at});
  check(modes.join(',')==='readonly','solo transazione readonly');check(r.obs.length===1&&r.obs[0].id==='one','selezione minima osservazioni');check(r.snapshot.revisione===raw.id+':1','revisione catturata');check(await readAll()===before,'DB invariato byte logici');
  let i=0,denied=false;try{await leggiSnapshotLocale73({db:proxy,stato:()=>++i>2?{...session,ready:false}:session,ora:()=>at});}catch{denied=true;}
  check(denied,'cambio della sessione rifiutato');check(await readAll()===before,'nessuna scrittura dopo rifiuto');
  return {checks,readonly:modes,dbInvariato:true};
 }finally{
  db.close();await new Promise((resolve,reject)=>{const r=indexedDB.deleteDatabase(name);r.onsuccess=resolve;r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Fixture non eliminabile'));});
 }
}
