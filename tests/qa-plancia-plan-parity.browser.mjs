import http from 'node:http';import {createRequire} from 'node:module';import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
const [chromium,out,playwright]=process.argv.slice(2),{chromium:pw}=createRequire(import.meta.url)(path.dirname(playwright)),root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const srv=http.createServer((q,r)=>{const u=new URL(q.url,'http://127.0.0.1'),f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root+'/')||!fs.existsSync(f)||!fs.statSync(f).isFile()){r.writeHead(404);r.end();return;}r.writeHead(200,{'content-type':mime[path.extname(f)]??'application/octet-stream'});r.end(fs.readFileSync(f));});await new Promise(r=>srv.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+srv.address().port+'/';let count=0;
try{for(const [name,viewport] of [['PC',{width:1440,height:1000}]]){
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

 await p.locator('#genT').click();await p.waitForFunction(()=>window.__lts.t.S.plan);
 const s=await p.evaluate(()=>{const z=window.__lts.t.S;return {plan:z.plan,assign:z.assign,derived:z.derived,trips:z.trips,locks:z.locks,approval:z.approval};});
 fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(s));
 await ck(errors.length===0);await ck(external.length===0);
 }finally{await b.close()}
}}finally{srv.close()}
console.log(count+' controlli plancia Chromium PC/Android su piano reale generato con fixture');
