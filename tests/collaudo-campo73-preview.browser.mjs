import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';import path from 'node:path';import assert from 'node:assert/strict';
const [html,chromium,out,playwright]=process.argv.slice(2),{chromium:pw}=createRequire(import.meta.url)(path.dirname(playwright));let count=0;
for(const [name,viewport] of [['PC',{width:1280,height:920}],['Android',{width:390,height:844}]]){
 const b=await pw.launch({executablePath:chromium,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});
 try{
 const p=await b.newPage({viewport,acceptDownloads:true});await p.context().setOffline(true);const errors=[];p.on('pageerror',e=>errors.push(e.message));const check=async v=>{assert.ok(await v);count++;};
 await p.goto(pathToFileURL(path.resolve(html)).href);
 await check(p.locator('#days').textContent().then(s=>s.includes('Nessuna giornata reale')));
 await check(p.locator('#stats strong').allTextContents().then(x=>x[0]==='0 / 14'&&x[2]==='—'&&x[3]==='—'));
 await p.locator('#demo').click();await check(p.locator('#mode').textContent().then(s=>s.includes('ESEMPIO SINTETICO')));await check(p.locator('#drivers tr').count().then(n=>n===23));await check(p.locator('#days').textContent().then(s=>s.includes('25/25')&&s.includes('92%')));
 await check(p.locator('#giornoForm input').first().isDisabled());await check(p.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
 await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:path.join(out,'LTS_F14_'+name+'.png')});
 await p.locator('#live').click();await check(p.locator('#days').textContent().then(s=>s.includes('Nessuna giornata reale')));
 // Manual test-only observation, never submitted to a real system.
 const day=p.locator('#giornoForm'),fill=(f,k,v)=>f.locator('[name="'+k+'"]').fill(v);
 for(const [k,v]of Object.entries({data:'2026-11-16',riferimentoOrganico:'FIXTURE',autistiAttesi:'A01,A02',richiesteTotali:'2',richiesteAssegnate:'2',riferimentoRichieste:'FIXTURE'}))await fill(day,k,v);
 await day.locator('button').click();await check(p.locator('#days').textContent().then(s=>s.includes('0/2')));
 const turn=p.locator('#turnoForm');await turn.locator('[name=disponibilita]').selectOption('intera');await turn.locator('[name=offset]').selectOption('+01:00');
 for(const [k,v]of Object.entries({riferimento:'FIXTURE',pianoId:'FIXTURE',pianoIl:'2026-11-15T17:00',inizioTurno:'2026-11-16T07:00',previsti:'2',completatiPrevisti:'2',aggiuntivi:'0',appuntamentiValutabili:'2',puntuali:'2',kmVuotoPrevisti:'40',kmVuotoEffettivi:'35',compensoPrevistoCents:'35',compensoEffettivoCents:'35'}))await fill(turn,k,v);
 await turn.locator('[name=verificaVincoli]').selectOption('controllo_documentato');await turn.locator('button[type=submit],button:not([type])').click();await check(p.locator('#days').textContent().then(s=>s.includes('1/2')));await check(p.locator('#drivers tr').count().then(n=>n===1));
 await p.locator('#autista').selectOption('A02');await check(turn.locator('[name=previsti]').inputValue().then(v=>v===''));await turn.locator('[name=disponibilita]').selectOption('assente');await fill(turn,'riferimento','FIXTURE');await turn.locator('button[type=submit],button:not([type])').click();await check(p.locator('#stats strong').allTextContents().then(x=>x[1]==='1 / 14'));await check(p.locator('#drivers tr').count().then(n=>n===1));
 const dl=p.waitForEvent('download');await p.locator('#export').click();await check((await dl).suggestedFilename()==='LTS_pilota_osservati.json');
 await p.locator('#demo').click();await p.locator('#live').click();await check(p.locator('#days').textContent().then(s=>s.includes('2/2')));
 await p.locator('#import').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({tipoDati:'sintetici',giornate:[],turni:[]}))});await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('rifiutata'));await check(p.locator('#days').textContent().then(s=>s.includes('2/2')));
 await check(errors.length===0);
 }finally{await b.close();}
}
console.log(count+' controlli Chromium offline PC/Android superati');
