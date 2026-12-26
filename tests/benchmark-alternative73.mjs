import fs from 'node:fs';import assert from 'node:assert/strict';import {fixtureAlternative73 as fixture} from '../prototipi/operativo73/alternative-fixture.mjs';import {riesaminaAlternative73 as solve} from '../alternativeOperative73.mjs';
const dir=process.argv[2];if(!dir)throw Error('output folder required');fs.mkdirSync(dir,{recursive:true});
const ok=z=>z.stato==='compatibile_stima',mk=()=>({candidati:0,assenti:0,offerte:0,nomPrima:0,nomDopo:0,robPrima:0,robDopo:0,recuperiNom:0,recuperiRob:0,fragiliDopo:0,notiComuniPrima:0,notiComuniDopo:0,quoteIgnoteDopo:0,sabatoIgnotoDopo:0,ragioni:{},scelte:{}});
const total=mk(),perCliente={},rows=[],examples={};
for(let i=0;i<400;i++)for(let j=0;j<25;j++){
 const {x,offerte}=fixture(i,j),z=solve(x,offerte),a=z.prima,b=z.dopo,client=x.cliente?.nome??'Solo porto',option=offerte.find(o=>o.riferimento===z.scelta);
 for(const m of [total,perCliente[client]??=mk()]){
  m.candidati++;m.assenti+=Number(a.corretto.motivo==='ASSENZA');m.offerte+=offerte.length;
  m.nomPrima+=Number(ok(a.corretto));m.nomDopo+=Number(ok(b.corretto));m.robPrima+=Number(a.robusta);m.robDopo+=Number(b.robusta);
  m.recuperiNom+=Number(!ok(a.corretto)&&ok(b.corretto));m.recuperiRob+=Number(!a.robusta&&b.robusta);m.fragiliDopo+=Number(ok(b.corretto)&&!b.robusta);
  if(ok(a.corretto)&&ok(b.corretto)){m.notiComuniPrima+=a.corretto.componentiNotiCents;m.notiComuniDopo+=b.corretto.componentiNotiCents;}
  if(ok(b.corretto)){m.quoteIgnoteDopo+=Number(b.corretto.compensoCents===null);m.sabatoIgnotoDopo+=Number(b.corretto.extraSabatoDaVerificare);}
  if(option)m.scelte[option.tipo]=(m.scelte[option.tipo]??0)+1;
  if(!b.robusta){const why=(b.corretto.motivo??b.stress.motivo)+(!offerte.length?' / nessuna alternativa offerta':' / nessuna alternativa sufficiente');m.ragioni[why]=(m.ragioni[why]??0)+1;}
 }
 assert.ok(!ok(a.corretto)||ok(b.corretto));assert.ok(!a.robusta||b.robusta);
 if(option&&!examples.recuperato&&b.robusta&&ok(a.corretto)&&!a.robusta&&a.corretto.compensoCents===3500&&b.corretto.compensoCents===3500)examples.recuperato={x,option,z};
 if(!examples.nonRecuperabile&&client==='Action'&&!ok(b.corretto)&&offerte.length)examples.nonRecuperabile={x,offerte,z};
 rows.push([i+1,x.id,client,x.ordine,offerte.length,option?.tipo??'',a.corretto.motivo??'OK',a.stress.motivo??'OK',b.corretto.motivo??'OK',b.stress.motivo??'OK',Number(a.robusta),Number(b.robusta),a.corretto.componentiNotiCents??'',b.corretto.componentiNotiCents??'',b.corretto.compensoCents??'',b.corretto.extraSabatoDaVerificare??'']);
}
assert.equal(total.nomDopo-total.nomPrima,total.recuperiNom);assert.equal(total.robDopo-total.robPrima,total.recuperiRob);assert.equal(total.candidati,10000);
fs.writeFileSync(dir+'/LTS_V73_Fase131_Candidati.csv','\uFEFFgiorno;candidato;cliente;ordine;offerte;scelta;nominale_prima;stress_prima;nominale_dopo;stress_dopo;robusto_prima;robusto_dopo;noti_prima_cent;noti_dopo_cent;completo_dopo_cent;extra_sabato_ignoto\r\n'+rows.map(r=>r.join(';')).join('\r\n'));
const result={descrizione:'Esperimento separato: 400 giornate sintetiche, 10.000 candidati indipendenti, opzioni dichiarate prima della valutazione. Non assegnazione flotta o misurazione reale.',total,perCliente,examples};fs.writeFileSync(dir+'/F131.json',JSON.stringify(result,null,2));console.log(JSON.stringify({total,perCliente},null,2));
