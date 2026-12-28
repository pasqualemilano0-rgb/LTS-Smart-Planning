/** F16: F8 evidence alongside F14; no assignment, tariff or KPI writes. */
import {collaudoCampo73} from './collaudoCampo73.mjs';
import {auditOsservazioni73,misuraEvento73} from './osservazioni73.mjs';
import {parseOsservazioni73CSV} from './osservazioni73-csv.mjs';
import {dataIt65} from './qualita65.mjs';
export function leggiEvidenzeCampo73(csv,{tipoDati,now=Date.now()}){
 const a=auditOsservazioni73({tipoDati,righe:parseOsservazioni73CSV(csv),now});
 if(a.report.invalidi)throw Error('CSV rifiutato: '+a.report.invalidi+' righe in quarantena');
 return {righe:a.righe,duplicati:a.report.duplicati};
}
export function raccordoCampo73(pilota,righe,{now=Date.now()}={}){
 const p=collaudoCampo73({...pilota,now}), tipoDati=pilota.tipoDati;
 if(p.warnings.length)throw Error('Correggere prima il manifesto/consuntivo F14');
 const a=auditOsservazioni73({tipoDati,righe,now});
 if(a.report.invalidi)throw Error('Correggere prima le osservazioni F8 in quarantena');
 const turni=new Map(pilota.turni.map(t=>[JSON.stringify([t.data,t.autista]),t]));
 const gruppi=new Map(),esclusi={fuoriCampione:0,assente:0,multigiorno:0},conflitti=[];
 for(const d of pilota.giornate)for(const autista of d.autistiAttesi){
  const k=JSON.stringify([d.data,autista]),t=turni.get(k);
  gruppi.set(k,{data:d.data,autista,disponibilita:t?.disponibilita??'non_registrato',eventi:0,completi:0,utilizzabili:0,conCalendarioDaVerificare:0,viaggiOsservati:new Set(),permanenzaMin:null,attesaLordaMin:null,servizioMin:null,transitoLordoMin:null});
 }
 for(const r of a.righe){
  const k=JSON.stringify([r.data,r.autista]),g=gruppi.get(k),v=misuraEvento73(r,{tipoDati,now});
  if(!g){esclusi.fuoriCampione++;continue;}
  if(g.disponibilita==='assente'){esclusi.assente++;conflitti.push({data:r.data,autista:r.autista,idEvento:r.idEvento,motivo:'EVENTO_PER_ASSENTE'});continue;}
  if(v.start!=null&&v.end!=null&&dataIt65(v.start)!==dataIt65(v.end)){esclusi.multigiorno++;continue;}
  g.eventi++;g.viaggiOsservati.add(r.idViaggio);
  if(v.complete)g.completi++;
  if(v.warnings.some(w=>w.startsWith('CALENDARIO_')))g.conCalendarioDaVerificare++;
  if(!v.utilizzabile)continue;
  g.utilizzabili++;
  for(const key of ['permanenzaMin','attesaLordaMin','servizioMin','transitoLordoMin'])if(v.misure[key]!=null)g[key]=(g[key]??0)+v.misure[key];
 }
 const giorni=[...gruppi.values()].map(g=>({...g,viaggiOsservati:g.viaggiOsservati.size})).sort((a,b)=>a.data.localeCompare(b.data)||a.autista.localeCompare(b.autista));
 return {tipoDati,eventiValidi:a.righe.length,duplicati:a.report.duplicati,esclusi,conflitti,giorni,aggiornaMotore:false,aggiornaKPI:false,autorizzaRilascio:false};
}
