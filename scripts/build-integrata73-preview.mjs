import fs from 'node:fs/promises';import {execFileSync} from 'node:child_process';import path from 'node:path';import {fileURLToPath} from 'node:url';
const [esbuild,output]=process.argv.slice(2);if(!esbuild||!output)throw Error('esbuild, output HTML');
const dir=path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))),'prototipi/integrata73'),js=execFileSync(esbuild,[path.join(dir,'ui.mjs'),'--bundle','--platform=browser','--format=iife','--target=chrome110','--minify'],{encoding:'utf8',maxBuffer:10*1024*1024}).replace(/<\/script/gi,'<\\/script'),css=await fs.readFile(path.join(dir,'style.css'),'utf8'),html=await fs.readFile(path.join(dir,'index.html'),'utf8');
await fs.writeFile(output,html.replace('/*CSS*/',()=>css).replace('/*JS*/',()=>js));
