import {createRequire} from 'node:module';import path from 'node:path';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
const [html,executablePath,outDir,playwrightPackage]=process.argv.slice(2);const {chromium,devices}=createRequire(path.resolve(playwrightPackage))('playwright');let n=0;
for(const [kind,config] of [['PC',{viewport:{width:1440,height:1000},deviceScaleFactor:1}],['Android',{...devices['Pixel 7'],viewport:{width:390,height:844},deviceScaleFactor:2}]]){
 const browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});
 try{
  const ctx=await browser.newContext({...config,locale:'it-IT',timezoneId:'Europe/Rome',offline:true}),page=await ctx.newPage(),errors=[],network=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
  await page.goto(pathToFileURL(path.resolve(html)).href);await page.locator('#schedule .move').first().waitFor();
  const verify=async(mode,assigned,pay,wait)=>{await page.locator('#mode').selectOption(mode);assert.equal(await page.locator('#status').getAttribute('data-assigned'),String(assigned));n++;assert.equal(await page.locator('#metrics').getAttribute('data-cents'),String(pay));n++;assert.equal(await page.locator('#metrics').getAttribute('data-saved'),String(wait));n++;assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));n++;};
  await verify('normale',3,3500,45);assert.match(await page.locator('#schedule').innerText(),/12:15/);n++;assert.match(await page.locator('#calibration').innerText(),/0 campioni reali/);n++;
  await page.screenshot({path:path.join(outDir,'LTS_V73_Fase9_'+kind+'.png'),fullPage:true});
  await verify('fisso',3,3500,0);assert.match(await page.locator('#schedule').innerText(),/13:00/);n++;
  await verify('revoca',2,3500,45);assert.match(await page.locator('#schedule').innerText(),/P2 · non assegnato/);n++;
  await verify('chiuso',0,0,0);await verify('assente',0,0,0);
  assert.deepEqual(errors,[]);n++;assert.deepEqual(network,[]);n++;assert.ok(await page.evaluate(()=>localStorage.length===0&&sessionStorage.length===0));n++;console.log(kind,'OK');await ctx.close();
 }finally{await browser.close();}
}
console.log('CHECKS',n);
