import {fixtureFlotta73} from './flotta-fixture.mjs';
/** New ex-ante synthetic declarations: neither real observations nor derived
 * from successful plans. Nominal and stress must both validate each window. */
export function fixtureRipianifica73(i){
 const f=fixtureFlotta73(i);
 const candidati=f.candidati.map((p,j)=>{
  const x=p.x,c=x.cliente,pauseAttestate=[],scope=(n,offerta,task,sede,da,a)=>({fonte:'fixture sintetica',verificato:true,confermato:true,riferimento:x.id+'-LIB-'+n,candidato:x.id,autista:x.driver.id,data:x.data,tipo:'pausa_libera',offerta,task,sede,da,a,liberoDaCompiti:true,noGuida:true,noAttesaServizio:true,noObblighi:true,sostaSicura:true,attesaSeparata:true});
  if((i+j)%3!==0){
   const offers=[{riferimento:null,ora:c?.appuntamento?.ora,eventi:c?.eventi},...p.offerte.map(o=>({riferimento:o.riferimento,ora:o.tipo==='appuntamento'?o.ora:c?.appuntamento?.ora,eventi:o.tipo==='appuntamento'?o.eventi:c?.eventi}))];
   for(const [k,o] of offers.entries()){
    if(c?.nome==='Action'&&Number.isSafeInteger(o.ora)){const da=o.ora+[90,120,150][(i+j)%3];pauseAttestate.push(scope(k+'A',o.riferimento,c.id,c.sede,da,da+45));}
    if(c?.eventi&&o.eventi?.length===2){const ag=o.eventi[1],da=ag.ora-15;pauseAttestate.push(scope(k+'C',o.riferimento,c.id,ag.sede,da,ag.ora));}
    // Separate declared waiting at the yard; not an assumption that all
    // operational standby or terminal service is free.
    if((i+j)%5===0)pauseAttestate.push(scope(k+'P',o.riferimento,'raccordo','P',765,810));
    // Dispatcher explicitly permits temporary relief from operational standby.
    // Appointment, physical movements and band duration remain unchanged.
    const afternoon=x.porto.find(t=>t.fascia==='P');
    if(afternoon&&(i+j)%4!==0){const da=[930,960,990][(i+j)%3];pauseAttestate.push({...scope(k+'R',o.riferimento,afternoon.id,'P',da,da+45),rilascioOperativo:true});}
   }
  }
  return {...p,pauseAttestate};
 });
 const make=(tipo,n,props)=>({fonte:'fixture sintetica',verificato:true,confermato:true,riferimento:'INC-'+i+'-'+n,data:f.data,tipo,...props});
 const incidenti=i%4===0?[make('chiusura_terminale','1',{sede:'conateco',da:480,a:600})]:i%4===1?[make('ritardo_operativo','2',{sede:'sct',da:540,a:720})]:i%4===2?[make('risorsa_indisponibile','3',{risorsa:candidati[3].x.mezzo.risorsa,da:420,a:1080})]:[];
 return {...f,candidati,incidenti};
}
