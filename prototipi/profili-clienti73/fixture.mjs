import {fixtureGiornataMista73} from '../giornata-mista73/fixture.mjs';
export function clienteFixture73(cliente,{ordine='navetta_cliente',clienteOra='13:15',finestra=null}={}){
 const x=fixtureGiornataMista73({ordine,clienteOra,servizioMin:60,tragitti:[10,10,10,10]});
 x.viaggio.cliente=cliente;x.provaCliente.cliente=cliente;x.provaCliente.ritiro.cliente=cliente;x.provaCliente.riconsegna.cliente=cliente;x.provaCliente.tariffa.cliente=cliente;
 // This is a declared synthetic site mapping; no actual site is presumed.
 const profilo={modalita:'simulazione',fonte:'fixture sintetica',verificato:true,riferimento:'SITE-DEMO-'+cliente,cliente,sede:x.viaggio.destinazione,servizio:x.viaggio.tipo,operazione:x.viaggio.operazione,...(finestra?{finestra:{...finestra,data:x.viaggio.data,fonte:'fixture sintetica',verificato:true,riferimento:'FINESTRA-DEMO'}}:{})};
 return {x,profilo};
}
export function coppiaFixture73(cliente,{accordo=false}={}){
 const profilo={modalita:'simulazione',fonte:'fixture sintetica',verificato:true,riferimento:'COPPIA-DEMO-'+cliente,cliente,sede:'COPPIA-DEMO',servizio:'sgancio_aggancio',operazione:'coppia',sedeSgancio:'NAPOLI-DEMO',sedeAggancio:'SALERNO-DEMO',ambitoCoppia:'ACCORDO-DEMO'};
 if(accordo)profilo.accordo={fonte:'fixture sintetica',verificato:true,riferimento:'UNA-TRASFERTA-DEMO',numeroTrasferte:1,cliente,sede:profilo.sede,sedeSgancio:profilo.sedeSgancio,sedeAggancio:profilo.sedeAggancio,ambitoCoppia:profilo.ambitoCoppia};
 const richiesta={modalita:'simulazione',cliente,sede:profilo.sede,servizio:profilo.servizio,operazione:profilo.operazione,sedeSgancio:profilo.sedeSgancio,sedeAggancio:profilo.sedeAggancio,ambitoCoppia:profilo.ambitoCoppia,idCoppia:'C-DEMO'};
 return {profilo,richiesta};
}
