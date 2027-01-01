/** Actual built Pages candidate, isolated chromium profile, localhost only. */
import {createRequire} from 'node:module';import http from 'node:http';import {readFileSync,existsSync,statSync} from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
const [dir,executablePath,pwPath]=process.argv.slice(2),{chromium,devices}=createRequire(path.resolve(pwPath))('playwright');
const root=path.resolve(dir),mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const srv=http.createServer((q,r)=>{const u=new URL(q.url,'http://127.0.0.1'),f=path.resolve(root,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));if(!f.startsWith(root+path.sep)||!existsSync(f)||!statSync(f).isFile()){r.writeHead(404);r.end();return;}r.writeHead(200,{'content-type':mime[path.extname(f)]??'application/octet-stream'});r.end(readFileSync(f));});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;let checks=0;
try{
 for(const [kind,config] of [['PC',{viewport:{width:1440,height:1000}}],['Android',{...devices['Pixel 7'],viewport:{width:390,height:844}}]]){
  const b=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});
  try{
   const ctx=await b.newContext({...config,locale:'it-IT',timezoneId:'Europe/Rome'}),page=await ctx.newPage(),errs=[],remote=[];
   await ctx.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();remote.push(r.request().url());return r.abort();});page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>{if(m.type()==='error')console.log(kind,'console:',m.text());});page.on('requestfailed',q=>console.log(kind,'request failed:',q.url(),q.failure()?.errorText));
   await page.goto(origin+'/');await page.waitForSelector('#view h1');
   assert.ok((await page.locator('#view h1').innerText()).length>0);assert.equal(await page.evaluate(()=>window.__lts),undefined);checks++;
   const ready=await page.evaluate(()=>Promise.race([navigator.serviceWorker.ready.then(r=>({ok:true,state:r.active?.state})),new Promise(r=>setTimeout(async()=>r({ok:false,registrations:(await navigator.serviceWorker.getRegistrations()).map(x=>({installing:x.installing?.state,waiting:x.waiting?.state,active:x.active?.state})),caches:await caches.keys()}),12000))]));assert.ok(ready.ok,JSON.stringify(ready));await page.reload();await page.waitForSelector('#view h1');
   assert.ok(await page.evaluate(()=>!!navigator.serviceWorker.controller));checks++;
   const man=await page.evaluate(async()=>await (await fetch('manifest.json')).json());assert.ok(man.icons.length>=2&&man.start_url);checks++;
   assert.ok(await page.evaluate(async()=>!!await caches.match('app.js')));checks++;
   await page.evaluate(()=>new Promise((ok,ko)=>{const q=indexedDB.open('lts-f9-fixture-only',1);q.onupgradeneeded=()=>q.result.createObjectStore('k');q.onsuccess=()=>{const db=q.result,t=db.transaction('k','readwrite');t.objectStore('k').put('unchanged','id');t.oncomplete=()=>{db.close();ok();};t.onerror=ko;};q.onerror=ko;}));
   await ctx.setOffline(true);await page.reload();await page.waitForSelector('#view h1');checks++;
   const v=await page.evaluate(()=>new Promise((ok,ko)=>{const q=indexedDB.open('lts-f9-fixture-only');q.onsuccess=()=>{const db=q.result,r=db.transaction('k','readonly').objectStore('k').get('id');r.onsuccess=()=>{db.close();ok(r.result);};r.onerror=ko;};q.onerror=ko;}));assert.equal(v,'unchanged');checks++;
   assert.deepEqual(errs,[]);checks++;assert.equal(remote.filter(u=>/d1|supabase|cloudflare/i.test(u)).length,0);checks++;
   console.log(kind,'OK; remote blocked',remote.length);await ctx.close();
  }finally{await b.close();}
 }
}finally{srv.close();}
console.log('CHECKS',checks);
