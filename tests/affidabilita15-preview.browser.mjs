import http from 'node:http';import {createRequire} from 'node:module';import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
const [chromium,out,playwright]=process.argv.slice(2),{chromium:pw}=createRequire(import.meta.url)(path.dirname(playwright)),root=path.dirname(path.dirname(fileURLToPath(import.meta.url))), mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const srv=http.createServer((q,r)=>{const u=new URL(q.url,'http://127.0.0.1'),f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root+'/')||!fs.existsSync(f)||!fs.statSync(f).isFile()){r.writeHead(404);r.end();return;}r.writeHead(200,{'content-type':mime[path.extname(f)]??'application/octet-stream'});r.end(fs.readFileSync(f));});await new Promise(r=>srv.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+srv.address().port+'/';let count=0;
try {
for(const [name,viewport] of [['PC',{width:1280,height:920}],['Android',{width:390,height:844}]]){
 const b=await pw.launch({executablePath:chromium,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});
 try{
 const p=await b.newPage({viewport,locale:'it-IT',timezoneId:'Europe/Rome',serviceWorkers:'block'});const errors=[],external=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>{if(r.request().url().startsWith(url))return r.continue();external.push(r.request().url());return r.abort();});
 const ck=async x=>{assert.ok(await x);count++;};
 await p.goto(url);await p.waitForFunction(()=>window.__lts?.st().ready);await p.evaluate(()=>window.__ltsGo('imp'));await p.waitForSelector('#tt-add');
 await ck(p.locator('#tt-same').isChecked());await ck(p.locator('#tt-back').isDisabled());
 const loc=await p.evaluate(()=>{const s=window.__lts.t.S,a=[{id:'D15A',nome:'Sede demo A',tipo:'cliente'},{id:'D15B',nome:'Sede demo B',tipo:'cliente'}];s.locations.push(...a);window.__lts.t.R();return a.map(x=>({id:x.id,nome:x.nome}));});
 const enter=async (a,b,forward,back)=>{await p.fill('#tt-a',a);await p.fill('#tt-b',b);await p.fill('#tt-m',String(forward));if(await p.locator('#tt-same').isChecked())await p.uncheck('#tt-same');await p.fill('#tt-back',String(back));await p.click('#tt-add');};
 await enter(loc[0].nome,loc[1].nome,60,90);
 const vals=()=>p.evaluate(([a,b])=>[window.__lts.t.S.tt?.[a.id]?.[b.id],window.__lts.t.S.tt?.[b.id]?.[a.id]],loc);
 await p.waitForFunction(([a,b])=>window.__lts.t.S.tt?.[a.id]?.[b.id]===60&&window.__lts.t.S.tt?.[b.id]?.[a.id]===90,loc);
 await ck(vals().then(x=>x.join(',')==='60,90'));await p.waitForFunction(()=>Array.from(document.querySelectorAll('section.card')).find(x=>x.textContent.includes('Percorrenze tra luoghi'))?.textContent.includes('90'));await ck(p.locator('section.card').filter({hasText:'Percorrenze tra luoghi'}).textContent().then(s=>s.includes('Andata min')&&s.includes('Ritorno min')&&s.includes('90')));
 await ck(p.locator('section.card').filter({hasText:'Navetta legacy'}).innerText().then(s=>s.includes('non applicato')));
 await p.evaluate(()=>window.__lts.flush());await p.reload();await p.waitForFunction(()=>window.__lts?.st().ready);await p.evaluate(()=>window.__ltsGo('imp'));await p.waitForSelector('#tt-add');
 await ck(vals().then(x=>x.join(',')==='60,90'));await ck(p.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
 const card=p.locator('section.card').filter({hasText:'Percorrenze tra luoghi'});await card.scrollIntoViewIfNeeded();await card.screenshot({path:path.join(out,'LTS_F15_'+name+'_Percorrenze.png')});
 // Change the opposite order; preserve one pair and values after reopening.
 await enter(loc[1].nome,loc[0].nome,75,55);
 await p.waitForFunction(([a,b])=>window.__lts.t.S.tt?.[a.id]?.[b.id]===55&&window.__lts.t.S.tt?.[b.id]?.[a.id]===75,loc);
 await ck(vals().then(x=>x.join(',')==='55,75'));await p.evaluate(()=>window.__lts.flush());await p.reload();await p.waitForFunction(()=>window.__lts?.st().ready);await p.evaluate(()=>window.__ltsGo('imp'));await ck(vals().then(x=>x.join(',')==='55,75'));
 // New plan guard and date-specific calendar in the same live modules.
 await ck(p.evaluate(async()=>{const {cfgEconomiaOperativa}=await import('./real.js');return cfgEconomiaOperativa({navettaValue:54}).navettaValue===0;}));
 await ck(p.evaluate(async()=>{const {statoOrarioPiazzale}=await import('./magazzino64.mjs');return statoOrarioPiazzale({locations:[{id:'P'}]},Date.parse('2027-01-02T14:00:00+01:00'),'P').stato==='chiuso';}));
 await p.evaluate(()=>window.__ltsGo('turni'));await p.locator('#adv-tools > summary').click();await ck(p.locator('#pd53').innerText().then(s=>s.includes('Non correggono le percorrenze')));
 await ck(errors.length===0);await ck(external.length===0);
 }finally{await b.close()}
}
}finally{srv.close();}
console.log(count+' controlli Chromium PC/Android, IndexedDB locale, nessuna richiesta esterna');
