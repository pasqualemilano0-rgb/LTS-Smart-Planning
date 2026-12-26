/** Additional conservative check for simulated duty; Directive 2002/15/EC
 * art. 5. All service/waiting marked as work stays work. F13 only creates
 * a pause after explicit availability proof. Prior tachograph data unknown.
 * Not a legal certification; no exemptions or split driving breaks inferred. */
export function verificaRiposiIntermedi73(timeline){
 const fail=motivo=>({ok:false,motivo,certificazione:false});
 if(!Array.isArray(timeline)||!timeline.length)return fail('TIMELINE_DA_VERIFICARE');
 let work=0,streak=0,breaks=0,last=null;
 for(const [i,s] of timeline.entries()){
  if(!Number.isSafeInteger(s?.from)||!Number.isSafeInteger(s?.to)||s.from<0||s.to>1440||s.to<=s.from||last!==null&&s.from!==last)return fail('TIMELINE_DA_VERIFICARE');
  const n=s.to-s.from;last=s.to;
  if(s.k==='pausa'){if(n>=15&&work>0&&timeline.slice(i+1).some(t=>['guida-carico','guida-vuoto','servizio'].includes(t?.k))){breaks+=n;streak=0;}continue;}
  if(!['guida-carico','guida-vuoto','servizio'].includes(s.k))return fail('ATTIVITA_DA_VERIFICARE');
  work+=n;streak+=n;if(streak>360)return fail('LAVORO_CONTINUO_OLTRE_6H');
 }
 const required=work>540?45:work>=360?30:0;
 if(breaks<required)return fail('RIPOSO_INTERMEDIO_INSUFFICIENTE');
 return {ok:true,motivo:null,lavoroMin:work,pausaMin:breaks,certificazione:false,orePregresseDaVerificare:true};
}
