import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';import path from 'node:path';
const [html,exe,out,pw]=process.argv.slice(2),{chromium,devices}=createRequire(pw)('playwright');let n=0;
for(const [kind,cfg] of [['PC',{viewport:{width:1440,height:1000}}],['Android',{...devices['Pixel 7'],viewport:{width:390,height:844},deviceScaleFactor:2}]]){
 const b=await chromium.launch({executablePath:exe,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});try{const ctx=await b.newContext({...cfg,offline:true}),p=await ctx.newPage(),errors=[],net=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))net.push(r.url())});await p.goto(pathToFileURL(path.resolve(html)).href);const content=await p.locator('main').innerText();for(const key of [/3\.822 → 4\.257/,/3\.086 → 3\.370/,/828/,/Alternativa utile/,/Vincolo non recuperabile/,/Pausa attestata 45 min/,/Nessuna alternativa sufficiente/,/107\.600/,/Non sono autorizzazioni operative reali/]){assert.match(content,key);n++;}
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));n++;assert.deepEqual(errors,[]);assert.deepEqual(net,[]);n+=2;
 await p.screenshot({path:out+'/LTS_V73_Fase131_'+kind+'.png',fullPage:true});await ctx.close();}finally{await b.close();}
}
console.log('CHECKS',n);
