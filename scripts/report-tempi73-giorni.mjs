import fs from 'node:fs/promises';import assert from 'node:assert/strict';import {generaGiornoTempi73} from '../tests/benchmark-tempi73-giorni.mjs';
const [previousPath,confirmedPath,out,csv]=process.argv.slice(2);if(!csv)throw Error('previous, confirmed, summary, csv');
const read=async p=>JSON.parse(await fs.readFile(p,'utf8')).sort((a,b)=>a.seed-b.seed);
const previous=await read(previousPath),confirmed=await read(confirmedPath),modes=['baseline','prudente','favorevole'];assert.equal(previous.length,400);assert.equal(confirmed.length,400);
const sum=(rs,f)=>rs.reduce((n,r)=>n+f(r),0),keys=Object.keys(previous[0].baseline);
for(let i=0;i<400;i++){assert.equal(previous[i].seed,90000+i);assert.equal(confirmed[i].seed,previous[i].seed);assert.equal(confirmed[i].demand,previous[i].demand);assert.equal(previous[i].depositiConfermati,false);assert.equal(confirmed[i].depositiConfermati,true);}
function aggregate(rows){
 const isMixed=r=>!r.sab&&r.preview?.cents===3500,depositi=['Intercarrier','Miele','Trasco','NCT'];
 const result={demand:sum(rows,r=>r.demand),days:rows.length,feriali:rows.filter(r=>!r.sab).length,sabati:rows.filter(r=>r.sab).length,invalidGroups:sum(rows,r=>r.invalidGroups),invalidDays:rows.filter(r=>r.invalidGroups).length,affected:sum(rows,r=>r.affected),sct:{richieste:sum(rows,r=>r.sct.richieste),compatibili:sum(rows,r=>r.sct.compatibili)},preview:(rows.find(r=>isMixed(r)&&r.preview.rows.some(t=>depositi.includes(t.from)||depositi.includes(t.to)))??rows.find(isMixed))?.preview??null};
 for(const mode of modes){const a=Object.fromEntries(keys.map(k=>[k,sum(rows,r=>r[mode][k])])),wk=rows.filter(r=>!r.sab),sa=rows.filter(r=>r.sab),avg=xs=>sum(xs,r=>r[mode].cents)/sum(xs,r=>r[mode].available)/100;result[mode]={...a,unassigned:result.demand-a.assigned,quotaAssegnata:a.assigned/result.demand,ferialeMedia:avg(wk),sabatoMedia:avg(sa),proiezioneBase21piu2:21*avg(wk)+2*avg(sa),vuotoPerMovimento:a.emptyKm/a.assigned};}
 return result;
}
const requires=Array.from({length:400},(_,i)=>generaGiornoTempi73(i).trips).flat().filter(t=>['IC','MI','TR','NC'].some(d=>t.ritiro===d||t.riconsegna===d)).length;
const summary={tipo:'simulazione sintetica',giornate:400,autisti:25,metodo:'assegnazione deterministica su flotta, piano72 verifica senza ricerca aggiuntiva',richiesteConDeposito:requires,previous:aggregate(previous),confirmed:aggregate(confirmed)};
await fs.writeFile(out,JSON.stringify(summary,null,2));
const rows=[['seme','sabato','depositi_confermati','richieste','profilo',...keys].join(';')];for(const rs of [previous,confirmed])for(const r of rs)for(const mode of modes)rows.push([r.seed,r.sab,r.depositiConfermati,r.demand,mode,...keys.map(k=>r[mode][k])].join(';'));
await fs.writeFile(csv,rows.join('\n')+'\n');console.log(JSON.stringify(summary,null,2));
