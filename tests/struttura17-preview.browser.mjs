import http from 'node:http';import {createRequire} from 'node:module';import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
const [chromium,out,playwright]=process.argv.slice(2),{chromium:pw}=createRequire(import.meta.url)(path.dirname(playwright)),root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const srv=http.createServer((q,r)=>{const u=new URL(q.url,'http://127.0.0.1'),f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root+'/')||!fs.existsSync(f)||!fs.statSync(f).isFile()){r.writeHead(404);r.end();return;}r.writeHead(200,{'content-type':mime[path.extname(f)]??'application/octet-stream'});r.end(fs.readFileSync(f));});await new Promise(r=>srv.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+srv.address().port+'/';let count=0;
const routes='dash torre viaggi nuovo turni cal mappa opt abbin genera clitar clienti comp intel aut porti terminal term compensi econ appren appr memv stat ind arch reg sett imp bk d1 lts norm cont inv recup risorse truck menu'.split(' ');
try{for(const [name,viewport] of [['PC',{width:1440,height:1000}],['Android',{width:390,height:844}]]){
 const b=await pw.launch({executablePath:chromium,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});
 try{
 const p=await b.newPage({viewport,locale:'it-IT',timezoneId:'Europe/Rome',serviceWorkers:'block'});const errors=[],external=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>{if(r.request().url().startsWith(url))return r.continue();external.push(r.request().url());return r.abort()});const ck=async x=>{assert.ok(await x);count++};const go=t=>p.evaluate(t=>window.__ltsGo(t),t),tab=()=>p.getAttribute('body','data-tab');
 await p.goto(url);await p.waitForFunction(()=>window.__lts?.st().ready);
 const snap=()=>p.evaluate(()=>JSON.stringify(['trips','drivers','locations','cfg','locks','plan','assign'].map(k=>window.__lts.t.S[k])));
 const initial=await snap();
 if(name==='PC'){await ck(p.locator('#tabs button:visible').count().then(n=>n===12));await p.locator('#tabs [data-t=risorse]').click();}
 else{await ck(p.locator('#tabs button:visible').count().then(n=>n===4));await p.locator('#tabs [data-t=menu]').click();await ck(p.locator('.me73-group').count().then(n=>n===4));await ck(p.locator('#morebtn').isHidden());await p.locator('.me6 [data-nav=risorse]').click();}
 await ck(tab().then(t=>t==='risorse'));
 for(const t of ['cont','inv','recup','truck','risorse']){
  await p.locator('.pl6 [data-nav='+t+']').first().click();await ck(tab().then(x=>x===t));await ck(p.locator('#tabs [aria-current=page]:visible').count().then(n=>n===1));
 }
 await go('sett');await ck(p.locator('#view [data-nav]').evaluateAll(x=>x.map(b=>b.dataset.nav).sort().join(',')==='bk,d1,imp,lts,norm'));
 for(const t of ['bk','d1','imp','norm','lts']){await go('sett');await p.locator('#view [data-nav='+t+']').click();await ck(tab().then(x=>x===t));}
 await go('imp');await ck(p.locator('#list-d').count().then(n=>n===0));await ck(p.locator('#tt-add').isVisible());await go('viaggi');await ck(p.locator('[data-qa]').count().then(n=>n===0));await p.locator('#vimp').click();await ck(p.locator('#csvf').isVisible());await ck(p.locator('#vimp').getAttribute('aria-expanded').then(x=>x==='true'));await p.locator('#vimp').click();await ck(p.locator('#csvf').count().then(n=>n===0));
 for(const t of routes){await go(t);await ck(tab().then(x=>x===t));await ck(p.locator('#view').textContent().then(x=>x.trim().length>0));}
 await ck(snap().then(s=>s===initial));
 // Add drivers through actual form, then target only exact row from its disclosure.
 await go('aut');for(const [nome,cognome,targa] of [['Demo','Uno','AA123AA'],['Demo','Due','BB234BB']]){for(const [k,v]of Object.entries({nome,cognome,targa}))await p.fill('#df [name='+k+']',v);await p.click('#d-add');await p.waitForFunction(n=>document.querySelector('#list-d').textContent.includes(n),nome+' '+cognome);}
 const one=p.locator('#list-d li',{hasText:'Demo Uno'}),two=p.locator('#list-d li',{hasText:'Demo Due'});
 await ck(one.locator('summary').isVisible());await ck(one.locator('[data-ed]').isHidden());await ck(two.locator('[data-del]').isHidden());
 await one.locator('summary').click();await ck(one.locator('[data-ed]').isVisible());await ck(two.locator('[data-ed]').isHidden());
 await p.locator('#list-d').scrollIntoViewIfNeeded();await p.screenshot({path:path.join(out,'LTS_F17_'+name+'_Gestisci.png')});
 await one.locator('[data-ed]').click();await ck(p.inputValue('#df [name=targa]').then(x=>x==='AA123AA'));await p.fill('#df [name=targa]','CC345CC');await p.click('#d-add');await p.waitForFunction(()=>document.querySelector('#list-d').textContent.includes('CC345CC'));
 await ck(one.textContent().then(s=>s.includes('CC345CC')));await ck(two.textContent().then(s=>s.includes('BB234BB')));
 await two.locator('summary').click();p.once('dialog',d=>d.dismiss());await two.locator('[data-del]').click();await ck(two.count().then(n=>n===1));
 p.once('dialog',d=>d.accept());await two.locator('[data-del]').click();await p.waitForFunction(()=>!document.querySelector('#list-d').textContent.includes('Demo Due'));await ck(one.count().then(n=>n===1));
 await p.evaluate(()=>window.__lts.flush());await p.reload();await p.waitForFunction(()=>window.__lts?.st().ready);await go('aut');await ck(one.textContent().then(s=>s.includes('CC345CC')));await ck(two.count().then(n=>n===0));
 // The port and empty-terminal lists retain separate implementation and actions.
 for(const [t,id] of [['porti','p'],['terminal','v']]){await go(t);const first=p.locator('#list-'+id+' li .manage73').first();if(await first.count()){await ck(first.locator('[data-ed]').isHidden());await first.locator('summary').click();await ck(first.locator('[data-ed]').isVisible());await first.locator('[data-ed]').click();await ck(p.locator('#'+id+'f [name=id]').inputValue().then(Boolean));}}
 await ck(errors.length===0);await ck(external.length===0);await ck(p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }finally{await b.close()}
}}finally{srv.close()}
console.log(count+' controlli navigazione/gestione Chromium PC e Android');
