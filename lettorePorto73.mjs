/** Optional read-only boundary for the already-open local profile database.
 * No open(), migration, transaction write, fallback to backup, sync or network.
 * Host must pass its current session getter and the existing IDBDatabase.
 * Tested only against isolated synthetic archives in this phase. */
import {idAmbito,NOME_CORE,verifica,verificaMemoria} from './core60.mjs';
import {CHIAVI,VERSIONE,sanitize,somma} from './lavoro.js';
const scope=s=>({account:s.account??null,profilo:s.profilo});
const same=(a,b)=>a?.account===b.account&&a?.profilo===b.profilo;
const valid=s=>s?.ready===true&&!s.bloccato&&typeof s.base==='boolean'&&typeof s.id==='string'&&typeof s.profilo==='string'&&/^[a-z0-9_-]{0,40}$/.test(s.profilo)&&(s.account==null||typeof s.account==='string');
function readOnly(db,keys){
 return new Promise((resolve,reject)=>{
  let tx;try{tx=db.transaction('kv','readonly');}catch(e){reject(e);return;}
  if(tx.mode!=='readonly'){try{tx.abort();}catch{}reject(Error('Transazione non di sola lettura'));return;}
  const values=Object.create(null);
  tx.oncomplete=()=>resolve(values);tx.onerror=()=>reject(tx.error??Error('Lettura non riuscita'));tx.onabort=()=>reject(tx.error??Error('Lettura annullata'));
  try{const store=tx.objectStore('kv');for(const k of keys){const r=store.get(k);r.onsuccess=()=>{values[k]=r.result;};r.onerror=()=>reject(r.error??Error('Record non leggibile'));}}
  catch(e){try{tx.abort();}catch{}reject(e);}
 });
}
export async function leggiSnapshotLocale73({db,stato,ora}){
 if(typeof stato!=='function'||typeof ora!=='function'||!db?.transaction)throw Error('Host di lettura non valido');
 const s0=stato();if(!valid(s0))throw Error('Sessione non pronta o bloccata');
 const atteso=scope(s0),id=await idAmbito(atteso),base=s0.base,check=()=>{const s=stato();return valid(s)&&s.base===base&&s.id===id&&same(scope(s),atteso);};
 if(s0.id!==id||db.name!==(base?NOME_CORE:'lts-sp-a-'+id)||!check())throw Error('Snapshot di ambito diverso');
 const keyState='w:'+CHIAVI.stato,keyObs='m:reale'+(atteso.profilo?'-'+atteso.profilo:'')+':obs';
 const captureStart=ora();if(!Number.isSafeInteger(captureStart))throw Error('Ora di cattura non valida');
 const read=await readOnly(db,[keyState,keyObs,'x:ambito','x:ambito-base']);
 if(!check())throw Error('Ambito cambiato durante la lettura');
 if(base?!same(read['x:ambito-base'],atteso)||(read['x:ambito']!=null&&!same(read['x:ambito'],atteso)):!same(read['x:ambito'],atteso))throw Error('Marcatori archivio incoerenti');
 const raw=read[keyState],obs=read[keyObs];
 if(!raw||raw.v!==VERSIONE||typeof raw.sum!=='string'||raw.sum!==somma(raw)||!Number.isSafeInteger(raw.rev)||raw.rev<1||typeof raw.id!=='string'||verifica(raw).length||verificaMemoria(obs).length)throw Error('Snapshot attuale non integro: nessun fallback automatico');
 // sanitize on a copy honors existing revocation; no repair in the database
 // and no reconstructing a suspended trip from external data.
 const S=sanitize(raw),captureEnd=ora();
 if(!S||!Number.isSafeInteger(captureEnd)||captureEnd<captureStart||captureEnd-captureStart>300000)throw Error('Snapshot non coerente o lettura scaduta');
 if(S.trips.length!==raw.trips.length||S.sospesi.length!==(raw.sospesi??[]).length||[...S.trips,...S.sospesi].some(t=>![...raw.trips,...(raw.sospesi??[])].some(x=>x.uid===t.uid&&x.id===t.id)))throw Error('Snapshot richiede riparazione o revoca: non pianificare');
 const relevant=obs.filter(o=>o.origine==='reale'&&['container','booking','nave'].includes(o.tipo)),latest=new Map();
 for(const o of relevant.filter(o=>o.tipo==='nave')){if(typeof o.cid==='string')latest.set(o.cid,o);}
 const navi=[...latest.values()].filter(o=>!o.annullata&&o.dati).map(o=>structuredClone(o.dati));
 if(!check())throw Error('Ambito cambiato dopo la lettura');
 return {S,obs:structuredClone(relevant.filter(o=>o.tipo!=='nave')),navi,snapshot:{tipo:'locale',completo:true,revisione:raw.id+':'+raw.rev,osservatoIl:new Date(captureEnd).toISOString()},now:captureEnd,solaLettura:true};
}
