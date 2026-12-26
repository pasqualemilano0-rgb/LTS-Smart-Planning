import {esempiOsservazioni73} from '../osservazioni73/fixture.mjs';
import {CAMPI_PERMANENZE73} from '../../permanenzeCliente73.mjs';
export const NOW_DEMO=Date.parse('2026-12-25T13:00:00Z');
export function demoMemoria73(){
 const righe=esempiOsservazioni73(),contesti=righe.map(r=>({tipoDati:r.tipoDati,idEvento:r.idEvento,idViaggio:r.idViaggio,autista:r.autista,data:r.data,tipo:r.tipo,sito:r.sito??'',operazione:r.operazione,da:r.da??'',a:r.a??'',cliente:r.tipo==='cliente'?'CLIENTE-DEMO':'NESSUN_CLIENTE',servizio:r.tipo==='cliente'?'SCARICO':r.tipo==='transito'?'TRASFERIMENTO':'RITIRO',riferimento:'EVIDENZA-FIXTURE',pianoId:'PIANO-DEMO',pianoRegistratoIl:'2026-11-01T10:00:00+01:00',previstoMin:r.tipo==='cliente'?240:60}));
 const note=[240,300,420].map((n,i)=>({...Object.fromEntries(CAMPI_PERMANENZE73.map(k=>[k,''])),tipoDati:'sintetici',idEvento:'NOTA-DEMO-'+i,cliente:'CLIENTE-DEMO',sede:'SEDE-DEMO',servizio:'SCARICO',operazione:'scarico',data:'2026-11-0'+(i+2),tipoFonte:'nota_storica',riferimento:'NOTA-DEMO',nota:'Durata riportata (fixture)',categoria:'permanenza_totale',minutiDichiarati:String(n),semanticaConfermata:true}));
 return {tipoDati:'sintetici',righe,note,contesti,now:NOW_DEMO};
}
