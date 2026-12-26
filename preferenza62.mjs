/** Fase 6.2: guardrail di ricerca; non modifica il conteggio degli extra.
 * Una ridistribuzione delle medesime richieste non può aumentare le
 * indennità giornaliere come unico beneficio operativo. Non limita
 * l'importo spettante, né l'assegnazione di nuove richieste. */
function indennitaPerData(p){
  const m=new Map();
  for(const r of p.economia.righe){
    if(r.completato||r.congelato)continue;
    for(const v of r.extraVoci??[]){
      if(v.codice!=='sabatoTrasferta'||v.stato!=='programmato'||!Number.isSafeInteger(v.cents)||v.cents<=0)continue;
      const x=m.get(r.data)??{n:0,cents:0};x.n++;x.cents+=v.cents;m.set(r.data,x);
    }
  }
  return m;
}
const pair=r=>JSON.stringify([r.sgancio,r.aggancio]);
export function vincoloExtra62(c,b){
  const x=c.metriche,y=b.metriche;
  // tenta() already proves the incumbent's assigned requests remain.
  // Leave the legacy path unchanged and protect actual operational gains.
  if(x.assegnati!==y.assegnati)return null;
  const before=indennitaPerData(b),after=indennitaPerData(c);
  const more=[...after].some(([day,v])=>v.n>(before.get(day)?.n??0)||v.cents>(before.get(day)?.cents??0));
  if(!more)return null;
  const linked=new Set(c.rotazioni.filter(r=>r.fisica!==false&&r.coerente!==false).map(pair));
  if(b.rotazioni.some(r=>r.fisica!==false&&r.coerente!==false&&!linked.has(pair(r))))return 'ROTAZIONE_SPEZZATA_PER_EXTRA';
  if(x.vuotoMin>y.vuotoMin+1e-8)return 'VUOTO_AGGIUNTIVO_PER_EXTRA';
  const gain=x.vuotoMin<y.vuotoMin-1e-8||x.ritardi<y.ritardi||x.minutiRitardo<y.minutiRitardo-1e-8||x.rotazioniProposte>y.rotazioniProposte;
  return gain?null:'EXTRA_SENZA_BENEFICIO_OPERATIVO';
}
