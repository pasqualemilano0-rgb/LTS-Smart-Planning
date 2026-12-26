import {fixtureOperativo73} from './fixture.mjs';
/** Independent paired experiment: explicit options declared deterministically
 * before evaluating either baseline or alternative; no real permissions. */
export function fixtureAlternative73(i,j){
 const x=fixtureOperativo73(i,j),offerte=[],f=(tipo,n)=>({fonte:'fixture sintetica',verificato:true,riferimento:x.id+'-ALT-'+n,candidato:x.id,data:x.data,autista:x.driver.id,confermato:true,tipo});
 if((i+j)%3!==0){
  for(const [k,p] of x.porto.entries()){
   const h=p.fascia==='M'?(p.partenza===420?480:420):(p.partenza===765?795:765);
   offerte.push({...f('partenza_porto','P'+k),task:p.id,fascia:p.fascia,terminale:p.terminal,partenza:h,fineImpegno:p.incargo.fineImpegno});
  }
 }
 if((i+2*j)%5===0)offerte.push({...f('pausa','PAUSA'),da:420,a:x.data==='2027-01-16'?780:1080,soloGapPiazzale:true,liberoDaCompiti:true,noGuida:true,noAttesaServizio:true,noObblighi:true});
 if(x.cliente&&(i+3*j)%4!==0){
  const c=x.cliente;
  // Exact alternate confirmations, not arbitrary widening of fixed slots.
  for(const delta of [-30,30]){
   const n=delta<0?'A1':'A2',o={...f('appuntamento',n),task:c.id,sede:c.sede,cliente:c.nome,servizio:c.servizio,ora:c.appuntamento.ora+delta};
   if(c.eventi){o.idCoppia=c.idCoppia;o.eventi=c.eventi.map((e,k)=>({...f('appuntamento',n+'E'+k),evento:e.id,sede:e.sede,operazione:e.operazione,risorsa:e.risorsa,fisso:true,ora:e.ora+delta}));}
   offerte.push(o);
  }
 }
 return {x,offerte};
}
