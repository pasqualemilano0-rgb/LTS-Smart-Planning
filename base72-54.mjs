/** V7.2 Fase 5.4: generazione base isolata, invariata nella semantica.
 * Le due ricerche legacy sono riprese da assign53.mjs (SHA e parità verificati)
 * per non modificare i file pubblicati della V7.1. Solo la valutazione di una
 * identica sequenza di dati nello stesso snapshot può essere riutilizzata.
 * Il chiamante deve attestare uno snapshot puro e immutabile; altrimenti
 * il percorso legacy resta quello predefinito. Nessuna cache persistente.
 */
import { planTrips, evaluate, compat, normalizeTrip } from './engine.js';
import { vincoliSemirimorchio, completaPiano } from './autisti.js';
import { economia, preparaAutisti, targets } from './assign53.mjs';
import { planTrips55, vincoliSemirimorchio55, statistichePlan55 } from './plan-base72-55.mjs';
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
const std=a=>{const m=mean(a);return Math.sqrt(mean(a.map(x=>(x-m)**2)));};
function valutaMemo(){
  const perDriver=new WeakMap(),memoTrip=new WeakMap(),stats={calls:0,hits:0,misses:0,entries:0};let serial=0;
  function token(t){if(!memoTrip.has(t))memoTrip.set(t,serial++);return memoTrip.get(t);}
  const evalua=(d,ts,env,cfg)=>{stats.calls++;let map=perDriver.get(d);if(!map){map=new Map();perDriver.set(d,map);}const key=ts.map(token).join(',');if(map.has(key)){stats.hits++;return map.get(key);}stats.misses++;const ev=evaluate(d,ts,env,cfg);if(stats.entries<8000){map.set(key,ev);stats.entries++;}return ev;};
  return {evalua,stats};
}
const costoPiano = (E, base, tg) => { const P = Object.keys(E).map(i => (base[i] ?? 0) + E[i].earn); return std(P) + Math.sqrt(mean(P.map(x => Math.max(0, tg - x) ** 2))) + 0.5 * Object.values(E).reduce((s, e) => s + e.empty / 60, 0) / Object.keys(E).length; };
/** Miglioramento a valle: (1) inserisce i viaggi non assegnati dove la sequenza resta valida con il minimo vuoto aggiunto (a parità, l'autista più lontano dall'obiettivo); (2) sposta viaggi tra autisti solo se riduce la guida a vuoto totale senza peggiorare equità/obiettivo. Ogni sequenza è riconvalidata da evalua(); nessun dato inventato. */
function miglioraIsolato(plan, trips, drivers, env, cfg, eco, { locks = {}, passi = 3, evalua = evaluate, pianifica = planTrips } = {}) {
  const T = Object.fromEntries(trips.map(t => [t.id, normalizeTrip(t)])), D = Object.fromEntries(drivers.map(d => [d.id, d])), tg = targets(cfg).mensile, base = Object.fromEntries(eco.map(e => [e.id, e.proiezione]));
  const by = (a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id)), seq = {}, ev = {};
  for (const d of drivers) { const b = plan.byDriver.find(x => x.driver.id === d.id); seq[d.id] = b ? b.trips.map(t => T[t.id] ?? t) : []; ev[d.id] = b ? b.ev : evalua(d, [], env, cfg); }
  const emp = E => Object.values(E).reduce((x, e) => x + e.empty, 0), avail = id => (eco.find(e => e.id === id)?.giornateDisponibili ?? 1) > 0; let inseriti = 0, spostati = 0;
  for (const u of plan.unassigned) {
    const t = T[u.id]; if (!t || locks[t.id] || t.merged || ['IMPOSSIBILE_DA_SOLO', 'NESSUN_MEZZO_COMPATIBILE', 'PERCORRENZA', 'PORTO_CHIUSO'].includes(u.code)) continue; let best = null;
    for (const d of drivers) { if (!compat(d, t) || !avail(d.id)) continue; const b = [...seq[d.id], t].sort(by), e = evalua(d, b, env, cfg); if (!e.ok) continue; const add = e.empty - ev[d.id].empty, far = (base[d.id] ?? 0) + ev[d.id].earn, sc = [add, far]; if (!best || sc[0] < best.sc[0] - 1e-9 || (Math.abs(sc[0] - best.sc[0]) <= 1e-9 && sc[1] < best.sc[1])) best = { d: d.id, b, e, sc }; }
    if (best) { seq[best.d] = best.b; ev[best.d] = best.e; inseriti++; }
  }
  for (let it = 0; it < passi; it++) {
    const c0 = costoPiano(ev, base, tg), e0 = emp(ev); let found = null;
    for (const hi of Object.keys(seq)) for (const t of seq[hi]) {
      if (locks[t.id] || t.merged) continue; const a = seq[hi].filter(x => x.id !== t.id), ea = evalua(D[hi], a, env, cfg); if (!ea.ok) continue;
      for (const lo of Object.keys(seq)) { if (lo === hi || !compat(D[lo], t) || !avail(lo)) continue; const b = [...seq[lo], t].sort(by), eb = evalua(D[lo], b, env, cfg); if (!eb.ok) continue;
        const E1 = { ...ev, [hi]: ea, [lo]: eb }, v = e0 - emp(E1), c = costoPiano(E1, base, tg); if (v >= 1 && c <= c0 + 1e-9 && (!found || v > found.v)) found = { hi, lo, a, b, ea, eb, v }; }
    }
    if (!found) break; seq[found.hi] = found.a; seq[found.lo] = found.b; ev[found.hi] = found.ea; ev[found.lo] = found.eb; spostati++;
  }
  if (!inseriti && !spostati) return { plan, inseriti: 0, spostati: 0 };
  const asg = Object.fromEntries(Object.entries(seq).flatMap(([d, v]) => v.map(t => [t.id, d]))), p2 = pianifica(trips, drivers, env, cfg, { locks: { ...asg, ...locks } });
  const meglio = p2.unassigned.length < plan.unassigned.length || (p2.unassigned.length === plan.unassigned.length && p2.kpi.emptyMin < plan.kpi.emptyMin - 1e-9);
  return meglio ? { plan: p2, inseriti, spostati } : { plan, inseriti: 0, spostati: 0 };
}
/** Riequilibrio: sposta o scambia viaggi tra l'autista più avanti e il più indietro rispetto all'obiettivo; accettato solo se evalua() convalida entrambe le sequenze, i non assegnati e la guida a vuoto totale non aumentano e il costo cala. */
function riequilibraIsolato(plan, trips, drivers, env, cfg, eco, { locks = {}, iters = 40, evalua = evaluate, pianifica = planTrips } = {}) {
  const T = Object.fromEntries(trips.map(t => [t.id, normalizeTrip(t)])), D = Object.fromEntries(drivers.map(d => [d.id, d])), tg = targets(cfg).mensile, base = Object.fromEntries(eco.map(e => [e.id, e.proiezione]));
  const seq = Object.fromEntries(plan.byDriver.map(b => [b.driver.id, b.trips.map(t => T[t.id] ?? t)])), ev = Object.fromEntries(plan.byDriver.map(b => [b.driver.id, b.ev]));
  const avail = id => (eco.find(e => e.id === id)?.giornateDisponibili ?? 1) > 0;
  const cost = E => costoPiano(E, base, tg);
  const emp = E => Object.values(E).reduce((x, e) => x + e.empty, 0), cap = emp(ev) + 1e-9; let best = cost(ev), moved = 0; const by = (a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id));
  for (let it = 0; it < iters; it++) {
    const ids = Object.keys(ev).sort((x, y) => (base[y] ?? 0) + ev[y].earn - (base[x] ?? 0) - ev[x].earn), his = ids.slice(0, 5), los = ids.filter(avail).slice(-8).reverse();
    let found = null;
    for (const hi of his) for (const lo of los) {
      if (hi === lo) continue;
      for (const t of seq[hi]) {
        if (locks[t.id] || t.merged || !compat(D[lo], t)) continue;
        const b = [...seq[lo], t].sort(by), a = seq[hi].filter(x => x.id !== t.id), eb = evalua(D[lo], b, env, cfg); if (!eb.ok) continue;
        const ea = evalua(D[hi], a, env, cfg); if (ea.ok) { const E1 = { ...ev, [hi]: ea, [lo]: eb }, c = cost(E1); if (emp(E1) <= cap && c < best - 1e-9 && (!found || c < found.c)) found = { hi, lo, a, b, ea, eb, c }; }
        for (const u of seq[lo]) {
          if (locks[u.id] || u.merged || (u.valore ?? 0) >= (t.valore ?? 0) || !compat(D[hi], u)) continue;
          const a2 = [...a, u].sort(by), b2 = b.filter(x => x.id !== u.id), ea2 = evalua(D[hi], a2, env, cfg), eb2 = ea2.ok ? evalua(D[lo], b2, env, cfg) : null; if (!ea2.ok || !eb2.ok) continue;
          const E2 = { ...ev, [hi]: ea2, [lo]: eb2 }, c = cost(E2); if (emp(E2) <= cap && c < best - 1e-9 && (!found || c < found.c)) found = { hi, lo, a: a2, b: b2, ea: ea2, eb: eb2, c };
        }
      }
    }
    if (!found) break; seq[found.hi] = found.a; seq[found.lo] = found.b; ev[found.hi] = found.ea; ev[found.lo] = found.eb; best = found.c; moved++;
  }
  if (!moved) return { plan, moved: 0 };
  const asg = Object.fromEntries(Object.entries(seq).flatMap(([d, v]) => v.map(t => [t.id, d]))), p2 = pianifica(trips, drivers, env, cfg, { locks: { ...asg, ...locks } });
  return p2.unassigned.length <= plan.unassigned.length ? { plan: p2, moved } : { plan, moved: 0 };
}

