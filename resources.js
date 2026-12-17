import { normalizeTrip } from './engine.js';
/** Assegna i semirimorchi per intervalli (nessuna doppia assegnazione). Un semirimorchio lasciato al cliente (sgancio) resta occupato fino a fine viaggio. */
export function assignTrailers(plan, trailers, tripOf) {
  const items = []; for (const b of plan.byDriver) for (const x of b.ev.per) { const t = tripOf(x.id); if (t) items.push({ id: x.id, from: x.begin, to: x.end, formato: t.formato, day: Math.floor(x.begin / 1440) }); }
  items.sort((a, b) => a.from - b.from); const free = Object.fromEntries(trailers.map(t => [t.id, -Infinity])), out = {}, unmet = [];
  for (const it of items) {
    const ok = trailers.filter(t => !t.guasto && (!t.formati?.length || t.formati.includes(it.formato)) && !(t.indisponibile || []).includes(new Date(it.day * 86400000).toISOString().slice(0, 10)) && free[t.id] <= it.from).sort((a, b) => free[b.id] - free[a.id])[0];
    if (!ok) { unmet.push(it.id); continue; } out[it.id] = ok.id; free[ok.id] = it.to;
  }
  const busy = items.length ? items.reduce((s, i) => s + (i.to - i.from), 0) : 0;
  return { assign: out, unmet, utilizzo: trailers.length ? busy / trailers.length : 0 };
}
export function checkResources(plan, tripOf) {
  const err = [], byC = {}; for (const b of plan.byDriver) for (const x of b.ev.per) { const t = tripOf(x.id); if (t?.container) (byC[t.container] ||= []).push([x.begin, x.end, x.id]); }
  for (const [c, v] of Object.entries(byC)) { v.sort((a, b) => a[0] - b[0]); for (let i = 1; i < v.length; i++) if (v[i][0] < v[i - 1][1]) err.push('container ' + c + ' in due viaggi sovrapposti (' + v[i - 1][2] + ', ' + v[i][2] + ')'); }
  return err;
}
const H = ['cliente', 'operazione', 'tipo', 'booking', 'container', 'compagnia', 'formato', 'data', 'ora', 'ritiro', 'destinazione', 'riconsegna', 'priorita', 'valore'];
export function parseCsv(text) {
  const rows = []; let cur = [], f = '', q = false; const t = String(text).replace(/^\uFEFF/, '');
  const l0 = t.split('\n')[0], cnt = c => (l0.match(new RegExp(c === '\t' ? '\t' : '\\' + c, 'g')) || []).length, sep = [';', '\t', ','].reduce((b, c) => (cnt(c) > cnt(b) ? c : b), ',');
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === sep) { cur.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; cur.push(f); f = ''; if (cur.some(x => x.trim())) rows.push(cur); cur = []; } else f += c; }
  if (f || cur.length) { cur.push(f); if (cur.some(x => x.trim())) rows.push(cur); }
  const head = (rows.shift() || []).map(h => h.trim().toLowerCase());
  return { head, missing: ['cliente', 'compagnia', 'formato', 'data', 'ora', 'ritiro', 'destinazione'].filter(h => !head.includes(h)), rows: rows.map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()]))) };
}
export { H as CSV_HEAD };
