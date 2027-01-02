/** V5.3 — Assegnazione intelligente degli autisti e apprendimento da risultati effettivi. Sopra il motore (invariato): nessuna tariffa viene creata o modificata. */
import { planTrips, evaluate, compat, normalizeTrip, workingDays } from './engine.js';
import { reliability, MIN_N } from './learn48.js';
import { CALIBRATION as C } from './calibration.js';

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null), r2 = x => Math.round(x * 100) / 100;
const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0), std = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
const ym = d => String(d ?? '').slice(0, 7);
/** Obiettivi modificabili (cfg.targetDay feriale, cfg.targetSaturday, cfg.targetMonth); valori di partenza dalla calibrazione. */
export const targets = cfg => ({ feriale: num(cfg?.targetDay) ?? C.weekdayTarget, sabato: num(cfg?.targetSaturday) ?? C.saturdayTarget, mensile: num(cfg?.targetMonth) ?? C.monthTarget });

/** Giornate lavorative disponibili da `oggi` a fine mese per l'autista (feriali + sabati ancora previsti, meno indisponibilità). */
export function giornateDisponibili(driver, cfg, oggi) {
  const [y, m, d] = oggi.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const sat = cfg.workSaturdays === false ? 0 : Math.max(0, (cfg.saturdaysWorked ?? C.saturdays));
  let n = workingDays(y, m, sat, d);
  for (const u of driver.indisponibile ?? []) { const [uy, um, ud] = String(u).split('-').map(Number); if (uy === y && um === m && ud >= d && ud <= last) { const w = new Date(Date.UTC(y, m - 1, ud)).getUTCDay(); if (w >= 1 && w <= 6) n = Math.max(0, n - 1); } }
  return n;
}
const driverOf = (t, assign) => assign?.[t.id] ?? t.autista ?? null;
/** Economia per autista: maturato (viaggi completati + maturato LTS dichiarato in `mtd`), previsto (già programmati non completati), giornate, medie e fabbisogno. Tariffe mancanti: contate, mai stimate. */
export function economia({ drivers, trips, assign = {}, cfg, oggi }) {
  const T = targets(cfg), mese = ym(oggi), [y, m, d0] = oggi.split('-').map(Number), settimane = Math.max(1, Math.ceil(d0 / 7));
  return drivers.map(d => {
    const own = trips.filter(t => driverOf(t, assign) === d.id && ym(t.data) === mese), done = own.filter(t => t.esec === 'completato' && (!d.mtd?.al || t.data > d.mtd.al)), plan = own.filter(t => t.esec !== 'completato');
    const sum = a => a.reduce((s, t) => s + (num(+t.valore) ?? 0), 0), noRate = plan.filter(t => t.valore === null || t.valore === undefined || t.valore === '').length;
    const maturato = r2((d.mtd?.earned ?? 0) + sum(done)), previsto = r2(sum(plan)), giorni = (d.mtd?.giorni ?? 0) + new Set(done.map(t => t.data)).size, disp = giornateDisponibili(d, cfg, oggi);
    const gap = Math.max(0, r2(T.mensile - maturato - previsto));
    return { id: d.id, nome: d.nome, maturato, previsto, proiezione: r2(maturato + previsto), obiettivo: T.mensile, gap, giornateLavorate: giorni, giornateDisponibili: disp,
      mediaGiornaliera: giorni ? r2(maturato / giorni) : null, mediaSettimanale: maturato ? r2(maturato / settimane) : null, fabbisognoGiorno: disp ? r2(gap / disp) : gap > 0 ? Infinity : 0, senzaTariffa: noRate };
  });
}
/** Copie degli autisti con `mtd.earned` equivalente: il motore (needDaily) vede il fabbisogno reale gap / giornate disponibili del singolo autista. */
export function preparaAutisti(drivers, eco, cfg) {
  const R = Math.max(1, cfg.remainingDays ?? cfg.monthDays ?? 1), T = targets(cfg).mensile, by = Object.fromEntries(eco.map(e => [e.id, e]));
  return drivers.map(d => { const e = by[d.id]; if (!e) return d; const need = e.giornateDisponibili ? e.gap / e.giornateDisponibili : 0; return { ...d, mtd: { ...d.mtd, earned: T - need * R } }; });
}
const projOf = (eco, byDriver) => Object.fromEntries(byDriver.map(b => [b.driver.id, (eco.find(e => e.id === b.driver.id)?.proiezione ?? 0) + b.ev.earn]));
/** Equità: dispersione e Gini delle proiezioni mensili; scostamento medio dall'obiettivo. */
export function equita(eco, byDriver, cfg) {
  const P = Object.values(projOf(eco, byDriver)), T = targets(cfg).mensile, s = [...P].sort((a, b) => a - b), n = s.length, tot = s.reduce((a, b) => a + b, 0);
  const gini = n && tot ? s.reduce((a, x, i) => a + (2 * (i + 1) - n - 1) * x, 0) / (n * tot) : 0;
  return { dev: r2(std(P)), gini: +gini.toFixed(4), min: r2(Math.min(...P)), max: r2(Math.max(...P)), mediaProiezione: r2(mean(P)), sottoObiettivo: P.filter(x => x < T - 1e-9).length, mancanteMedio: r2(mean(P.map(x => Math.max(0, T - x)))) };
}
const costoPiano = (E, base, tg) => { const P = Object.keys(E).map(i => (base[i] ?? 0) + E[i].earn); return std(P) + Math.sqrt(mean(P.map(x => Math.max(0, tg - x) ** 2))) + 0.5 * Object.values(E).reduce((s, e) => s + e.empty / 60, 0) / Object.keys(E).length; };
/** Miglioramento a valle: (1) inserisce i viaggi non assegnati dove la sequenza resta valida con il minimo vuoto aggiunto (a parità, l'autista più lontano dall'obiettivo); (2) sposta viaggi tra autisti solo se riduce la guida a vuoto totale senza peggiorare equità/obiettivo. Ogni sequenza è riconvalidata da evaluate(); nessun dato inventato. */
export function migliora(plan, trips, drivers, env, cfg, eco, { locks = {}, passi = 3 } = {}) {
  const T = Object.fromEntries(trips.map(t => [t.id, normalizeTrip(t)])), D = Object.fromEntries(drivers.map(d => [d.id, d])), tg = targets(cfg).mensile, base = Object.fromEntries(eco.map(e => [e.id, e.proiezione]));
  const by = (a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id)), seq = {}, ev = {};
  for (const d of drivers) { const b = plan.byDriver.find(x => x.driver.id === d.id); seq[d.id] = b ? b.trips.map(t => T[t.id] ?? t) : []; ev[d.id] = b ? b.ev : evaluate(d, [], env, cfg); }
  const emp = E => Object.values(E).reduce((x, e) => x + e.empty, 0), avail = id => (eco.find(e => e.id === id)?.giornateDisponibili ?? 1) > 0; let inseriti = 0, spostati = 0;
  for (const u of plan.unassigned) {
    const t = T[u.id]; if (!t || locks[t.id] || t.merged || ['IMPOSSIBILE_DA_SOLO', 'NESSUN_MEZZO_COMPATIBILE', 'PERCORRENZA', 'PORTO_CHIUSO'].includes(u.code)) continue; let best = null;
    for (const d of drivers) { if (!compat(d, t) || !avail(d.id)) continue; const b = [...seq[d.id], t].sort(by), e = evaluate(d, b, env, cfg); if (!e.ok) continue; const add = e.empty - ev[d.id].empty, far = (base[d.id] ?? 0) + ev[d.id].earn, sc = [add, far]; if (!best || sc[0] < best.sc[0] - 1e-9 || (Math.abs(sc[0] - best.sc[0]) <= 1e-9 && sc[1] < best.sc[1])) best = { d: d.id, b, e, sc }; }
    if (best) { seq[best.d] = best.b; ev[best.d] = best.e; inseriti++; }
  }
  for (let it = 0; it < passi; it++) {
    const c0 = costoPiano(ev, base, tg), e0 = emp(ev); let found = null;
    for (const hi of Object.keys(seq)) for (const t of seq[hi]) {
      if (locks[t.id] || t.merged) continue; const a = seq[hi].filter(x => x.id !== t.id), ea = evaluate(D[hi], a, env, cfg); if (!ea.ok) continue;
      for (const lo of Object.keys(seq)) { if (lo === hi || !compat(D[lo], t) || !avail(lo)) continue; const b = [...seq[lo], t].sort(by), eb = evaluate(D[lo], b, env, cfg); if (!eb.ok) continue;
        const E1 = { ...ev, [hi]: ea, [lo]: eb }, v = e0 - emp(E1), c = costoPiano(E1, base, tg); if (v >= 1 && c <= c0 + 1e-9 && (!found || v > found.v)) found = { hi, lo, a, b, ea, eb, v }; }
    }
    if (!found) break; seq[found.hi] = found.a; seq[found.lo] = found.b; ev[found.hi] = found.ea; ev[found.lo] = found.eb; spostati++;
  }
  if (!inseriti && !spostati) return { plan, inseriti: 0, spostati: 0 };
  const asg = Object.fromEntries(Object.entries(seq).flatMap(([d, v]) => v.map(t => [t.id, d]))), p2 = planTrips(trips, drivers, env, cfg, { locks: { ...asg, ...locks } });
  const meglio = p2.unassigned.length < plan.unassigned.length || (p2.unassigned.length === plan.unassigned.length && p2.kpi.emptyMin < plan.kpi.emptyMin - 1e-9);
  return meglio ? { plan: p2, inseriti, spostati } : { plan, inseriti: 0, spostati: 0 };
}
/** Riequilibrio: sposta o scambia viaggi tra l'autista più avanti e il più indietro rispetto all'obiettivo; accettato solo se evaluate() convalida entrambe le sequenze, i non assegnati e la guida a vuoto totale non aumentano e il costo cala. */
export function riequilibra(plan, trips, drivers, env, cfg, eco, { locks = {}, iters = 40 } = {}) {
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
        const b = [...seq[lo], t].sort(by), a = seq[hi].filter(x => x.id !== t.id), eb = evaluate(D[lo], b, env, cfg); if (!eb.ok) continue;
        const ea = evaluate(D[hi], a, env, cfg); if (ea.ok) { const E1 = { ...ev, [hi]: ea, [lo]: eb }, c = cost(E1); if (emp(E1) <= cap && c < best - 1e-9 && (!found || c < found.c)) found = { hi, lo, a, b, ea, eb, c }; }
        for (const u of seq[lo]) {
          if (locks[u.id] || u.merged || (u.valore ?? 0) >= (t.valore ?? 0) || !compat(D[hi], u)) continue;
          const a2 = [...a, u].sort(by), b2 = b.filter(x => x.id !== u.id), ea2 = evaluate(D[hi], a2, env, cfg), eb2 = ea2.ok ? evaluate(D[lo], b2, env, cfg) : null; if (!ea2.ok || !eb2.ok) continue;
          const E2 = { ...ev, [hi]: ea2, [lo]: eb2 }, c = cost(E2); if (emp(E2) <= cap && c < best - 1e-9 && (!found || c < found.c)) found = { hi, lo, a: a2, b: b2, ea: ea2, eb: eb2, c };
        }
      }
    }
    if (!found) break; seq[found.hi] = found.a; seq[found.lo] = found.b; ev[found.hi] = found.ea; ev[found.lo] = found.eb; best = found.c; moved++;
  }
  if (!moved) return { plan, moved: 0 };
  const asg = Object.fromEntries(Object.entries(seq).flatMap(([d, v]) => v.map(t => [t.id, d]))), p2 = planTrips(trips, drivers, env, cfg, { locks: { ...asg, ...locks } });
  return p2.unassigned.length <= plan.unassigned.length ? { plan: p2, moved } : { plan, moved: 0 };
}
/** Avvisi: volume disponibile insufficiente per portare tutti all'obiettivo, e autisti che restano sotto. Nessun valore inventato: i viaggi senza tariffa sono contati a parte. */
export function avvisi(eco, plan, cfg) {
  const T = targets(cfg).mensile, P = projOf(eco, plan.byDriver), need = eco.reduce((s, e) => s + Math.max(0, T - e.proiezione), 0), offered = plan.byDriver.reduce((s, b) => s + b.ev.earn, 0), out = [];
  if (offered + 1e-9 < need) out.push({ code: 'VOLUME_INSUFFICIENTE', msg: `Volume programmato ${r2(offered)} € contro ${r2(need)} € necessari: l’obiettivo mensile di ${T} € non è raggiungibile per tutti (copertura ${need ? Math.round((offered / need) * 100) : 100}%).` });
  const sotto = eco.filter(e => P[e.id] < T - 1e-9).map(e => e.nome); if (sotto.length) out.push({ code: 'SOTTO_OBIETTIVO', msg: `${sotto.length} autisti restano sotto l’obiettivo mensile nella proiezione.` });
  const nr = plan.kpi.missingValue; if (nr) out.push({ code: 'TARIFFE_MANCANTI', msg: `${nr} viaggi senza tariffa: compenso non stimato.` });
  const su = eco.filter(e => !e.giornateDisponibili && e.gap > 0).map(e => e.nome); if (su.length) out.push({ code: 'NESSUNA_GIORNATA', msg: `Nessuna giornata disponibile nel mese: ${su.join(', ')}.` });
  return out;
}
/** Suggerisce autisti e combinazioni. Il piano resta una bozza: la conferma finale è dell'amministratore. */
export function suggerisci({ trips, drivers, env, cfg, assign = {}, locks = {}, oggi, tuttiViaggi }) {
  const eco = economia({ drivers, trips: tuttiViaggi ?? trips, assign, cfg, oggi }), prep = preparaAutisti(drivers, eco, cfg);
  const p0 = planTrips(trips, prep, env, cfg, { locks }), eq = riequilibra(p0, trips, prep, env, cfg, eco, { locks }), mg = migliora(eq.plan, trips, prep, env, cfg, eco, { locks }), plan = mg.plan;
  return { plan, eco, spostamenti: eq.moved, inseriti: mg.inseriti, riallocati: mg.spostati, equita: equita(eco, plan.byDriver, cfg), avvisi: avvisi(eco, plan, cfg), bozza: true };
}
/** Firma di un viaggio: ricalcolo mantiene i blocchi solo dei viaggi confermati e non modificati. */
export const firma = t => [t.data, t.ora, t.ritiro, t.destinazione, t.riconsegna, t.formato, t.compagnia, t.tipo, t.operazione, t.valore ?? '',...(t.regimePorto38?[t.regimePorto38]:[])].join('|');
export function bloccaConfermati(trips, assign, confermati = {}) {
  const out = {}; for (const t of trips) if (assign?.[t.id] && confermati[t.id] === firma(t) && t.esec !== 'completato') out[t.id] = assign[t.id]; return out;
}
export const firmeConfermate = (trips, assign) => Object.fromEntries(trips.filter(t => assign?.[t.id]).map(t => [t.id, firma(t)]));

