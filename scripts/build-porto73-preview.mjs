/** Requires an explicitly supplied local esbuild binary; no dependency
 * change or deployment. node scripts/build-porto73-preview.mjs /path/esbuild /tmp/anteprima.html */
import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const [esbuild,output,variant]=process.argv.slice(2);if(!esbuild||!output)throw Error('Specificare binario esbuild e output');
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),dir=path.join(root,variant==='completo'?'prototipi/porto73-completo':'prototipi/porto73');
const js=execFileSync(esbuild,[path.join(dir,'ui.mjs'),'--bundle','--platform=browser','--format=iife','--target=chrome110','--minify'],{encoding:'utf8',maxBuffer:10*1024*1024}).replace(/<\/script/gi,'<\\/script');
const css=await fs.readFile(path.join(dir,'stile.css'),'utf8'),html=await fs.readFile(path.join(dir,'index.html'),'utf8');
await fs.writeFile(output,html.replace('<link rel="stylesheet" href="./stile.css">',()=>'<style>'+css+'</style>').replace("script-src 'self'","script-src 'unsafe-inline'").replace('<script type="module" src="./ui.mjs"></script>',()=>'<script>'+js+'</script>'));
console.log('Anteprima autonoma costruita, nessuna pubblicazione:',output);
