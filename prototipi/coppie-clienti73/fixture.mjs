export const NOW_DEMO=Date.parse('2027-01-14T00:00:00Z');
export function fixtureCoppia73(cliente='De Matteis',geometriaCoppia='stessa_sede'){
 const same=geometriaCoppia==='stessa_sede',sedeSgancio='SEDE-DEMO-A',sedeAggancio=same?sedeSgancio:'SEDE-DEMO-B';
 const profilo={modalita:'simulazione',fonte:'fixture sintetica',verificato:true,riferimento:'PROFILO-DEMO',cliente,sede:'COPPIA-DEMO',servizio:'sgancio_aggancio',operazione:'coppia',sedeSgancio,sedeAggancio,ambitoCoppia:'AMBITO-DEMO',geometriaCoppia};
 const row={tipoDati:'sintetici',idCoppia:'C-DEMO',idEventoSgancio:'SG-DEMO',idEventoAggancio:'AG-DEMO',profilo:profilo.riferimento,cliente,sedeProfilo:profilo.sede,ambitoCoppia:profilo.ambitoCoppia,geometriaCoppia,sedeSgancio,sedeAggancio,data:'2027-01-13',arrivoSgancio:'2027-01-13T08:00:00+01:00',uscitaSgancio:'2027-01-13T08:20:00+01:00',arrivoAggancio:same?'2027-01-13T08:25:00+01:00':'2027-01-13T09:30:00+01:00',uscitaAggancio:same?'2027-01-13T09:15:00+01:00':'2027-01-13T10:20:00+01:00',rilevatoIlSgancio:'2027-01-13T12:00:00+01:00',rilevatoIlAggancio:'2027-01-13T12:00:00+01:00',fonte:'fixture sintetica',riferimento:'OSS-DEMO',verificato:true};
 const richiesta={modalita:'simulazione',cliente,sede:profilo.sede,servizio:profilo.servizio,operazione:'coppia',sedeSgancio,sedeAggancio,ambitoCoppia:profilo.ambitoCoppia,geometriaCoppia,idCoppia:row.idCoppia};
 return {profilo,row,richiesta};
}
