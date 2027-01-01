import fs from 'node:fs';import assert from 'node:assert/strict';import {fixtureRipianifica73 as fixture} from '../prototipi/operativo73/ripianifica-fixture.mjs';import {ripianificaFlotta73 as plan} from '../flotta73.mjs';
const dir=process.argv[2];if(!dir)throw Error('output folder required');fs.mkdirSync(dir,{recursive:true});
const total={giorni:400,candidati:10000,prima:0,dopoSenzaImprevisti:0,recuperiNuovi:0,recuperiRiposi:0,recuperiDaBloccoRiposi:0,primaRiposiEsclusi:0,dopoConImprevisti:0,sospesi:0,confermeConservate:0,conflitti:0,incidenti:0,alternativeDaConfermare:0,notiPrima:0,notiDopo:0,ignotePrima:0,ignoteDopo:0};const rows=[];let example=null,incidentExample=null;
for(let i=0;i<400;i++){
 const f=fixture(i),a=plan(f),b=plan(f,f.incidenti);
 assert.equal(a.motivo,null);assert.equal(b.motivo,null);assert.deepEqual(a.prima,b.prima);
 const old=new Map(a.prima.proposte.map(p=>[p.id,p]));
 const newP=a.dopo.proposte.filter(p=>!old.has(p.id));
 const held=[...b.dopo.proposte,...b.dopo.sospesi],rs=held.flatMap(p=>p.risorse);
 assert.equal(new Set(rs).size,rs.length);assert.equal(new Set(held.map(p=>p.autista)).size,held.length);assert.ok(b.dopo.slot.every(s=>s.occupati+s.proposti<=s.capienza));
 assert.equal(a.dopo.proposte.length,a.prima.proposte.length+newP.length);assert.equal(b.dopo.proposte.length+b.dopo.sospesi.length+b.dopo.esclusi.length,25);
 for(const p of a.prima.proposte){for(const result of [a.dopo.proposte,held]){const q=result.find(k=>k.id===p.id);assert.ok(q);assert.equal(q.offerta,p.offerta);assert.equal(q.compensoCents,p.compensoCents);assert.deepEqual(q.risorse,p.risorse);}}
 total.prima+=a.prima.proposte.length;total.dopoSenzaImprevisti+=a.dopo.proposte.length;total.recuperiNuovi+=newP.length;total.recuperiRiposi+=newP.filter(p=>p.pausaAttestata).length;total.recuperiDaBloccoRiposi+=newP.filter(p=>a.prima.esclusi.some(e=>e.id===p.id&&e.motivo==='RIPOSI_INTERMEDI_NON_COMPATIBILI')).length;total.primaRiposiEsclusi+=a.prima.esclusi.filter(e=>e.motivo==='RIPOSI_INTERMEDI_NON_COMPATIBILI').length;total.dopoConImprevisti+=b.dopo.proposte.length;total.sospesi+=b.dopo.sospesi.length;total.confermeConservate+=held.filter(p=>p.conservata).length;total.incidenti+=f.incidenti.length;total.alternativeDaConfermare+=b.alternativeDaConfermare.length;
 total.notiPrima+=a.prima.proposte.reduce((s,p)=>s+p.notiCents,0);total.notiDopo+=a.dopo.proposte.reduce((s,p)=>s+p.notiCents,0);total.ignotePrima+=a.prima.proposte.filter(p=>p.compensoCents===null).length;total.ignoteDopo+=a.dopo.proposte.filter(p=>p.compensoCents===null).length;
 if(!example&&newP.some(p=>p.pausaAttestata&&p.compensoCents!==null))example={i,data:f.data,recuperi:newP,sospesi:b.dopo.sospesi,prima:a.prima.proposte.length,dopo:a.dopo.proposte.length};
 if(!incidentExample&&b.dopo.sospesi.length)incidentExample={i,data:f.data,incidenti:b.memoria.incidenti,sospesi:b.dopo.sospesi,alternative:b.alternativeDaConfermare,proposte:b.dopo.proposte.length};
 rows.push([i+1,a.prima.proposte.length,a.dopo.proposte.length,newP.length,newP.filter(p=>p.pausaAttestata).length,b.dopo.proposte.length,b.dopo.sospesi.length,f.incidenti.length]);
}
assert.equal(total.prima,2261);assert.equal(total.primaRiposiEsclusi,706);assert.equal(total.confermeConservate,total.prima);assert.equal(total.dopoSenzaImprevisti-total.prima,total.recuperiNuovi);
fs.writeFileSync(dir+'/F133.json',JSON.stringify({tipo:'400 scenari sintetici indipendenti. Copertura senza incidenti, recuperi da attestazioni aggiuntive ex ante; confronto separato con incidenti, senza rilasciare prenotazioni sospese. Non piano reale.',total,example,incidentExample},null,2));
fs.writeFileSync(dir+'/F133.csv','\uFEFFgiorno;prima;dopo_senza_imprevisti;nuove_proposte;recuperi_pausa;dopo_con_imprevisti;sospese;incidenti\r\n'+rows.map(a=>a.join(';')).join('\r\n')+'\r\n');
console.log(JSON.stringify(total,null,2));
