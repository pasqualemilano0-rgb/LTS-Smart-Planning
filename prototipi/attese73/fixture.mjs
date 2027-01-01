import {fixtureNavetta73} from '../capacita73/fixture.mjs';
import {propostaAttese73} from '../../propostaAttese73.mjs';
const meta={verificato:true,fonte:'slot alternativo sintetico esplicito',rilevatoIl:'2027-01-12T08:00:00Z'};
export function demoAttese73(mode='flessibile'){
 const {input,date}=fixtureNavetta73('mista'),t=input.trips.find(t=>t.id==='C'),proof={id:t.id,uid:t.uid,data:t.data,oraAttuale:t.ora,flessibile:true,orari:['12:15','12:30','13:00'],...meta};
 const x={...input,attese73:{attivo:true,modalita:'simulazione',maxSpostamentoMin:120,maxTentativi:5,tempoMs:5000,alternative:mode==='fisso'?[]:[proof],...meta}};
 if(mode==='confermato')x.confermati={C:'D1'};
 if(mode==='chiuso')x.attese73={...x.attese73,alternative:[{...proof,orari:['11:00']}]};
 return {r:propostaAttese73(x),input:x,date};
}
