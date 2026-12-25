import {createRequire} from 'node:module';import {execFileSync} from 'node:child_process';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
const [html,executablePath,pwPath,esbuild]=process.argv.slice(2),{chromium}=createRequire(path.resolve(pwPath))('playwright'),dir=await fs.mkdtemp(path.join(os.tmpdir(),'lts73-idb-fixture-'));
try{
 const bundle=path.join(dir,'probe.js');execFileSync(esbuild,[fileURLToPath(new URL('./integrata73-idb.probe.mjs',import.meta.url)),'--bundle','--platform=browser','--format=iife','--global-name=LTSProbe','--outfile='+bundle],{stdio:'pipe'});
 const b=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});
 try{const p=await b.newPage();await p.goto(pathToFileURL(path.resolve(html)).href);await p.addScriptTag({path:bundle});const r=await p.evaluate(()=>window.LTSProbe.provaIntegrataIdb73());assert.equal(r.checks,7);assert.deepEqual(r.modes,['readonly','readonly']);console.log(JSON.stringify(r));}finally{await b.close();}
}finally{await fs.rm(dir,{recursive:true,force:true});}
