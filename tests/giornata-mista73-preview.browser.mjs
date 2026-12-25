import {createRequire} from 'node:module';import path from 'node:path';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
const [html,executablePath,outDir,pwPath]=process.argv.slice(2),{chromium,devices}=createRequire(path.resolve(pwPath))('playwright');let checks=0;
for(const [kind,config] of [['PC',{viewport:{width:1440,height:1000}}],['Android',{...devices['Pixel 7'],viewport:{width:390,height:844},deviceScaleFactor:2}]]){
 const b=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});
 try{const ctx=await b.newContext({...config,offline:true,locale:'it-IT',timezoneId:'Europe/Rome'}),page=await ctx.newPage(),errors=[],network=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});await page.goto(pathToFileURL(path.resolve(html)).href);
 const eq=async(id,a,v)=>{assert.equal(await page.locator('#'+id).getAttribute(a),v);checks++;};
 const verify=async(mode,state,paid)=>{await page.locator('#scenario').selectOption(mode);await eq('status','data-stato',state);await eq('pay','data-cents',paid);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));checks++;};
 await verify('navetta_cliente','compatibile_stima','3500');await eq('nav','data-cents','1500');await eq('client','data-cents','2000');assert.match(await page.locator('#steps').innerText(),/12:10–12:55/);checks++;assert.match(await page.locator('#steps').innerText(),/16:40/);checks++;assert.equal(await page.locator('#steps .break').count(),1);checks++;await page.evaluate(()=>document.activeElement?.blur());await page.screenshot({path:path.join(outDir,'LTS_V73_Fase11_'+kind+'.png'),fullPage:true});
 await verify('cliente_navetta','compatibile_stima','3500');assert.match(await page.locator('#steps').innerText(),/17:10/);checks++;
 await verify('lungo','non_compatibile','');await verify('revoca','da_verificare','');await verify('pausa','da_verificare','');await verify('sabato','non_compatibile','');await verify('assente','non_compatibile','');await verify('tariffa','compatibile_stima','');await eq('nav','data-cents','1500');await eq('client','data-cents','');await verify('stress','non_compatibile','');
 assert.deepEqual(errors,[]);checks++;assert.deepEqual(network,[]);checks++;assert.ok(await page.evaluate(()=>localStorage.length===0&&sessionStorage.length===0));checks++;console.log(kind,'OK');await ctx.close();}finally{await b.close();}
}
console.log('CHECKS',checks);
