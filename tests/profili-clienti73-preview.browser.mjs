import {createRequire} from 'node:module';import path from 'node:path';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
const [html,executablePath,outDir,pwPath]=process.argv.slice(2),{chromium,devices}=createRequire(path.resolve(pwPath))('playwright');let checks=0;
for(const [kind,config] of [['PC',{viewport:{width:1440,height:1000}}],['Android',{...devices['Pixel 7'],viewport:{width:390,height:844},deviceScaleFactor:2}]]){
 const b=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});
 try{const ctx=await b.newContext({...config,offline:true,locale:'it-IT',timezoneId:'Europe/Rome'}),page=await ctx.newPage(),errors=[],network=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});await page.goto(pathToFileURL(path.resolve(html)).href);
 const eq=async(id,a,v)=>{assert.equal(await page.locator('#'+id).getAttribute(a),v);checks++;};
 const has=async(id,re)=>{assert.match(await page.locator('#'+id).innerText(),re);checks++;};
 const choose=async(name)=>{await page.locator('#cliente').selectOption({label:name});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));checks++;};
 await eq('status','data-stato','incompatibile_limite');await has('decl',/240/);await has('limite',/19:05/);await has('obsMeasured',/250/);await has('compenso',/Da verificare/);
 await page.screenshot({path:path.join(outDir,'LTS_V73_Fase12_'+kind+'.png'),fullPage:true});
 await choose('Mondo Convenienza');await eq('status','data-stato','da_verificare');await has('limite',/360/);
 await page.locator('#fine').fill('11:59');await page.locator('#fine').dispatchEvent('change');await eq('status','data-stato','incompatibile_limite');
 await page.locator('#reset').click();await eq('status','data-stato','da_verificare');
 await choose('De Matteis');await has('decl',/60.*attesa inclusa/);await has('trasferte',/Da verificare/);await has('obsMeasured',/70/);
 await page.locator('#accordo').check();await has('trasferte',/^1$/);await has('compenso',/Da verificare/);
 await page.screenshot({path:path.join(outDir,'LTS_V73_Fase12_Coppia_'+kind+'.png'),fullPage:true});
 await page.locator('#identita').uncheck();await has('decl',/Da verificare/);await has('trasferte',/Da verificare/);
 await choose('Prior');await has('decl',/60/);await has('trasferte',/Da verificare/);
 await choose('Altro demo');await page.locator('#scenario').selectOption('solo');await has('decl',/120/);await page.locator('#durata').fill('500');await page.locator('#durata').dispatchEvent('change');await eq('status','data-stato','incompatibile_limite');
 assert.deepEqual(errors,[]);checks++;assert.deepEqual(network,[]);checks++;assert.ok(await page.evaluate(()=>localStorage.length===0&&sessionStorage.length===0));checks++;console.log(kind,'OK');await ctx.close();}finally{await b.close();}
}
console.log('CHECKS',checks);
