import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';import path from 'node:path';import assert from 'node:assert/strict';
import {demoMemoria73} from '../prototipi/memoria-operativa73/fixture.mjs';
import {esportaOsservazioni73CSV} from '../osservazioni73-csv.mjs';
import {CAMPI_CONTESTO73,templateContesti73} from '../memoriaOperativa73.mjs';
const [html,chromium,out,playwright]=process.argv.slice(2);
const {chromium:pw}=createRequire(import.meta.url)(path.dirname(playwright));
const fixture=demoMemoria73(),declared=fixture.righe.slice(0,1).map(r=>({...r,tipoDati:'osservati',fonte:'operatore'})),ctx=fixture.contesti.slice(0,1).map(c=>({...c,tipoDati:'osservati'}));
// Test-only fixture intentionally exercised through observed import branch, not operational data.
const data=esportaOsservazioni73CSV({tipoDati:'osservati',righe:declared,now:fixture.now}),context=templateContesti73()+ctx.map(c=>CAMPI_CONTESTO73.map(k=>c[k]).join(';')).join('\n')+'\n';
let count=0;
for(const [name,viewport] of [['PC',{width:1280,height:920}],['Android',{width:390,height:844}]]){
 const b=await pw.launch({executablePath:chromium,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});
 try{
 const p=await b.newPage({viewport,acceptDownloads:true});await p.context().setOffline(true);const errors=[];p.on('pageerror',e=>errors.push(e.message));const check=async(v)=>{assert.ok(await v);count++;};
 await p.goto(pathToFileURL(path.resolve(html)).href);
 await check(p.locator('#mode').textContent().then(s=>s.includes('DATI OSSERVATI')));
 await check(p.locator('#profiles').textContent().then(s=>s.includes('Nessun campione reale')));
 await p.locator('#demo').click();
 await check(p.locator('#mode').textContent().then(s=>s.includes('ESEMPIO SINTETICO')));
 await check(p.locator('#stats strong').allTextContents().then(x=>x.join(',')==='22,3,22,0'));
 await check(p.locator('#profiles .profile').count().then(n=>n===3));
 await check(p.locator('#events .event').count().then(n=>n===22));
 await check(p.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
 await p.evaluate(()=>window.scrollTo(0,0));
 await p.screenshot({path:path.join(out,'LTS_F135_'+name+'.png'),fullPage:false});
 await p.locator('#reset').click();await check(p.locator('#stats strong').allTextContents().then(x=>x.join(',')==='0,0,0,0'));
 await p.locator('#f8').setInputFiles({name:'fixture.csv',mimeType:'text/csv',buffer:Buffer.from(data)});
 const dl=p.waitForEvent('download');await p.locator('#template').click();await check((await dl).suggestedFilename()==='LTS_contesti_73.csv');
 await p.locator('#import').click();await p.waitForFunction(()=>document.querySelectorAll('#stats strong')[3].textContent==='1');await check(p.locator('#stats strong').allTextContents().then(x=>x.join(',')==='0,0,0,1'));
 await p.locator('#ctx').setInputFiles({name:'fixture-contesto.csv',mimeType:'text/csv',buffer:Buffer.from(context)});
 await p.locator('#import').click();await p.waitForFunction(()=>document.querySelectorAll('#stats strong')[0].textContent==='1');await check(p.locator('#stats strong').allTextContents().then(x=>x.join(',')==='1,0,1,0'));
 await check(p.locator('#profiles').textContent().then(s=>s.includes('CAMPIONE LIMITATO')));
 await p.locator('#ctx').setInputFiles({name:'bad.csv',mimeType:'text/csv',buffer:Buffer.from('bad')});await p.locator('#import').click();await p.waitForFunction(()=>document.querySelector('#error').textContent.includes('Intestazione'));await check(p.locator('#error').textContent().then(s=>s.includes('Intestazione')));
 await check(p.locator('#stats strong').allTextContents().then(x=>x.join(',')==='0,0,0,0'));
 await check(errors.length===0);
 }finally{await b.close();}
}
console.log(count+' controlli Chromium offline PC/Android superati');
