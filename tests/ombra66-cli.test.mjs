import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
test('CLI demo end-to-end: aggregati senza alias, 25 autisti sintetici, supporto comune separato',()=>{
 const path=mkdtempSync(join(tmpdir(),'ombra66-'));
 try{
  execFileSync(process.execPath,[resolve('tests/genera-ombra66.mjs'),path]);
  const raw=execFileSync(process.execPath,[resolve('scripts/ombra66.mjs'),'--manifest',join(path,'manifest.json'),'--osservazioni',join(path,'osservazioni.csv'),'--piano-a',join(path,'pianoA.json'),'--piano-b',join(path,'pianoB.json'),'--tolleranza','15'],{encoding:'utf8'});
  const r=JSON.parse(raw);assert.equal(r.tipoDati,'sintetici');assert.equal(r.qualita.autisti,25);assert.equal(r.eligible,50);assert.equal(r.pairs,40);assert.equal(r.esclusioni.AUTISTA_DIVERSO_NON_CONTROFATTUALE,10);assert(!raw.includes('V001'));assert.equal(r.rilascio,'NON_DETERMINABILE_DA_CONFRONTO_OSSERVAZIONALE');
  const err=spawnSync(process.execPath,[resolve('scripts/ombra66.mjs'),'--manifest',join(path,'manifest.json'),'--osservazioni',join(path,'osservazioni.csv'),'--piano-a',join(path,'pianoA.json')],{encoding:'utf8'});
  assert.equal(err.status,1);assert.equal(err.stdout,'');
 }finally{rmSync(path,{recursive:true,force:true});}
});
