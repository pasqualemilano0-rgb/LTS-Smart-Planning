import http from 'node:http';import {createRequire} from 'node:module';import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
const [chromium,out,playwright]=process.argv.slice(2),{chromium:pw}=createRequire(import.meta.url)(path.dirname(playwright)),root=path.dirname(path.dirname(fileURLToPath(import.meta.url))), mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const srv=http.createServer((q,r)=>{const u=new URL(q.url,'http://127.0.0.1'),f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root+'/')||!fs.existsSync(f)||!fs.statSync(f).isFile()){r.writeHead(404);r.end();return;}r.writeHead(200,{'content-type':mime[path.extname(f)]??'application/octet-stream'});r.end(fs.readFileSync(f));});await new Promise(r=>srv.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+srv.address().port+'/';let count=0;
try {
for(const [name,viewport] of [['PC',{width:1280,height:920}],['Android',{width:390,height:844}]]){
 const b=await pw.launch({executablePath:chromium,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});
 try{
 const p=await b.newPage({viewport,locale:'it-IT',timezoneId:'Europe/Rome',serviceWorkers:'block'});const errors=[],external=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>{if(r.request().url().startsWith(url))return r.continue();external.push(r.request().url());return r.abort();});
 const ck=async(v,label)=>{assert.ok(await v,label);count++;};
 await p.clock.setFixedTime(new Date('2026-12-27T09:00:00+01:00'));await p.goto(url);await p.waitForFunction(()=>window.__lts?.st().ready);
 await p.evaluate(async()=>{
  const {t,flush}=window.__lts,S=t.S;
  S.locations.push({id:'MAG15',nome:'Piazzale demo',tipo:'cliente',cliente:'Piazzale demo'},{id:'DEP15',nome:'Terminal demo',tipo:'deposito',compagnie:['MSC'],orari:{'*':[[0,1440]]}},{id:'CLI15',nome:'Cliente demo',tipo:'cliente',cliente:'Cliente demo'});
  for(const a of S.locations){if(a.tipo==='porto')a.orari={'*':[[0,1440]]};for(const z of S.locations)if(a.id!==z.id)(S.tt[a.id]??={})[z.id]=10;}
  S.drivers=[{id:'D15',nome:'Autista demo',base:'NA',formati:['20','40','40HC','45'],compagnie:[]}];
  S.trips=['08:00','10:30','13:30'].map((ora,i)=>({id:'F15-V'+(i+1),uid:'F15-U'+(i+1),uv:2,data:'2027-01-04',ora,operazione:'carico',tipo:'diretto',priorita:'normale',cliente:i<2?'Piazzale demo':'Cliente demo',servizio:i<2?'Lavorato Porto':'Trasferta',compagnia:'MSC',formato:'40',ritiro:'DEP15',destinazione:i<2?'MAG15':'CLI15',riconsegna:'NA',valore:i<2?null:20}));
  S.cfg.portService=10;S.cfg.serviceDiretto=20;S.cfg.serviceSgancio=10;S.adv=false;S.cfg.svcOk=true;S.approval=null;S.locks={};S.conf53={};t.invalidatePlan();await flush();window.__lts.gen();
 });
 const snap=await p.evaluate(async()=>{const {snapshotFasce15}=await import('./real.js'),S=window.__lts.t.S;return {p:S.plan?.byDriver.map(x=>[x.driver.id,x.trips.map(t=>[t.id,t.uid])]),snap:snapshotFasce15(S,window.__lts.hash(),'2026-12-27')};});
 await ck(snap.snap.giornate.length===1,'one day '+JSON.stringify(snap));
 await ck(snap.snap.giornate[0].righe.length===3,'three moves '+JSON.stringify(snap));
 await ck(snap.snap.giornate[0].problemi.length===0,'no scope problem '+JSON.stringify(snap.snap.giornate[0].problemi));
 const stable=()=>p.evaluate(()=>{const s=window.__lts.t.S;return JSON.stringify([s.trips,s.plan,s.assign,s.approval,s.locks,s.conf53]);});const before=await stable();
 await p.evaluate(()=>{window.__ltsGo('torre');document.querySelector('[data-t8m="equita"]').click();});await p.locator('#f15-panel > summary').click();await p.waitForSelector('#f15-form');
 await ck(p.locator('#f15-form [data-f15-row]').count().then(n=>n===3),'three controls');
 const f=p.locator('#f15-form');await ck(f.locator('[name=c0]').inputValue().then(v=>v===''),'no class inferred');
 const cl=['porto_M','porto_M','trasferta'];for(let i=0;i<3;i++){await f.locator('[name=c'+i+']').selectOption(cl[i]);await f.locator('[name=r'+i+']').fill('FIXTURE-'+i);}await f.locator('[name=i2]').fill('20');
 await f.locator('[name=stM]').selectOption('non_contabilizzata');await f.locator('[name=rfM]').fill('FIXTURE-M');await f.locator('[name=extra]').fill('0');await f.locator('[name=extraRef]').fill('FIXTURE-EXTRA');await f.locator('[name=tariffeSeparate]').check();
 await f.locator('button[type=submit]').click();await ck(p.locator('#f15-out').innerText().then(s=>s.includes('35,00')&&s.includes('15,00')&&s.includes('20,00')&&s.includes('2 movimenti porto')),'€35 base once');
 await ck(stable().then(s=>s===before),'plan unchanged');
 await ck(p.evaluate(()=>document.documentElement.scrollWidth===innerWidth),'layout no overflow');
 await p.locator('#f15-out').scrollIntoViewIfNeeded();await p.locator('#f15-out').screenshot({path:path.join(out,'LTS_F152_'+name+'.png')});
 await f.locator('[name=stM]').selectOption('gia_contabilizzata');await ck(p.locator('#f15-out').innerText().then(s=>s.includes('Compila le attestazioni')),'changing declaration invalidates result');await f.locator('button[type=submit]').click();
 await ck(p.locator('#f15-out').innerText().then(s=>s.includes('Porto non ancora contabilizzato')&&s.includes('0,00')&&s.includes('35,00')),'already credited excluded');await ck(stable().then(s=>s===before),'still unchanged');
 await f.locator('[name=r0]').fill('');await f.locator('button[type=submit]').click();await ck(p.locator('#f15-out').innerText().then(s=>s.includes('Classificazione o riferimento mancante')),'source missing');
 // A new plan fingerprint invalidates entered attestations. No live state changes from this UI.
 await p.evaluate(()=>{const {S}=window.__lts.t;S.trips[0].ora='08:10';window.__lts.t.invalidatePlan();window.__lts.gen();window.__ltsGo('torre');document.querySelector('[data-t8m="equita"]').click();});
 await ck(p.locator('#f15-panel').innerText().then(s=>s.includes('attestazioni precedenti azzerate')||s.includes('Genera prima un piano')),'stale review cleared');
 await ck(errors.length===0,'no JS exceptions '+JSON.stringify(errors));await ck(external.length===0,'no external traffic');
 }finally{await b.close()}
}
}finally{srv.close();}
console.log(count+' controlli Chromium PC/Android su piano generato dalla app, solo shadow');
