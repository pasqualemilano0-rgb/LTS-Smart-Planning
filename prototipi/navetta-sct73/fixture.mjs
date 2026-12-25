import {DEFAULTS,makeEnv} from '../../engine.js';
export const fasce={M:{da:'06:00',a:'12:00'},P:{da:'12:00',a:'18:00'}};
export function fixtureNavettaSct73({data='2027-01-13',partenza='06:00',andata=55,ritorno=55,autista='D01',id='V1',fascia='M',flessibile=false,alternative=[],assente=false,impegni=[],apertura='07:00',cutoff='18:00',preparazione=10,consegna=10,profiloPercorrenza='fixture'}={}){
 const L=[{id:'P',nome:'Piazzale sintetico',tipo:'deposito',citta:'Napoli',orari:{'*':[[360,1080]]}},{id:'SCT',nome:'SCT',tipo:'terminal',porto:'SA',orari:{'*':[[0,1440]]}}],env=makeEnv(L,{P:{P:0,SCT:andata},SCT:{SCT:0,P:ritorno}}),calendario={associazioni:[{id:'SCT',calendario:'sct'}],magazzini:['P']};
 const meta={data,terminal:'SCT',compagnia:'MSC',formato:'40',verificato:true,fonte:'fixture sintetica',apertura,cutoff};
 const richiesta={id,modalita:'simulazione',data,partenza,autista,piazzale:'P',terminal:'SCT',stessaVisita:true,fontePercorsi:'fixture sintetica',...(profiloPercorrenza!=='fixture'?{profiloPercorrenza,corridoio:'napoli_salerno'}:{}),preparazioneMin:preparazione,consegnaPiazzaleMin:consegna,fascia,flessibile,alternative,consegna:{...meta,id:id+'-D',container:'TEST-'+id+'-D',operazione:'scarico_pieno',stato:'accettato',riferimento:'BOOK-'+id},ritiro:{...meta,id:id+'-R',container:'TEST-'+id+'-R',operazione:'ritiro_vuoto',stato:'rilasciato',riferimento:'REL-'+id}};
 const driver={id:autista,base:'P',formati:['40'],compagnie:['MSC'],indisponibile:assente?[data]:[]};
 return {richiesta,driver,env,calendario,cfg:{...DEFAULTS},fasce,disponibilita:[{autista,data,stato:assente?'assente':'disponibile',verificato:true,fonte:'fixture sintetica',rilevatoIl:'2027-01-12T10:00:00Z'}],storico:[],impegni};
}
