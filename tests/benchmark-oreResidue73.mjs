import fs from 'node:fs';import assert from 'node:assert/strict';import {fixtureOre73 as fixture} from '../prototipi/operativo73/ore-fixture.mjs';import {ripianificaFlotta73 as plan} from '../flotta73.mjs';import {riesaminaProposteOre73 as screen} from '../oreResidue73.mjs';
const dir=process.argv[2];if(!dir)throw Error('output folder required');fs.mkdirSync(dir,{recursive:true});
const total={giorni:400,candidati:10000,proposteF133:0,compatibiliControlliFixture:0,nonCompatibili:0,daVerificare:0,confermeConservate:0,certificazioni:0,notiPrima:0,notiCompatibili:0,ignoteCompatibili:0,motivi:{}};const rows=[],examples={};
for(let i=0;i<400;i++){
 const f=fixture(i),a=plan(f),r=screen(f,a.dopo.proposte);
 assert.equal(a.motivo,null);assert.equal(r.motivo,null);assert.equal(r.righe.length,a.dopo.proposte.length);
 total.proposteF133+=r.righe.length;let ok=0,bad=0,unknown=0;
 for(const z of r.righe){
  const original=a.dopo.proposte.find(p=>p.id===z.id);assert.equal(z.compensoCents,original.compensoCents);assert.equal(z.prenotazioneConservata,true);assert.equal(z.assegna,false);assert.equal(z.certificazione,false);total.confermeConservate++;total.notiPrima+=original.notiCents;
  if(z.stato==='compatibile_controlli_fixture'){ok++;total.notiCompatibili+=original.notiCents;total.ignoteCompatibili+=Number(z.compensoCents===null);if(!examples.ok)examples.ok={giorno:i+1,...z};}
  else if(z.stato==='non_compatibile_stima'){bad++;if(!examples.block)examples.block={giorno:i+1,...z};}
  else if(z.stato==='da_verificare'){unknown++;if(!examples.unknown)examples.unknown={giorno:i+1,...z};}
  else throw Error('unexpected state');
  if(z.motivo)total.motivi[z.motivo]=(total.motivi[z.motivo]??0)+1;
 }
 total.compatibiliControlliFixture+=ok;total.nonCompatibili+=bad;total.daVerificare+=unknown;
 rows.push([i+1,r.righe.length,ok,bad,unknown]);
}
assert.equal(total.proposteF133,2295);assert.equal(total.proposteF133,total.compatibiliControlliFixture+total.nonCompatibili+total.daVerificare);assert.equal(total.proposteF133,total.confermeConservate);assert.equal(total.certificazioni,0);
fs.writeFileSync(dir+'/F134.json',JSON.stringify({tipo:'400 scenari di flotta sintetici, stessi candidati e proposte F13.3 conservati. Storico tachigrafo sintetico, deliberatamente include lacune e casi limite; nessuna osservazione reale o certificazione.',total,examples},null,2));
fs.writeFileSync(dir+'/F134.csv','\uFEFFgiorno;proposte_f133;compatibili_controlli_fixture;non_compatibili;da_verificare\r\n'+rows.map(a=>a.join(';')).join('\r\n')+'\r\n');
console.log(JSON.stringify(total,null,2));
