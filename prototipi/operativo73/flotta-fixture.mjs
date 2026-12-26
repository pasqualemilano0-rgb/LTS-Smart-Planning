import {fixtureOperativo73} from './fixture.mjs';
import {fixtureAlternative73} from './alternative-fixture.mjs';
import {DE_MATTEIS_TIPICO73} from '../../flotta73.mjs';
const times=DE_MATTEIS_TIPICO73.map(s=>s.ora);
const p=(x,ref)=>({fonte:'fixture sintetica',verificato:true,confermato:true,riferimento:x.id+'-'+ref,candidato:x.id,autista:x.driver.id,data:x.data});
export function fixtureFlotta73(i){
 const candidati=[];
 for(let j=0;j<25;j++){
  const dm=j<12;let x,offerte=[];
  if(dm){
   const ora=times[(j+i)%4],ordine=ora===480||ora===600?'cliente_porto':ora===960?'porto_cliente':'solo_cliente';
   x=fixtureOperativo73(i,j,{nome:'De Matteis',ordine,ora,geometria:'stessa_sede'});
   const c=x.cliente;
   // An offer exists only in selected simulations and is separately attested.
   // No artificial new demand or slot beyond the explicit fixture calendar.
   if((j+i)%3!==0){
    const alt=times[(times.indexOf(ora)+1)%4],delta=alt-ora;
    offerte.push({...p(x,'ALT-SLOT'),tipo:'appuntamento',task:c.id,sede:c.sede,cliente:c.nome,servizio:c.servizio,ora:alt,idCoppia:c.idCoppia,eventi:c.eventi.map((e,k)=>({...p(x,'ALT-E'+k),evento:e.id,sede:e.sede,operazione:e.operazione,risorsa:e.risorsa,fisso:true,ora:e.ora+delta}))});
   }
  }else{
   const f=fixtureAlternative73(i,j);x=f.x;offerte=f.offerte;
  }
  // Controlled shared tractor contention, not real equipment records.
  if(j===6||j===7)x.mezzo.risorsa='TRATTORE-CONDIVISO-'+i;
  const c=x.cliente,sg=c?.eventi?.[0],posizioni=[];
  if(c?.nome==='De Matteis'&&sg){
   for(const [offerta,ora] of [[null,sg.ora],...offerte.filter(o=>o.tipo==='appuntamento').map(o=>[o.riferimento,o.ora])]){
    if(times.includes(ora))posizioni.push({...p(x,'POS-'+(offerta??'base')),cliente:c.nome,sede:sg.sede,ora,evento:sg.id,container:sg.risorsa,operazione:'sgancio',offerta});
   }
  }
  const storico={...p(x,"STORICO"),completo:true,finoAl:"2027-01-12",cents:10000+(j*317+i*137)%40000};
  candidati.push({x,offerte,posizioni,storico});
 }
 const data=candidati[0].x.data;
 // Not an inference of opening: each day/site/slot explicitly simulated
 // confirmed, with independently occupied positions and occasional unknown.
 const slot=times.filter((_,k)=>(i+k)%19!==0).map((ora,k)=>({data,sede:'DM-SG-DEMO',cliente:'De Matteis',ora,capienza:2,occupati:(i+k)%5===0?1:0,fonte:'fixture sintetica',verificato:true,confermato:true,riferimento:'SLOT-'+i+'-'+ora}));
 return {data,candidati,slot};
}
