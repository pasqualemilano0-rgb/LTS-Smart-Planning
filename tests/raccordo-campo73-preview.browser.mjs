import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';import path from 'node:path';import assert from 'node:assert/strict';
import {demoCampo73,demoEvidenze73} from '../prototipi/collaudo-campo73/fixture.mjs';
import {esportaOsservazioni73CSV} from '../osservazioni73-csv.mjs';
const [html,chromium,out,playwright]=process.argv.slice(2),{chromium:pw}=createRequire(import.meta.url)(path.dirname(playwright));let count=0;
const fixture=demoCampo73();delete fixture.now;fixture.tipoDati='osservati';
const ev=demoEvidenze73().map(e=>({...e,tipoDati:'osservati',fonte:'operatore'}));
const csv=esportaOsservazioni73CSV({tipoDati:'osservati',righe:ev});
for(const [name,viewport] of [['PC',{width:1280,height:920}],['Android',{width:390,height:844}]]){
 const b=await pw.launch({executablePath:chromium,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});
 try{
 const p=await b.newPage({viewport,acceptDownloads:true});await p.context().setOffline(true);const errors=[],requests=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',x=>{if(/^https?:/.test(x.url()))requests.push(x.url())});const check=async v=>{assert.ok(await v);count++;};
 await p.goto(pathToFileURL(path.resolve(html)).href);
 await check(p.locator('#f8summary').textContent().then(s=>s.includes('0 eventi')));
 await p.locator('#demo').click();await check(p.locator('#f8summary').textContent().then(s=>s.includes('Esempio sintetico')&&s.includes('3 eventi')&&s.includes('2 completi')));
 await check(p.locator('#f8import').isDisabled());await check(p.locator('#f8rows tr').count().then(n=>n===3));await check(p.locator('#f8rows').textContent().then(s=>s.includes('80 min')&&s.includes('70 min')));
 await check(p.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
 if(name==='Android')await p.locator('#f8panel').scrollIntoViewIfNeeded();
 await p.screenshot({path:path.join(out,'LTS_F16_'+name+'.png')});
 await p.locator('#live').click();await check(p.locator('#f8summary').textContent().then(s=>s.includes('0 eventi')&&!s.includes('sintetico')));
 await p.locator('#f8import').setInputFiles({name:'fixture.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
 await p.waitForFunction(()=>document.querySelector('#f8status').textContent.includes('CSV valido'));
 await check(p.locator('#f8excluded').textContent().then(s=>s.includes('3 fuori campione')));
 await p.locator('#import').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
 await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('ripristinata'));
 await check(p.locator('#f8summary').textContent().then(s=>s.includes('3 eventi')&&s.includes('2 completi')));
 const mainStats=await p.locator('#stats').textContent();
 await p.locator('#f8import').setInputFiles({name:'bad.csv',mimeType:'text/csv',buffer:Buffer.from('bad')});
 await p.waitForFunction(()=>document.querySelector('#f8status').textContent.includes('rifiutata'));
 await check(p.locator('#f8rows tr').count().then(n=>n===3));
 await p.locator('#demo').click();await p.locator('#live').click();await check(p.locator('#f8rows tr').count().then(n=>n===3));
 await p.locator('#f8clear').click();await check(p.locator('#f8rows tr').count().then(n=>n===0));
 await check(p.locator('#stats').textContent().then(s=>s===mainStats));
 await check(errors.length===0);await check(requests.length===0);
 }finally{await b.close();}
}
console.log(count+' controlli Chromium offline F16 PC/Android');
