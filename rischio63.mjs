/** Fase 6.3 — stress deterministico su tempi già pianificati.
 * Non è una previsione statistica né una verifica normativa.
 * Nessun ritardo presunto senza ipotesi esplicite; non legge lo storico.
 * Le pause minime e i riposi nominali non vengono consumati dal ritardo. */
const finite=x=>Number.isFinite(x);
const pos=x=>Math.max(0,x);
const ord=(a,b)=>a<b?-1:a>b?1:0;
export function configuraRischio63(profilo){
  if(profilo==null)return null;
  if(!Array.isArray(profilo)||!profilo.length||profilo.length>4)throw Error('Scenari rischio non validi');
  const ids=new Set();
  return Object.freeze(profilo.map(s=>{
    if(typeof s?.id!=='string'||!s.id.trim()||ids.has(s.id)||typeof s.fonte!=='string'||!s.fonte.trim()||![s.guidaPct,s.servizioPct].every(v=>finite(v)&&v>=0&&v<=200))throw Error('Ipotesi rischio non valide');
    ids.add(s.id);
    return Object.freeze({id:s.id,fonte:s.fonte,guidaPct:s.guidaPct,servizioPct:s.servizioPct});
  }));
}
function sequenza(g,cfg,s){
  if(!finite(cfg?.tolerance)||cfg.tolerance<0||!finite(cfg?.breakMin)||cfg.breakMin<0||!finite(cfg?.dailyRest)||cfg.dailyRest<0)return null;
  if(!Array.isArray(g.ev?.seg)||!Array.isArray(g.ev?.per))return null;
  const seg=g.ev.seg,per=g.ev.per;
  if(seg.some((x,i)=>!finite(x.from)||!finite(x.to)||x.from>x.to||(i>0&&x.from<seg[i-1].to)||!['guida-vuoto','guida-carico','servizio','attesa','pausa'].includes(x.k))||per.some((p,i)=>!finite(p.begin)||!finite(p.start)||!finite(p.end)||p.begin<p.start||p.end<p.begin||(i>0&&p.begin<per[i-1].begin)))return null;
  let delay=0,previousEnd=null,i=0;const rows=[];
  const apply=x=>{
    if(previousEnd!=null&&x.from>previousEnd){
      // A gap outside the recorded segments may be a daily/weekly rest.
      // Credit only the excess above a full daily rest; do not borrow from it.
      delay=pos(delay-pos(x.from-previousEnd-cfg.dailyRest));
    }
    const duration=x.to-x.from;
    if(x.k==='guida-vuoto'||x.k==='guida-carico')delay+=Math.ceil(duration*s.guidaPct/100);
    else if(x.k==='servizio')delay+=Math.ceil(duration*s.servizioPct/100);
    else if(x.k==='attesa')delay=pos(delay-duration);
    else if(x.k==='pausa')delay=pos(delay-pos(duration-cfg.breakMin));
    previousEnd=x.to;
  };
  for(const p of per){
    while(i<seg.length&&seg[i].to<=p.begin)apply(seg[i++]);
    // The pickup must occur at a segment boundary. Unknown/invalid
    // structure is not an optimistic zero-risk assessment.
    if(i<seg.length&&seg[i].from<p.begin&&seg[i].to>p.begin)return null;
    // A prior shift may finish long before a pickup with zero empty drive.
    if(previousEnd!=null&&p.begin>previousEnd&&(i>=seg.length||seg[i].from>=p.begin)){
      delay=pos(delay-pos(p.begin-previousEnd-cfg.dailyRest));previousEnd=p.begin;
    }
    const excess=pos(p.begin+delay-p.start-cfg.tolerance);
    rows.push({id:p.id,autista:g.driver.id,minuti:excess});
  }
  return rows;
}
export function valutaRischio63(p,profilo){
  const cfg=p?.cfg;
  if(!profilo||!Array.isArray(p?.byDriver))return null;
  const scenari=[];
  for(const s of profilo){
    const righe=[];for(const g of p.byDriver){const rows=sequenza(g,cfg,s);if(rows===null)return null;righe.push(...rows);}
    righe.sort((a,b)=>ord(a.id,b.id)||ord(a.autista,b.autista));
    const a=righe.filter(x=>x.minuti>0);
    scenari.push({id:s.id,ritiriARischio:a.length,minutiEccedenza:a.reduce((n,x)=>n+x.minuti,0),massimoMin:Math.max(0,...a.map(x=>x.minuti)),righe:a});
  }
  return {stato:'stress_sintetico',scenari};
}
/** Solo Pareto: non si sposta il rischio da uno scenario all'altro. */
export function miglioraRischio63(a,b){
  if(!a||!b||a.scenari.length!==b.scenari.length)return false;
  let eliminated=false;
  for(let i=0;i<a.scenari.length;i++){
    const x=a.scenari[i],y=b.scenari[i];if(x.id!==y.id)return false;
    for(const k of ['ritiriARischio','minutiEccedenza','massimoMin']){
      if(!finite(x[k])||!finite(y[k])||x[k]>y[k])return false;

    }
    if(!Array.isArray(x.righe)||!Array.isArray(y.righe))return false;
    const before=new Map(y.righe.map(r=>[r.id,r.minuti])),after=new Map(x.righe.map(r=>[r.id,r.minuti]));
    // Rather than move the stress exposure to another pickup, preserve
    // every pickup's envelope and require at least one actual elimination.
    if([...after].some(([id,v])=>!before.has(id)||v>before.get(id)))return false;
    if([...before].some(([id])=>!after.has(id)))eliminated=true;
  }
  return eliminated;
}
