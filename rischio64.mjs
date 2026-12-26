/** Fase 6.4 — ranking approssimativo, MAI un gate economico o operativo.
 * Usa esclusivamente il piano candidato nominale/ledger noto e la matrice
 * di percorrenza già disponibile, non statistiche future o verità del replay.
 * Durate, tratte e compensi possono cambiare dopo una riassegnazione:
 * per questo ogni proposta va ricalcolata esattamente da tenta(). */
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const order=(a,b)=>a.start-b.start||cmp(a.id,b.id);
const pos=x=>Math.max(0,x);
const finite=Number.isFinite;
export function creaOrdinatore64({piano,righe,saldi,tt,scenari}){
  const groups=new Map(piano.byDriver.map(g=>[g.driver.id,g])),T=new Map(piano.byDriver.flatMap(g=>g.trips.map(t=>[t.id,t])));
  const amounts=new Map(righe.map(r=>[r.id,r.nettoCents])),durate=new Map();
  for(const g of piano.byDriver){
    const by=new Map();for(const x of g.ev.seg){if(!x.trip||x.k==='guida-vuoto')continue;const z=by.get(x.trip)??{guida:0,servizio:0};
      if(x.k==='guida-carico')z.guida+=x.to-x.from;if(x.k==='servizio')z.servizio+=x.to-x.from;by.set(x.trip,z);}
    for(const p of g.ev.per){const d=by.get(p.id)??{guida:0,servizio:0};durate.set(p.id,{span:p.end-p.begin,...d});}
  }
  const known=[...saldi.values()].filter(x=>x.media!=null&&finite(x.media)&&x.giorni>0);
  const mean=known.length?known.reduce((n,x)=>n+x.media,0)/known.length:0;
  const variance=known.reduce((n,x)=>n+(x.media-mean)**2,0),floor=Math.min(...known.map(x=>x.media));
  const unit=u=>u.every(id=>finite(amounts.get(id)))?u.reduce((n,id)=>n+amounts.get(id),0):null;
  function econ(from,to,u,v){
    const a=saldi.get(from),b=saldi.get(to),x=unit(u),y=unit(v);
    if(a?.media==null||b?.media==null||x==null||y==null||!known.length)return {classe:2,disp:0,min:0};
    const delta=x-y,ma=a.media-delta/a.giorni,mb=b.media+delta/b.giorni;
    const rates=known.map(k=>k.id===from?ma:k.id===to?mb:k.media),avg=rates.reduce((n,v)=>n+v,0)/rates.length;
    const q=rates.reduce((n,v)=>n+(v-avg)**2,0),m=Math.min(...rates);
    return {classe:ma>=0&&mb>=0&&m>=floor-1e-8&&q<=variance+1e-8?0:1,disp:variance-q,min:m-floor};
  }
  const travel=(a,b)=>{if(a===b)return 0;const v=tt?.[a]?.[b]??tt?.[b]?.[a];return finite(v)&&v>=0?v:null;};
  const cache=new Map();
  function predict(d,seq){
    const ids=[...seq].map(id=>T.get(id)).sort(order),key=JSON.stringify([d,ids.map(t=>t.id)]);
    if(cache.has(key))return cache.get(key);
    const g=groups.get(d);if(!g)return null;
    let loc=g.driver.base,nominalEnd=null,empty=0;const actual=scenari.map(()=>null),rows=scenari.map(()=>new Map());
    for(const t of ids){
      const dur=durate.get(t.id),v=travel(loc,t.ritiro);if(v==null||!dur||!finite(dur.span)||dur.span<0)return null;
      empty+=v;
      const depart=nominalEnd==null?t.start-v:Math.max(nominalEnd,t.start-v);
      const begin=Math.max(t.start,depart+v);nominalEnd=begin+dur.span;
      for(let i=0;i<scenari.length;i++){
        const s=scenari[i],dep=actual[i]==null?depart:Math.max(actual[i],depart);
        const start=Math.max(t.start,dep+v+Math.ceil(v*s.guidaPct/100));
        const late=pos(start-t.start-piano.cfg.tolerance);
        // Current duration is only a ranking estimate. Legal breaks,
        // new contextual traffic, terminal closures and service may differ.
        actual[i]=start+dur.span+Math.ceil(dur.guida*s.guidaPct/100)+Math.ceil(dur.servizio*s.servizioPct/100);
        if(late>0)rows[i].set(t.id,late);
      }
      loc=t.tipo==='diretto'?t.riconsegna:t.via?.at(-1)?.sito??t.destinazione;
    }
    const result={empty,rows};if(cache.size<4000)cache.set(key,result);return result;
  }
  const seq=d=>groups.get(d)?.trips.map(t=>t.id)??[];
  function rank(o){
    const {from,to,u,v}=o,e=econ(from,to,u,v);
    const a=seq(from),b=seq(to),A=predict(from,a),B=predict(to,b),C=predict(from,[...a.filter(id=>!u.includes(id)),...v]),D=predict(to,[...b.filter(id=>!v.includes(id)),...u]);
    let eliminated=0,added=0,delta=0,vuoto=Infinity,known=false;
    if(A&&B&&C&&D){known=true;vuoto=C.empty+D.empty-A.empty-B.empty;
      for(let i=0;i<scenari.length;i++){
        const before=new Map([...A.rows[i],...B.rows[i]]),after=new Map([...C.rows[i],...D.rows[i]]);
        for(const [id,n] of before){if(!after.has(id))eliminated++;delta+=n;}
        for(const [id,n] of after){if(!before.has(id)||n>before.get(id))added++;delta-=n;}
      }
    }
    return {...o,economiaStimata:e.classe,stimaNota:known,eliminatiStimati:eliminated,peggioratiStimati:added,minutiStimati:delta,vuotoStimato:vuoto};
  }
  return rank;
}
/** Estimated good candidates first; no estimate excludes a candidate. */
export function confrontaRischio64(a,b){
  const good=x=>x.stimaNota&&x.eliminatiStimati>0&&x.peggioratiStimati===0;
  return a.economiaStimata-b.economiaStimata||Number(good(b))-Number(good(a))||a.conflicts-b.conflicts||b.eliminatiStimati-a.eliminatiStimati||a.peggioratiStimati-b.peggioratiStimati||b.minutiStimati-a.minutiStimati||a.vuotoStimato-b.vuotoStimato||b.rank-a.rank||a.v.length-b.v.length||cmp(a.u[0],b.u[0])||cmp(a.to,b.to)||cmp(a.v[0]??'',b.v[0]??'');
}