/** Profilazione per fasi. Il chiamante può confrontare il piano intero
 * con creaBase71 prima di usarlo; cache abilitata soltanto su snapshot puro.
 * La ricostruzione finale resta planTrips originale, non un risultato memo.
 */
export function creaBase72({trips,drivers,env,cfg,oggi,confermati={},sost,tuttiViaggi=[],avanzato=true,esclusioniOperative=[],snapshotPuro=false,plan55=true}){
  const times={},clock=()=>performance.now();let t=clock();const T=structuredClone(trips),D=structuredClone(drivers),opts=Object.fromEntries(confermati instanceof Map?confermati:Object.entries(confermati));
  const blocked=new Map();for(const x of esclusioniOperative){if(typeof x?.id!=='string'||!x.id.trim()||blocked.has(x.id))throw Error('esclusioni operative: ID mancante o duplicato');blocked.set(x.id,x);}
  const use55=snapshotPuro===true&&plan55!==false,stats55=use55?statistichePlan55():null;
  const pianifica=use55?(...args)=>planTrips55(...args,stats55):planTrips;
  const vin=use55?vincoliSemirimorchio55(T.filter(t=>!blocked.has(t.id)),D,env,cfg,opts,sost,stats55):vincoliSemirimorchio(T.filter(t=>!blocked.has(t.id)),D,env,cfg,opts,sost);vin.esclusi.push(...blocked.values());times.preparazione=clock()-t;t=clock();
  const memo=snapshotPuro===true?valutaMemo():null;
  let p;if(!avanzato){p=pianifica(vin.trips,D,env,cfg,{locks:vin.locks});times.piano=clock()-t;}else{
    const eco=economia({drivers:D,trips:structuredClone(tuttiViaggi),assign:{},cfg,oggi}),prep=preparaAutisti(D,eco,cfg);times.economia=clock()-t;t=clock();
    const p0=pianifica(vin.trips,prep,env,cfg,{locks:vin.locks});times.piano=clock()-t;t=clock();
    const eq=riequilibraIsolato(p0,vin.trips,prep,env,cfg,eco,{locks:vin.locks,evalua:memo?.evalua??evaluate,pianifica});times.riequilibrio=clock()-t;t=clock();
    const mg=miglioraIsolato(eq.plan,vin.trips,prep,env,cfg,eco,{locks:vin.locks,evalua:memo?.evalua??evaluate,pianifica});times.miglioramento=clock()-t;p=mg.plan;
  }
  t=clock();const piano=completaPiano(p,vin);times.completamento=clock()-t;return {piano,tempi:times,cache:memo?.stats??null,planCache:stats55};
}
