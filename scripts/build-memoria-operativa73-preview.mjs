import fs from 'node:fs/promises';import {execFileSync} from 'node:child_process';import path from 'node:path';import {fileURLToPath} from 'node:url';
const [esbuild,out]=process.argv.slice(2);if(!esbuild||!out)throw Error('esbuild, HTML');
const dir=path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))),'prototipi/memoria-operativa73');
const js=execFileSync(esbuild,[path.join(dir,'ui.mjs'),'--bundle','--platform=browser','--format=iife','--target=chrome110','--minify'],{encoding:'utf8',maxBuffer:10*1024*1024}).replace(/<\/script/gi,'<\\/script');
const html=await fs.readFile(path.join(dir,'index.html'),'utf8');await fs.writeFile(out,html.replace('/*JS*/',()=>js));
