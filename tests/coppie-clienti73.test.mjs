import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixtureCoppia73 as fixture,NOW_DEMO as now} from '../prototipi/coppie-clienti73/fixture.mjs';
import {configuraProfiloCliente73 as cfg,riesaminaCoppiaCliente73 as pair} from '../profiloCliente73.mjs';
import {CAMPI_COPPIE73 as fields,registraCoppia73 as record,auditCoppie73 as audit,esportaCoppie73CSV as serialize,parseCoppie73CSV as parse} from '../coppieClienti73.mjs';
import {CAMPI73} from '../osservazioni73.mjs';
import {parseOsservazioni73CSV as oldParse,esportaOsservazioni73CSV as oldExport} from '../osservazioni73-csv.mjs';
const opt={now};
for(const client of ['De Matteis','Prior'])for(const geom of ['stessa_sede','sedi_distinte'])test(client+' '+geom+': declared combined, explicit profile, separate synthetic record and no pay/assignment',()=>{
 const {profilo:p,row:r,richiesta:q}=fixture(client,geom),before=JSON.stringify({p,r,q});const z=pair(p,q),m=record(r,[p],opt);
 assert.equal(z.durataCombinataMediaMin,60);assert.equal(z.profilo.durata.attesaCompresa,true);assert.equal(z.sgancioMin,null);assert.equal(z.aggancioMin,null);assert.equal(z.percorrenzaMin,null);assert.equal(z.numeroTrasferte,null);assert.equal(z.compensoCents,null);
 assert.equal(m.stato,'osservazione_separata');assert.equal(m.misure.totaleOperazioniMin,70);assert.equal(m.misure.sgancioLordoMin,20);assert.equal(m.misure.aggancioLordoMin,50);assert.equal(m.misure.intervalloTraOperazioniMin,geom==='stessa_sede'?5:70);assert.equal(m.misure.percorrenzaMin,null);assert.equal(m.misurato,false);assert.equal(m.aggiornaMotore,false);assert.equal(m.assegna,false);assert.equal(m.includeNelPiano,false);assert.equal(JSON.stringify({p,r,q}),before);
});
test('same site needs positive geometry declaration, distinct sites remain legacy-compatible',()=>{
 const {profilo:p,richiesta:r}=fixture(),{geometriaCoppia,...implicit}=p;assert.equal(cfg(implicit).stato,'da_verificare');assert.equal(cfg({...p,geometriaCoppia:'sedi_distinte'}).stato,'da_verificare');assert.equal(pair(p,{...r,geometriaCoppia:'sedi_distinte'}).stato,'da_verificare');assert.equal(pair(p,{...r,geometriaCoppia:'sedi_distinte'}).durataCombinataMediaMin,undefined);const q=fixture('Prior','sedi_distinte');const {geometriaCoppia:g,...old}=q.profilo;assert.equal(cfg(old).stato,'profilo_simulato');assert.equal(cfg({...q.profilo,geometriaCoppia:'stessa_sede'}).stato,'da_verificare');
});
test('same site agreement not inferred, exact scoped explicit agreement only, no compensation guessed',()=>{
 const {profilo:p,richiesta:r}=fixture(),accordo={fonte:'fixture sintetica',verificato:true,riferimento:'ACCORDO',numeroTrasferte:1,cliente:p.cliente,sede:p.sede,sedeSgancio:p.sedeSgancio,sedeAggancio:p.sedeAggancio,ambitoCoppia:p.ambitoCoppia,geometriaCoppia:p.geometriaCoppia};
 assert.equal(pair(p,r).numeroTrasferte,null);assert.equal(pair({...p,accordo},r).numeroTrasferte,1);assert.equal(pair({...p,accordo},r).compensoCents,null);assert.equal(cfg({...p,accordo:{...accordo,geometriaCoppia:'sedi_distinte'}}).stato,'da_verificare');
});
test('same site continuous presence can have exact touching boundaries; no imaginary departure or transit',()=>{
 const {profilo:p,row:r}=fixture(),m=record({...r,arrivoAggancio:r.uscitaSgancio},[p],opt);assert.equal(m.misure.intervalloTraOperazioniMin,0);assert.equal(m.misure.percorrenzaMin,null);
});
test('incomplete or overlaps never measured; no ID inferred even for adjacent timestamps',()=>{
 const {profilo:p,row:r}=fixture();for(const delta of [{uscitaAggancio:r.arrivoAggancio},{arrivoAggancio:r.arrivoSgancio},{idEventoAggancio:r.idEventoSgancio},{idCoppia:''},{idCoppia:r.idEventoSgancio},{rilevatoIlAggancio:r.arrivoAggancio},{arrivoAggancio:'2027-01-14T08:25:00+01:00'},{data:'2027-01-12'},{verificato:false}]){const z=record({...r,...delta},[p],opt);assert.equal(z.stato,'da_verificare',JSON.stringify(delta));assert.equal(z.aggiornaMotore,false);}
});
test('exact explicit profile reference, scope, client, geography and sites: no fuzzy joins or name-only mapping',()=>{
 const {profilo:p,row:r}=fixture();for(const delta of [{profilo:'ALTRO'},{cliente:'Prior'},{sedeProfilo:'ALTRO'},{ambitoCoppia:'ALTRO'},{sedeAggancio:'SEDE-DEMO-B'},{geometriaCoppia:'sedi_distinte'}])assert.equal(record({...r,...delta},[p],opt).stato,'da_verificare');assert.equal(record(r,[],opt).stato,'da_verificare');assert.equal(record(r,[p,p],opt).stato,'da_verificare');
});
test('synthetic and operator-provided records distinct; no synthetic row can be labeled observed by only changing type',()=>{
 const {profilo:p,row:r}=fixture();assert.equal(record({...r,tipoDati:'osservati'},[p],opt).stato,'da_verificare');
 // Pure synthetic test of interface with explicit user source; no measurement from actual operations.
 const o={...r,tipoDati:'osservati',fonte:'operatore',idCoppia:'C2',idEventoSgancio:'S2',idEventoAggancio:'A2'};assert.equal(record(o,[p],opt).misurato,true);assert.equal(audit([r,o],[p],opt).accettate.length,0);
});
test('CSV exact round-trip, isolated schema and unchanged legacy import/export',()=>{
 const {profilo:p,row:r}=fixture();const s=serialize([r],[p],opt);assert.deepEqual(parse(s),[r]);assert.deepEqual(parse(serialize([],[p],opt)),[]);assert.throws(()=>oldParse(s));assert.throws(()=>parse('\uFEFF'+CAMPI73.join(';')+'\r\n'));assert.equal(oldParse('\uFEFF'+CAMPI73.join(';')+'\r\n').length,0);assert.notDeepEqual(fields,CAMPI73);assert.deepEqual(oldParse(oldExport({tipoDati:'osservati',righe:[]})),[]);
});
test('cross-pair duplicate identities quarantine both, exact duplicated row not silently discarded',()=>{
 const {profilo:p,row:r}=fixture(),z={...r,idCoppia:'C2',idEventoAggancio:'AG2'};for(const rows of [[r,r],[r,z],[r,{...z,idEventoSgancio:'SG2',idEventoAggancio:r.idCoppia}]]){const a=audit(rows,[p],opt);assert.equal(a.accettate.length,0);assert.equal(a.quarantena.length,2);assert.throws(()=>serialize(rows,[p],opt));}const y={...z,idEventoSgancio:'SG2'};assert.equal(audit([r,y],[p],opt).accettate.length,2);
});
test('no formula, extra columns, unexpected field or invalid CSV accepted',()=>{
 const {profilo:p,row:r}=fixture();for(const delta of [{riferimento:'=1+1'},{sedeProfilo:'a;b'},{cliente:' De Matteis'},{riferimento:'a\nb'},{extra:'hidden'}])assert.equal(record({...r,...delta},[p],opt).stato,'da_verificare');
 const s=serialize([r],[p],opt);assert.throws(()=>parse(s.replace('OSS-DEMO','=1+1')));assert.throws(()=>parse(s.replace('OSS-DEMO','"abc"')));assert.throws(()=>parse(s.replace('OSS-DEMO','a;b')));
});
