import http from 'node:http';import {createRequire} from 'node:module';import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
const [chromium,out,playwright]=process.argv.slice(2),{chromium:pw}=createRequire(import.meta.url)(path.dirname(playwright)),root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const srv=http.createServer((q,r)=>{const u=new URL(q.url,'http://127.0.0.1'),f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root+'/')||!fs.existsSync(f)||!fs.statSync(f).isFile()){r.writeHead(404);r.end();return;}r.writeHead(200,{'content-type':mime[path.extname(f)]??'application/octet-stream'});r.end(fs.readFileSync(f));});await new Promise(r=>srv.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+srv.address().port+'/';let count=0;
try{for(const [name,viewport] of [['PC',{width:1440,height:1000}],['Android',{width:390,height:844}],['Android320',{width:320,height:780}]]){
 const b=await pw.launch({executablePath:chromium,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});
 try{
 const p=await b.newPage({viewport,isMobile:name!=='PC',hasTouch:name!=='PC',locale:'it-IT',timezoneId:'Europe/Rome',serviceWorkers:'block'});const errors=[],external=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>{if(r.request().url().startsWith(url))return r.continue();external.push(r.request().url());return r.abort()});const ck=async (x,label)=>{assert.ok(await x,label);count++};
 await p.clock.setFixedTime(new Date('2026-12-28T07:00:00+01:00'));await p.goto(url);await p.waitForFunction(()=>window.__lts?.st().ready);
 await p.evaluate(async()=>{
  const {t,flush}=window.__lts,S=t.S;
  S.locations.push({id:'DEP18',nome:'Deposito demo',tipo:'deposito',compagnie:['MSC'],orari:{'*':[[0,1440]]}},{id:'CLI18A',nome:'Cliente demo A',tipo:'cliente',cliente:'Cliente demo A'},{id:'CLI18B',nome:'Cliente demo B',tipo:'cliente',cliente:'Cliente demo B'});
  for(const a of S.locations){if(a.tipo==='porto')a.orari={'*':[[0,1440]]};for(const z of S.locations)if(a.id!==z.id)(S.tt[a.id]??={})[z.id]=20;}
  S.drivers=[{id:'D18A',nome:'Autista demo 01',base:'NA',formati:['40'],compagnie:[]},{id:'D18B',nome:'Autista demo 02',base:'NA',formati:['40'],compagnie:[]}];
  S.trips=[['08:00','carico','CLI18A','40',20,'2027-01-04'],['10:30','carico','CLI18B','40',null,'2027-01-04'],['13:30','carico','CLI18A','20',20,'2027-01-04'],['09:45','carico','CLI18A','40',20,'2027-01-05']].map(([ora,operazione,destinazione,formato,valore,data],i)=>({id:'F18-V'+(i+1),uid:'F18-U'+(i+1),uv:2,data,ora,operazione,tipo:'diretto',priorita:'normale',cliente:S.locations.find(x=>x.id===destinazione).cliente,compagnia:'MSC',formato,ritiro:'DEP18',destinazione,riconsegna:'NA',valore}));
  S.cfg.portService=10;S.cfg.serviceDiretto=20;S.cfg.serviceSgancio=10;S.adv=false;S.cfg.svcOk=true;S.approval=null;S.locks={};S.conf53={};t.invalidatePlan();await flush();
  window.__ltsGo('turni');
 });
 const stable=()=>p.evaluate(()=>{const s=window.__lts.t.S;return JSON.stringify([s.trips,s.plan,s.assign,s.approval,s.locks,s.conf53]);});const before=await stable();
 await ck(p.locator('.p18-order').count().then(n=>n===3),'three requests before plan');await ck(p.locator('.p18-noplan').isVisible());await ck(p.locator('#aprT').isDisabled());
 await ck(p.locator('.p18-queue').innerText().then(s=>s.includes('Cut-off da verificare')&&s.includes('Container da ritirare')));
 await p.locator('[data-p18-open=F18-V2]').click();await ck(p.getAttribute('body','data-tab').then(t=>t==='viaggi'));await ck(p.locator('#vq').inputValue().then(v=>v==='F18-V2'));await ck(stable().then(s=>s===before));
 await p.evaluate(()=>window.__ltsGo('turni'));
 const opts=await p.locator('#p18day option').evaluateAll(x=>x.map(e=>e.value));await p.locator('#p18day').selectOption(opts[1]);await ck(p.locator('.p18-order').count().then(n=>n===1));await ck(stable().then(s=>s===before));await p.locator('#p18day').selectOption(opts[0]);
 // Generate through the production control, not a fabricated plan.
 await p.locator('#genT').click();await p.waitForFunction(()=>window.__lts.t.S.plan);
 const s=await p.evaluate(()=>{const z=window.__lts.t.S;return {assigned:z.plan.byDriver.flatMap(x=>x.trips.map(t=>t.id)),unassigned:z.plan.unassigned.map(u=>u.id),date:document.querySelector('#day')?.value};});
 await ck(s.assigned.length>=2,'actual plan '+JSON.stringify(s));await ck(s.unassigned.includes('F18-V3'),'actual incompatible '+JSON.stringify(s));
 const generated=await stable();await ck(p.locator('.p18-queue').innerText().then(t=>t.includes('F18-V3')&&t.includes('Non assegnato')));await ck(p.locator('[data-un=F18-V3]').count().then(n=>n===1));
 await ck(p.locator('.p18-timeline').isVisible());await ck(p.locator('.p18-equita').innerText().then(s=>s.includes('Stime note: 1')&&s.includes('non determinabili: 1')&&s.includes('Differenza non valutabile')));await ck(p.locator('#aprT').isDisabled(),'existing blocker disables approval control');await ck(p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'width');
 if(name!=='PC'){await p.locator('.tl6').scrollIntoViewIfNeeded();await p.locator('.tl6').screenshot({path:path.join(out,'LTS_F18_'+name+'.png')});}
 else{await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:path.join(out,'LTS_F18_'+name+'.png')});}
 await p.locator('[data-un=F18-V3]').click();await ck(p.locator('#b-ed').count().then(n=>n===1));await ck(p.locator('#ed-d').count().then(n=>n===1));await ck(stable().then(x=>x===generated));
 // Switching date clears selected details, even prior-day selected.
 const days=await p.locator('#day option').evaluateAll(x=>x.map(e=>({label:e.textContent,value:e.value})));const last=days.find(x=>x.label==='2027-01-05');assert.ok(last);await p.locator('#day').selectOption(last.value);await ck(p.locator('#b-ed').count().then(n=>n===0));await ck(p.locator('[data-un=F18-V3]').count().then(n=>n===0));await ck(stable().then(x=>x===generated));
 await p.locator('#day').selectOption(days.find(x=>x.label==='2027-01-04').value);
 const card=p.locator(name==='PC'?'.tb[data-trip]:visible':'.opb[data-trip]:visible').first();await card.click();await ck(p.locator('#b-ed').count().then(n=>n===1));await ck(p.locator('#ed-d').count().then(n=>n===1));await ck(stable().then(x=>x===generated));
 await p.evaluate(async()=>{const {t,flush}=window.__lts;t.S.trips.find(t=>t.id==='F18-V2').valore=35;t.invalidatePlan();await flush();window.__ltsGo('turni')});
 await p.locator('#genT').click();await p.waitForFunction(()=>window.__lts.t.S.plan);
 await ck(p.locator('.p18-equita').innerText().then(s=>s.includes('Stime note: 2')&&s.includes('Divario')&&s.includes('15,00')),'equity complete estimate pair');
 // Resolve every actual blocker with synthetic local data; final confirmation remains operator-only.
 await p.evaluate(async()=>{const {t,flush,mem}=window.__lts;t.S.trips.find(t=>t.id==='F18-V3').formato='40';for(const loc of t.S.locations.filter(l=>['DEP18','NA'].includes(l.id)))Object.assign(loc,{compagnie:['MSC'],formati:['40'],operazioni:['ritiro_vuoto','consegna_pieno','ritiro_pieno','riconsegna_vuoto'],senzaRestrizioni:true});for(const vi of t.S.trips){const booking='QA-'+vi.id;vi.booking=booking;await mem().setCatalog('nave','cid',{id:booking,booking,nave:'Nave fixture',compagnia:'MSC',apertura:'2027-01-03T00:00',cutoff:'2027-01-06T20:00',stato:'confermato'},'reale')}for(const id of ['QA-TRL-1','QA-TRL-2'])await mem().setCatalog('risorsa','cid',{id,kind:'semirimorchio',formati:['40'],indisponibile:[]},'reale');t.invalidatePlan();await flush();window.__ltsGo('turni')});
 await p.locator('#genT').click();await p.waitForFunction(()=>window.__lts.t.S.plan);
 await ck(p.locator('#aprT').isEnabled(),'valid plan button must be enabled: '+await p.locator('.al.bad').allTextContents());
 const ready=await stable();p.once('dialog',d=>d.dismiss());await p.locator('#aprT').click();await ck(stable().then(s=>s===ready),'cancel confirmation preserves state');
 p.once('dialog',d=>d.accept());await p.locator('#aprT').click();await ck(p.evaluate(()=>!!window.__lts.t.S.approval),'explicit confirmation');await ck(p.locator('#aprT').isDisabled(),'already approved disabled');
 await ck(errors.length===0,'no page errors '+errors.join(';'));await ck(external.length===0);
 }finally{await b.close()}
}}finally{srv.close()}
console.log(count+' controlli plancia Chromium PC/Android su piano reale generato con fixture');
