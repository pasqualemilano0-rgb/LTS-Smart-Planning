import {fixtureRipianifica73} from './ripianifica-fixture.mjs';
import {lunedi73} from '../../oreResidue73.mjs';
/** Synthetic explicit history before the planning evaluation. Not real
 * tachograph data; deliberately adversarial missing/near-limit cases. */
export function registroOreFixture73(x,i,j){
 const mode=(i*17+j*11)%12,primo=(mode===2||mode===10)?360:420,sabato=x.data==='2027-01-16';
 const meta=k=>({fonte:'fixture sintetica',verificato:true,riferimento:x.id+'-ORE-'+k,data:x.data,autista:x.driver.id});
 if(mode===0)return null;
 const r={...meta('REG'),regime:'ordinario_merci_nazionale',completo:mode!==1,altriDatoriInclusi:true,settimana:lunedi73(x.data),osservatoFino:420,
  riposoPrecedente:{...meta('RIP'),da:primo-(mode===3?480:720),a:primo,tipo:mode===3?'ridotto':'regolare'},
  segmentiPregressi:primo===360?[{...meta('P1'),tipo:'guida',da:360,a:405},{...meta('P2'),tipo:'lavoro',da:405,a:420}]:[],
  finestraLibera:{...meta('PONTE'),da:420,a:1080,pianificata:true,liberoDaCompiti:true,noObblighi:true,noGuida:true},
  finestraRiposoSuccessivo:{...meta('DOPO'),da:420,a:mode===5?1680:mode===11?4500:2280,pianificata:true,liberoDaCompiti:true,noObblighi:true,noGuida:true},
  settimanale:{...meta('SETT'),fineUltimoRiposo:mode===6?-6*1440+960:-3*1440+420,riposiRidottiDopoUltimoSettimanale:mode===3?1:0,
   guidaSettimanaPrecedente:mode===4?3300:2100+(j*17)%900,guidaPrimaRiposoCorrente:mode===4?(sabato?2050:1200):sabato?1400+(j*21)%900:650+(j*23)%400,
   lavoroPrimaRiposoCorrente:mode===8?(sabato?3420:1500):sabato?2300+(j*23)%700:1150+(j*23)%400}};
 if(r.settimanale.lavoroPrimaRiposoCorrente<r.settimanale.guidaPrimaRiposoCorrente)r.settimanale.lavoroPrimaRiposoCorrente=r.settimanale.guidaPrimaRiposoCorrente+45;
 return r;
}
export function fixtureOre73(i){const f=fixtureRipianifica73(i);return {...f,candidati:f.candidati.map((p,j)=>({...p,registroOre:registroOreFixture73(p.x,i,j)}))};}
