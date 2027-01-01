import {createRequire} from 'node:module';
import path from 'node:path';import {pathToFileURL} from 'node:url';import {readFile} from 'node:fs/promises';import assert from 'node:assert/strict';
import {parseCoppie73CSV} from '../coppieClienti73.mjs';
const [html,executablePath,outDir,pwPath]=process.argv.slice(2),{chromium,devices}=createRequire(path.resolve(pwPath))('playwright');let n=0;
for(const [kind,config] of [['PC',{viewport:{width:1440,height:1000}}],['Android',{...devices['Pixel 7'],viewport:{width:390,height:844},deviceScaleFactor:2}]]){
 const b=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process','--disable-background-networking','--disable-component-update']});
 try{
  const ctx=await b.newContext({...config,offline:true,locale:'it-IT',timezoneId:'Europe/Rome',acceptDownloads:true}),page=await ctx.newPage(),errors=[],network=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
  await page.goto(pathToFileURL(path.resolve(html)).href);
  const has=async(id,re)=>{assert.match(await page.locator('#'+id).innerText(),re);n++;},eq=async(id,v)=>{assert.equal(await page.locator('#'+id).innerText(),v);n++;},state=async s=>{assert.equal(await page.locator('#status').getAttribute('data-stato'),s);n++;},fill=async(id,v)=>{await page.locator('#'+id).fill(v);await page.locator('#'+id).dispatchEvent('change');},fit=async()=>{assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));n++;};
  await state('osservazione_separata');await eq('sum','70 min');await eq('sg','20 min');await eq('ag','50 min');await eq('gap','5 min');await has('datasetTitle',/sintetico/);await fit();
  await page.screenshot({path:path.join(outDir,'LTS_V73_Fase121_Stessa_'+kind+'.png'),fullPage:true});
  await page.locator('#geometria').selectOption('sedi_distinte');await state('osservazione_separata');await eq('gap','70 min');await eq('sum','70 min');await fit();
  await page.locator('#cliente').selectOption('Prior');await state('osservazione_separata');
  await page.screenshot({path:path.join(outDir,'LTS_V73_Fase121_Distinte_'+kind+'.png'),fullPage:true});
  await fill('idEventoAggancio','SG-DEMO');await state('da_verificare');assert.ok(await page.locator('#add').isDisabled());n++;
  await fill('idEventoAggancio','AG-DEMO');await state('osservazione_separata');
  await page.locator('#verificato').uncheck();await state('da_verificare');await page.locator('#verificato').check();
  await page.locator('#add').click();await eq('count','1');await eq('eventCount','2');await page.locator('#add').click();await has('collectionStatus',/quarantena/);await eq('count','1');
  await page.locator('#observed').click();await has('collectionStatus',/prima di cambiare/);await has('datasetTitle',/sintetico/);
  const downloading=page.waitForEvent('download');await page.locator('#export').click();const download=await downloading;const csv=await readFile(await download.path(),'utf8');const rows=parseCoppie73CSV(csv);assert.equal(rows.length,1);assert.equal(rows[0].geometriaCoppia,'sedi_distinte');assert.equal(rows[0].tipoDati,'sintetici');n+=3;
  await page.locator('#importFile').setInputFiles({name:'duplicate.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});await page.waitForFunction(()=>document.querySelector('#collectionStatus').textContent.includes('quarantena'));await eq('count','1');
  page.once('dialog',d=>d.accept());await page.locator('#resetCollection').click();await eq('count','0');
  await page.locator('#importFile').setInputFiles({name:'roundtrip.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});await page.waitForFunction(()=>document.querySelector('#count').textContent==='1');await eq('eventCount','2');
  await page.locator('#importFile').setInputFiles({name:'legacy.csv',mimeType:'text/csv',buffer:Buffer.from('tipoDati;idEvento\r\n')});await page.waitForFunction(()=>document.querySelector('#collectionStatus').textContent.includes('rifiutata'));await eq('count','1');
  page.once('dialog',d=>d.accept());await page.locator('#resetCollection').click();await page.locator('#observed').click();await has('datasetTitle',/operatore/);await state('da_verificare');assert.equal(await page.locator('#arrivoSgancio').inputValue(),'');assert.equal(await page.locator('#sedeSgancio').inputValue(),'');n+=2;
  await page.locator('#demo').click();await state('osservazione_separata');await eq('count','0');
  await page.locator('#mapProfile').click();await eq('profileCount','1');await eq('count','0');
  await page.locator('#geometria').selectOption('stessa_sede');await fill('profilo','PROFILO-STESSA');await fill('idCoppia','C2');await fill('idEventoSgancio','SG2');await fill('idEventoAggancio','AG2');
  await page.locator('#mapProfile').click();await eq('profileCount','2');await page.locator('#add').click();await eq('count','1');
  await page.locator('#importFile').setInputFiles({name:'second-profile.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});await page.waitForFunction(()=>document.querySelector('#count').textContent==='2');await eq('eventCount','4');
  const moreDownload=page.waitForEvent('download');await page.locator('#export').click();const combined=await readFile(await (await moreDownload).path(),'utf8');assert.equal(parseCoppie73CSV(combined).length,2);n++;
  page.once('dialog',d=>d.accept());await page.locator('#resetCollection').click();await eq('count','0');await eq('profileCount','0');
  await page.locator('#mapProfile').click();await eq('profileCount','1');await page.locator('#geometria').selectOption('sedi_distinte');await page.locator('#mapProfile').click();await eq('profileCount','2');
  await page.locator('#importFile').setInputFiles({name:'two-profiles.csv',mimeType:'text/csv',buffer:Buffer.from(combined)});await page.waitForFunction(()=>document.querySelector('#count').textContent==='2');await eq('eventCount','4');
  assert.deepEqual(network,[]);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(async()=>localStorage.length===0&&sessionStorage.length===0&&(await indexedDB.databases()).length===0));n+=3;console.log(kind,'OK');await ctx.close();
 }finally{await b.close();}
}
console.log('CHECKS',n);