/** Apprendimento: previsto vs effettivo dalle osservazioni reali (percorrenze e permanenze). Solo letture della memoria: non scrive né tariffe né stime. */
export function scostamenti(mem) {
  const live = k => mem?.live?.(k) ?? [], rows = [];
  const add = (grandezza, pairs) => { const v = pairs.filter(([p, a]) => p > 0 && a > 0); if (!v.length) return; const d = v.map(([p, a]) => a - p); rows.push({ grandezza, n: v.length, bias: r2(mean(d)), mae: r2(mean(d.map(Math.abs))), mape: r2(mean(v.map(([p, a]) => Math.abs(a - p) / p)) * 100), affidabilita: reliability(v.length), stimaAggiornabile: v.length >= MIN_N }); };
  add('percorrenza', live('percorrenza').filter(o => o.origine === 'reale').map(o => [+o.previsti, +o.effettivi]));
  add('permanenza', live('previsione').filter(o => o.grandezza === 'permanenza').map(o => [+o.prevista, +o.reale]));
  return rows;
}
/** Combinazioni (firma) con esito reale: affidabili solo con almeno MIN_N osservazioni. */
export function combinazioniEfficienti(mem) {
  const by = {}; for (const o of mem?.live?.('combinazione') ?? []) if (o.esito) { const x = by[o.firma] ??= { firma: o.firma, n: 0, ok: 0 }; x.n++; if (/ok|riuscit|positiv/i.test(o.esito)) x.ok++; }
  return Object.values(by).filter(x => x.n >= MIN_N).map(x => ({ ...x, tasso: +(x.ok / x.n).toFixed(2) })).sort((a, b) => b.tasso - a.tasso || b.n - a.n);
}
