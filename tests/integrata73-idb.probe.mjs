import {idAmbito} from '../core60.mjs';
import {conMeta} from '../lavoro.js';
import {propostaIntegrataLocale73} from '../integrata73.mjs';
import {fixtureIntegrata73} from '../prototipi/integrata73/fixture.mjs';
export async function provaIntegrataIdb73(){
 if(location.protocol!=='file:')throw Error('Solo fixture file isolata');
 let checks=0;const check=(v,m)=>{if(!v)throw Error(m);checks++;};
 const x=fixtureIntegrata73('fisso'),f=x.fonte,scope={account:'fixture-'+crypto.randomUUID(),profilo:'test'},id=await idAmbito(scope),name='lts-sp-a-'+id,at=f.now,session={...scope,id,base:false,ready:true,bloccato:false};
 const raw=conMeta({v:2,salvato:new Date(at).toISOString(),cfg:{},locations:[],tt:{},drivers:f.S.drivers.slice(0,1),trips:[],sospesi:[],seq:10,locks:{},tomb:{},prog:{}},{rev:1,writer:'fixture'});
 const db=await new Promise((ok,ko)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(r.result);r.onerror=()=>ko(r.error);});
 try{
  await new Promise((ok,ko)=>{const t=db.transaction('kv','readwrite'),o=t.objectStore('kv');o.put(raw,'w:state');o.put([],'m:reale-test:obs');o.put(scope,'x:ambito');t.oncomplete=ok;t.onerror=ko;});
  const all=()=>new Promise((ok,ko)=>{const t=db.transaction('kv','readonly'),o=t.objectStore('kv'),a=o.getAllKeys(),b=o.getAll();t.oncomplete=()=>ok(JSON.stringify([a.result,b.result]));t.onerror=ko;});
  const before=await all(),modes=[],proxy={name:db.name,transaction:(k,m)=>{modes.push(m);return db.transaction(k,m);}};
  const configurazione={...f,posizioni:[],selezioni:[],ritiriPorto:[]}; // source fields here MUST be overridden by actual archive, which is empty
  const args={configurazione,input:{maxTentativi:0},calendario:x.calendario,lettura:{db:proxy,stato:()=>session,ora:()=>at}};
  const r=await propostaIntegrataLocale73(args);
  check(r.ok,r.motivo);check(r.riepilogoFasi.assegnati===0,'fonte iniettata non deve prevalere');check(r.revisione===raw.id+':1','revisione effettiva');check(modes.join(',')==='readonly','transazione unica readonly');check(await all()===before,'DB invariato');
  let i=0;const bad=await propostaIntegrataLocale73({...args,lettura:{...args.lettura,stato:()=>++i>3?{...session,profilo:'altro'}:session}});
  check(!bad.ok&&bad.proposta===null,'sessione cambiata: no proposta');check(await all()===before,'DB invariato dopo revoca');
  return {checks,modes};
 }finally{db.close();await new Promise((ok,ko)=>{const r=indexedDB.deleteDatabase(name);r.onsuccess=ok;r.onerror=()=>ko(r.error);r.onblocked=()=>ko(Error('fixture bloccata'));});}
}
