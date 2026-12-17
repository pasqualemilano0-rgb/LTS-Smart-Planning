import { verify } from './verify.mjs';
import { normalizeTrip } from '../engine.js';
import { checkResources, assignTrailers } from '../resources.js';
/** Verifica indipendente V3: V2.x + accettazioni carico (da segmenti), doppio uso container, semirimorchi senza sovrapposizioni. */
export function verify3(plan, trips, env, trailers, byNum = {}) {
  const err = verify(plan, trips, env), byId = Object.fromEntries(trips.map(t => [t.id, normalizeTrip(t)]));
  for (const b of plan.byDriver) for (const x of b.ev.per) {
    const t = byId[x.id], cc = byNum[t?.container], dd = cc && (cc.dispConfermata || cc.dispPrevista);
    if (dd && x.begin < Date.parse(dd + ':00Z') / 60000) err.push('ritiro prima della disponibilità ' + t.id);
    if (!t?.acc) continue;
    const g = b.ev.seg.filter(s => s.trip === t.id && s.k === 'guida-carico'), arr = g.length ? g[g.length - 1].to : null, sv = b.ev.seg.filter(s => s.trip === t.id && s.k === 'servizio').pop();
    if (arr != null && t.acc.z != null && arr > t.acc.z) err.push('cut-off superato ' + t.id);
    if (sv && t.acc.a != null && sv.from < t.acc.a) err.push('consegna prima dell’apertura ' + t.id);
  }
  err.push(...checkResources(plan, id => byId[id]));
  if (trailers) { const r = assignTrailers(plan, trailers, id => byId[id]); const by = {}; for (const [id, tr] of Object.entries(r.assign)) { const p = plan.byDriver.flatMap(b => b.ev.per).find(q => q.id === id); (by[tr] ||= []).push([p.begin, p.end, id]); } for (const v of Object.values(by)) { v.sort((a, b) => a[0] - b[0]); for (let i = 1; i < v.length; i++) if (v[i][0] < v[i - 1][1]) err.push('semirimorchio doppio ' + v[i][2]); } }
  return err;
}
