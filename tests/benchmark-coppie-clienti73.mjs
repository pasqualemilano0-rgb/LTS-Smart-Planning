import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {fixtureCoppia73 as fixture,NOW_DEMO as now} from '../prototipi/coppie-clienti73/fixture.mjs';
import {riesaminaCoppiaCliente73 as pair} from '../profiloCliente73.mjs';
import {registraCoppia73 as record,auditCoppie73 as audit,esportaCoppie73CSV as serialize} from '../coppieClienti73.mjs';
const out=process.argv[2];if(!out)throw Error('Indicare cartella risultati locali');const opts={now},rows=[];
function add(client,geom,scenario,expected,delta={},cp={}){
 const {profilo,row,richiesta}=fixture(client,geom),r={...row,...delta},p={...profilo,...cp};
 const z=record(r,[p],opts),decl=pair(p,richiesta);assert.equal(z.stato,expected);
 assert.equal(z.assegna,false);assert.equal(z.includeNelPiano,false);assert.equal(z.aggiornaMotore,false);assert.equal(z.compensoCents,null);
 rows.push({tipo:'sintetico',cliente:client,geometria:geom,scenario,stato:z.stato,motivo:z.motivo??null,dichiarataMin:decl.durataCombinataMediaMin??null,sgancioMin:z.misure?.sgancioLordoMin??null,aggancioMin:z.misure?.aggancioLordoMin??null,totaleMin:z.misure?.totaleOperazioniMin??null,intervalloMin:z.misure?.intervalloTraOperazioniMin??null,guidaMin:null,trasferte:null,compensoCents:null,assegna:false});
}
for(const client of ['De Matteis','Prior'])for(const geom of ['stessa_sede','sedi_distinte'])add(client,geom,'due operazioni distinte','osservazione_separata');
add('De Matteis','stessa_sede','consecutivi senza uscita dalla struttura','osservazione_separata',{arrivoAggancio:'2027-01-13T08:20:00+01:00'});
add('De Matteis','stessa_sede','relazione non dichiarata','da_verificare',{}, {geometriaCoppia:null});
add('Prior','sedi_distinte','sede aggancio errata','da_verificare',{sedeAggancio:'ALTRO'});
add('Prior','stessa_sede','sovrapposizione','da_verificare',{arrivoAggancio:'2027-01-13T08:10:00+01:00'});
add('De Matteis','sedi_distinte','identità stesso evento','da_verificare',{idEventoAggancio:'SG-DEMO'});
add('De Matteis','stessa_sede','id coppia assente','da_verificare',{idCoppia:''});
add('Prior','sedi_distinte','profilo ignoto','da_verificare',{profilo:'ALTRO'});
add('Prior','stessa_sede','orari non verificati','da_verificare',{verificato:false});
const q=fixture();assert.equal(audit([q.row,q.row],[q.profilo],opts).quarantena.length,2);
fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'coppie12.json'),JSON.stringify({tipo:'scenari sintetici secondari',casi:rows.length,accettati:rows.filter(r=>r.stato==='osservazione_separata').length,daVerificare:rows.filter(r=>r.stato==='da_verificare').length,rows},null,2));
const field=Object.keys(rows[0]),escape=x=>x==null?'':String(x);fs.writeFileSync(path.join(out,'LTS_V73_Fase121_12_Scenari.csv'),'\uFEFF'+field.join(';')+'\r\n'+rows.map(r=>field.map(k=>escape(r[k])).join(';')).join('\r\n')+'\r\n');
fs.writeFileSync(path.join(out,'LTS_V73_Fase121_Modello_Coppie.csv'),serialize([],[q.profilo],opts));
fs.writeFileSync(path.join(out,'LTS_V73_Fase121_Esempio_Coppia.csv'),serialize([q.row],[q.profilo],opts));
console.log('12 scenari: 5 accettati, 7 da verificare; nessuna assegnazione. Lotto duplicato: 2/2 quarantena.');
