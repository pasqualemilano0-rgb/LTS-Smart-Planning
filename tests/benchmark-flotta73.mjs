import fs from 'node:fs';import assert from 'node:assert/strict';import {fixtureFlotta73 as fixture} from '../prototipi/operativo73/flotta-fixture.mjs';
import {pianificaFlotta73 as plan} from '../flotta73.mjs';import {opzioniFlotta73 as options} from '../alternativeOperative73.mjs';import {memoriaSlot73 as memoria} from '../memoriaSlot73.mjs';
const dir=process.argv[2];if(!dir)throw Error('output folder required');fs.mkdirSync(dir,{recursive:true});
const total={giorni:400,candidati:0,robustiIndipendenti:0,proposteRobuste:0,dmRobustiIndipendenti:0,dmProposte:0,slotConfermati:0,slotSaturi:0,occupati:0,violazioni:0,equitaUsata:0,alternativeScelte:0,notiCents:0,quotaIgnote:0,extraSabatoIgnoto:0,motivi:{}},rows=[];let example=null;
for(let i=0;i<400;i++){
 const f=fixture(i),query={data:f.data,sede:'DM-SG-DEMO',cliente:'De Matteis'};
 const records=f.slot.map(s=>({...s,stato:'confermato',revisione:1}));
 const mem=memoria(records,query);assert.equal(mem.motivo,null);
 const r=plan({...f,slot:mem.slot});assert.equal(r.motivo,null);assert.equal(r.proposte.length+r.esclusi.length,25);
 const independent=f.candidati.filter(p=>options(p.x,p.offerte).length);
 const dm=independent.filter(p=>p.x.cliente?.nome==='De Matteis');
 total.candidati+=25;total.robustiIndipendenti+=independent.length;total.dmRobustiIndipendenti+=dm.length;total.proposteRobuste+=r.proposte.length;total.dmProposte+=r.proposte.filter(p=>p.cliente==='De Matteis').length;
 total.slotConfermati+=r.slot.length;total.slotSaturi+=r.slot.filter(s=>s.occupati+s.proposti===s.capienza).length;total.occupati+=r.slot.reduce((a,s)=>a+s.occupati,0);
 total.equitaUsata+=Number(r.equitaUsata);assert.ok(r.proposte.length>=r.baselineProposte);total.alternativeScelte+=r.proposte.filter(p=>p.offerta).length;total.notiCents+=r.proposte.reduce((a,p)=>a+p.notiCents,0);total.quotaIgnote+=r.proposte.filter(p=>p.compensoCents===null).length;total.extraSabatoIgnoto+=r.proposte.filter(p=>p.extraSabatoDaVerificare).length;
 for(const e of r.esclusi)total.motivi[e.motivo]=(total.motivi[e.motivo]??0)+1;
 const resources=r.proposte.flatMap(p=>p.risorse);
 assert.equal(new Set(resources).size,resources.length);assert.equal(new Set(r.proposte.map(p=>p.autista)).size,r.proposte.length);assert.ok(r.slot.every(s=>s.occupati+s.proposti<=s.capienza));assert.ok(r.proposte.length<=independent.length);
 if(!example&&r.slot.some(s=>s.occupati+s.proposti===s.capienza)&&r.proposte.some(p=>p.cliente==='De Matteis'))example={i,data:f.data,...r};
 rows.push([i+1,independent.length,dm.length,r.proposte.length,r.proposte.filter(p=>p.cliente==='De Matteis').length,...[480,600,720,960].map(h=>{const s=r.slot.find(s=>s.ora===h);return s?s.occupati+s.proposti+'/'+s.capienza:'da verificare';})]);
}
fs.writeFileSync(dir+'/F132.json',JSON.stringify({tipo:'400 scenari di flotta sintetici indipendenti; non un piano reale. Capacità dichiarate ex ante, priorità appuntamenti, esclusività cautelativa delle risorse per giornata. Nessuna assegnazione.',total,example},null,2));
fs.writeFileSync(dir+'/F132.csv','\uFEFFgiorno;robusti_indipendenti;dm_indipendenti;proposte_flotta;dm_proposte;08;10;12;16\r\n'+rows.map(r=>r.join(';')).join('\r\n'));
console.log(JSON.stringify(total,null,2));
