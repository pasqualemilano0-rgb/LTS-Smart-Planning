/** Command line: reads explicit local inputs, prints only aggregate report.
 * No cloud API, no writes unless the caller redirects stdout. */
import {readFileSync,statSync} from 'node:fs';
import {parseOsservazioni65CSV} from '../osservazioni65-csv.mjs';
import {auditOperativo65} from '../qualita65.mjs';
import {confrontoOmbra66} from '../ombra66.mjs';
const opts=process.argv.slice(2),keys=new Set(['--manifest','--osservazioni','--piano-a','--piano-b','--tolleranza']);
try{
 const a={};
 for(let i=0;i<opts.length;i+=2){if(!keys.has(opts[i])||Object.hasOwn(a,opts[i])||!opts[i+1]||keys.has(opts[i+1]))throw Error('Argomenti non validi');a[opts[i]]=opts[i+1];}
 if(!a['--manifest']||!a['--osservazioni'])throw Error('Specificare manifest e osservazioni');
 const read=p=>{const s=statSync(p);if(!s.isFile()||s.size>64*1024*1024)throw Error('File non valido o troppo grande');return readFileSync(p,'utf8');};
 const manifest=JSON.parse(read(a['--manifest'])),path=a['--osservazioni'],raw=read(path);
 const osservazioni=/\.csv$/i.test(path)?parseOsservazioni65CSV(raw):JSON.parse(raw);
 let report;
 if(a['--piano-a']||a['--piano-b']||a['--tolleranza']){
  if(!a['--piano-a']||!a['--piano-b']||!/^\d+$/.test(a['--tolleranza']??''))throw Error('Specificare due piani e tolleranza esplicita');
  report=confrontoOmbra66({manifest,osservazioni,pianoA:JSON.parse(read(a['--piano-a'])),pianoB:JSON.parse(read(a['--piano-b'])),tolleranzaMin:Number(a['--tolleranza'])});
 }else report=auditOperativo65(manifest,osservazioni).report;
 console.log(JSON.stringify(report,null,2));
}catch(e){console.error('Audit non eseguito: '+(e instanceof SyntaxError?'JSON non valido':String(e.message).replace(/[\r\n]/g,' ').slice(0,200)));process.exitCode=1;}
