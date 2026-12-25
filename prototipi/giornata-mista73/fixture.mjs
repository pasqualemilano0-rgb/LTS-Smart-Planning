import {fixtureNavettaSct73} from '../navetta-sct73/fixture.mjs';
import {makeEnv,DEFAULTS} from '../../engine.js';
export function fixtureGiornataMista73({ordine='navetta_cliente',data='2027-01-13',autista='D01',id='M1',navOra,clienteOra,servizioMin=60,tragitti=[15,25,25,15],profiloPercorrenza='dichiarato',profiloPiazzale='dichiarato',tariffaCents=2000,pausa=true,pausaDa,pausaA,assente=false}={}){
 const mattina=ordine==='navetta_cliente',n=fixtureNavettaSct73({data,autista,id:id+'-N',partenza:navOra??(mattina?'07:00':'12:00'),fascia:mattina?'M':'P',profiloPercorrenza,profiloPiazzale,calendarioPiazzale:'dichiarato',quotaMattinaSct:'confermata',assente,cutoff:data==='2027-01-16'?'13:00':'18:00'});
 const L=[...n.env.locations,{id:'CT',nome:'CONATECO',tipo:'terminal',porto:'NA',orari:{'*':[[0,1440]]}},{id:'NCT',nome:'NCT',tipo:'deposito',orari:{'*':[[0,1440]]}},{id:'CLI',nome:'Cliente demo',tipo:'cliente',orari:{'*':[[420,1080]]}}],tt={...n.env.tt,P:{...n.env.tt.P,CT:tragitti[0]},CT:{CLI:tragitti[1]},CLI:{NCT:tragitti[2]},NCT:{P:tragitti[3]}};
 const calendario={...n.calendario,associazioni:[...n.calendario.associazioni,{id:'CT',calendario:'conateco'},{id:'NCT',calendario:'nct'}]};
 const viaggio={id:id+'-C',uid:'U-'+id+'-C',cliente:'Cliente demo',servizio:'Trasferta',tipo:'diretto',operazione:'scarico',ritiro:'CT',destinazione:'CLI',riconsegna:'NCT',data,ora:clienteOra??(mattina?'13:15':'07:15'),compagnia:'MSC',formato:'40',container:'TEST-'+id+'-C',autista,valore:tariffaCents==null?null:tariffaCents/100,esec:'programmato'};
 const meta={verificato:true,fonte:'fixture sintetica',viaggio:viaggio.id,uid:viaggio.uid,autista,container:viaggio.container,data,cliente:viaggio.cliente,sede:viaggio.destinazione,servizio:viaggio.tipo};
 const provaCliente={...meta,riferimento:'PROVA-'+id,modalita:'simulazione',percorrenzeFonte:'fixture sintetica',rientroPiazzale:true,piazzale:'P',appuntamento:viaggio.ora,servizioMin,
 ritiro:{...meta,riferimento:'REL-'+viaggio.id,sito:'CT',operazione:'ritiro_pieno',stato:'rilasciato',da:'06:30',a:'20:00'},
 riconsegna:{...meta,riferimento:'ACC-'+viaggio.id,sito:'NCT',operazione:'riconsegna_vuoto',stato:'accettato',da:'08:00',a:'17:00'},
 tariffa:tariffaCents==null?null:{...meta,riferimento:'TARIFFA-'+id,cents:tariffaCents}};
 const riposo=pausa?{verificato:true,fonte:'fixture sintetica',riferimento:'PAUSA-'+id,autista,data,sito:'P',liberoDaCompiti:true,da:pausaDa??(mattina?'12:10':'11:15'),a:pausaA??(mattina?'12:55':'12:00')}:null;
 return {navetta:n.richiesta,viaggio,provaCliente,ordine,pausa:riposo,driver:n.driver,env:makeEnv(L,tt),calendario,cfg:{...DEFAULTS},disponibilita:n.disponibilita,storico:[],impegni:[],fasce:n.fasce};
}
