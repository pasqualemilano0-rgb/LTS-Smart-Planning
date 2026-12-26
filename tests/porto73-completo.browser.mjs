import {createRequire} from 'node:module';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs/promises';
const [html,executablePath,outDir,playwrightPackage]=process.argv.slice(2);if(!html||!executablePath||!outDir)throw Error('Uso: node tests/porto73-preview.browser.mjs anteprima.html chromium cartella [playwright/package.json]');
const require=createRequire(playwrightPackage?path.resolve(playwrightPackage):import.meta.url);
await fs.mkdir(outDir,{recursive:true});
const {chromium,devices}=require('playwright');
const assert=(x,m)=>{if(!x)throw Error(m)};

const url=pathToFileURL(path.resolve(html)).href;
let checks=0;
for(const [kind,config] of [['PC',{viewport:{width:1440,height:1000},deviceScaleFactor:1}],['Android',{...devices['Pixel 7'],viewport:{width:390,height:844},deviceScaleFactor:2}]]){
  const browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});
  try{
  const ctx=await browser.newContext({...config,locale:'it-IT',timezoneId:'Europe/Rome'}),page=await ctx.newPage(),errs=[],network=[];
  page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>{if(m.type()==='error')errs.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
  await page.goto(url);await page.locator('#state').waitFor();
  await page.getByText('Proposta convalidata nello snapshot demo',{exact:false}).waitFor();
  assert((await page.locator('#metrics').innerText()).includes('6 / 6'),'richieste totali '+kind);checks++;
  assert((await page.locator('#metrics').innerText()).includes('4 / 4'),'porto '+kind);checks++;
  assert((await page.locator('#metrics').innerText()).includes('60'),'compenso '+kind);checks++;
  for(const label of ['Ritiro vuoto → viaggio','Ritiro pieno → magazzino','Consegna pieno precedente']){assert((await page.locator('#content').innerText()).includes(label),label+' '+kind);checks++;}
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+kind);checks++;
  await page.screenshot({path:path.join(outDir,'LTS_V73_Fase3_'+kind+'.png'),fullPage:true});
  await page.getByRole('button',{name:'Base convalidata'}).click();assert((await page.locator('#content').innerText()).includes('Base convalidata'),'base '+kind);checks++;
  assert((await page.locator('#content').innerText()).includes('35'),'€35 base '+kind);checks++;
  if(kind==='Android')await page.screenshot({path:path.join(outDir,'LTS_V73_Fase3_Android_Base.png'),fullPage:true});
  await page.getByRole('button',{name:'Da verificare'}).click();assert((await page.locator('#content').innerText()).includes('Controlli e fonti'),'diagnostic '+kind);checks++;
  for(const [scenario,expected,result] of [['revoca','1 consegna bloccata','5 / 6'],['cutoff','1 consegna bloccata','5 / 6'],['capienza','2 consegne bloccate','4 / 6'],['sabato','Extra sabato porto da verificare','4 / 6'],['stale','NO-GO','Non disponibile']]){
   await page.locator('#scenario').selectOption(scenario);await page.locator('#generate').click();
   assert((await page.locator('#state').innerText()).includes(expected),scenario+' '+kind);checks++;
   assert((await page.locator('#metrics').innerText()).includes(result),scenario+' metrics '+kind);checks++;
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+scenario+' '+kind);checks++;
   if(scenario==='sabato'){assert((await page.locator('#metrics').innerText()).includes('Da verificare'),'extra sabato non inventato');checks++;if(kind==='Android')await page.screenshot({path:path.join(outDir,'LTS_V73_Fase3_Android_Sabato.png'),fullPage:true});}
   if(scenario==='revoca'){await page.getByRole('button',{name:'Da verificare'}).click();assert((await page.locator('#content').innerText()).includes('Ritiro non autorizzato'),'revoca motivo');checks++;
    if(kind==='Android')await page.screenshot({path:path.join(outDir,'LTS_V73_Fase3_Android_Verifiche.png'),fullPage:true});}
  }
  await page.locator('#scenario').selectOption('altri');await page.locator('#generate').click();assert((await page.locator('#metrics').innerText()).includes('6 / 6'),'altri ritiri '+kind);checks++;
  assert((await page.locator('#content').innerText()).includes('Ritiro pieno → viaggio')&&(await page.locator('#content').innerText()).includes('Ritiro vuoto → magazzino'),'altri tipi '+kind);checks++;
  if(kind==='Android')await page.screenshot({path:path.join(outDir,'LTS_V73_Fase3_Android_Altri_Ritiri.png'),fullPage:true});
  await page.locator('#scenario').selectOption('normale');await page.locator('#generate').click();assert((await page.locator('#metrics').innerText()).includes('6 / 6'),'recupero '+kind);checks++;
  assert(errs.length===0,'errori browser '+kind+': '+errs);checks++;
  assert(network.length===0,'richieste di rete '+kind+': '+network);checks++;
  assert(await page.evaluate(()=>localStorage.length===0&&sessionStorage.length===0),'storage '+kind);checks++;
  console.log(kind+' OK: '+JSON.stringify({network,errs,viewport:config.viewport}));await ctx.close();
  }finally{await browser.close();}
 }
console.log('CHECKS',checks);
