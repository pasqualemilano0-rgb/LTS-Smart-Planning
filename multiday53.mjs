/** V5.3 — Multi-Day Planning & Overnight Optimization. Proposte per l'amministratore: nulla viene applicato senza conferma. Parametri di costo = ipotesi modificabili (mai presentate come dati reali); tariffa pernotto solo da LTS Registro Viaggi (sola lettura), altrimenti "non stimabile". */
import { travel, evaluate, normalizeTrip, dayIndex, parseTime } from './engine.js';
import { reuseEval, dirOf } from './flow.js';
import { verificaRientro } from './ritorno53.mjs';
import { sganciaAggancia, haSemirimorchio } from './autisti.js';

export const COSTI = { kmh: 45, consumoL100: 32, gasolio: 1.6, pedaggioKm: 0, alloggio: null, minRisparmio: 0, maxNottiSettimana: 2 };
const nz = s => String(s ?? '').trim().toUpperCase().replace(/\s+/g, ' '), r2 = x => +x.toFixed(2);
const km = (min, c) => min * c.kmh / 60, fuel = (min, c) => km(min, c) * c.consumoL100 / 100 * c.gasolio, toll = (min, c) => km(min, c) * c.pedaggioKm;
const startOf = t => { const d = dayIndex(t.data), h = parseTime(t.ora); return d == null || h == null ? null : d * 1440 + h; };
export const pernottoEuro = extras => extras?.pernotto == null ? null : extras.pernotto / 100;

/** Costo variabile di un percorso (minuti di guida) per l'azienda. */
export const costoPercorso = (min, c = COSTI) => ({ min: Math.round(min), km: r2(km(min, c)), carburante: r2(fuel(min, c)), pedaggi: r2(toll(min, c)) });

/** Opzioni per la coppia a → b (b nei giorni successivi o in coda): rientro alla base, pernotto fuori sede, prosecuzione. */
export function valutaCoppia(a, b, { driver, env, cfg, byNum = {}, carrierAllows, extras, costi = {}, notti = 0, giorniConsecutivi = 1, ridotti = 0 } = {}) {
  const c = { ...COSTI, ...costi }, ev = evaluate(driver, [normalizeTrip(a)], env, cfg), motivi = [], avvisi = [];
  const sA = startOf(a), sB = startOf(b), gap = sA == null || sB == null ? null : Math.floor(sB / 1440) - Math.floor(sA / 1440);
  if (!ev.ok || gap == null || gap < 0 || !ev.seg?.length) return { fattibile: false, motivi: ['viaggio di partenza non valutabile'] };
  for (let g = Math.floor(sA / 1440); g <= Math.floor(sB / 1440); g++) if (driver.indisponibile?.includes(new Date(g * 864e5).toISOString().slice(0, 10))) motivi.push('autista indisponibile il ' + new Date(g * 864e5).toISOString().slice(0, 10));
  if (!String(driver.targa ?? '').trim()) avvisi.push('mezzo (targa) non assegnato');
  if (haSemirimorchio(driver) && (sganciaAggancia(a) || sganciaAggancia(b))) motivi.push('autista con semirimorchio: sgancio/aggancio escluso');
  const tA = ev.seg.at(-1).to, drA = ev.drive, T = (x, y) => (x && y ? travel(env, x, y) : 0), base = driver.base;
  const cA = a.destinazione, rA = a.riconsegna || null, rB = b.ritiro || null, cB = b.destinazione;
  const st = a.container && dirOf(a) === 'import' && dirOf(b) === 'export' ? reuseEval(a, b, { byNum, carrierAllows }) : { ok: false, motivi: ['non è una coppia IMPORT → EXPORT'] };
  const ctn = byNum[a.container]; if (st.ok && ctn?.scadenzaRiconsegna && ctn.scadenzaRiconsegna.slice(0, 10) < b.data) { st.ok = false; st.motivi = [...st.motivi, 'container oltre la scadenza di riconsegna']; }
  if (b.cutoffBooking && b.cutoffBooking.slice(0, 10) < b.data) { st.ok = false; st.motivi = [...st.motivi, 'cut-off del booking superato']; }
  const s1 = rA ? T(cA, rA) : 0, s3 = T(rB ?? cB, cB), rest = cfg.dailyRest ?? 660, restRid = cfg.dailyRestReduced ?? 540, maxDr = cfg.maxDriveExt ?? 600, pern = pernottoEuro(extras), out = [];
  const sch = [['standard', { P: rA ?? cA, Q: rB ?? cB, t0: tA, dl: sB, fisso: (s1 ?? 0) + (s3 ?? 0), dr: drA }]];
  if (st.ok) sch.push(['street-turn', { P: cA, Q: cB, t0: tA - (s1 ?? 0), dl: sB + (s3 ?? 0), fisso: 0, dr: drA - (s1 ?? 0) }]);
  for (const [schema, g] of sch) {
    const conn = T(g.P, g.Q), ret = T(g.P, base), out2 = T(base, g.Q);
    if (conn == null || g.fisso == null || Number.isNaN(g.fisso)) { out.push({ schema, opzione: 'n/d', fattibile: false, motivi: ['percorrenza non definita'] }); continue; }
    const mk = (opz, conn2, arrive0, depart, guida, extra = {}) => { const why = [], need = gap === 0 ? 0 : rest, rv = verificaRientro(ev, guida, cfg, { sottrai: schema === 'street-turn' ? s1 ?? 0 : 0 }), arrive = arrive0 + rv.pause * (cfg.breakMin ?? 45); if (arrive + need > depart) why.push(`tempo insufficiente: servono ${Math.round(arrive + need - depart)} min in più`); why.push(...rv.motivi);
      return { schema, opzione: opz, ...costoPercorso(g.fisso + conn2, c), attesa: Math.max(0, Math.round(depart - arrive - need)), fattibile: !why.length, motivi: why, ...extra }; };
    if (gap === 0) { out.push(mk('prosecuzione', conn, g.t0 + conn, g.dl, conn)); continue; }
    if (ret != null && out2 != null) { const o = mk('rientro-base', ret + out2, g.t0 + ret, g.dl - out2, ret); if (!o.fattibile && ridotti < (cfg.reducedPerWeek ?? 3) && g.dr + ret <= maxDr && g.t0 + ret + restRid <= g.dl - out2) { o.fattibile = true; o.motivi = []; o.riposoRidotto = true; } out.push(o); } else out.push({ schema, opzione: 'rientro-base', fattibile: false, motivi: ['base o percorrenza non definita'] });
    const vicino = g.dr + conn <= maxDr, op = mk('pernotto', conn, vicino ? g.t0 + conn : g.t0, vicino ? g.dl : g.dl - conn, vicino ? conn : 0, { notti: 1, compensoPernotto: pern, alloggio: c.alloggio, doveDorme: vicino ? 'presso il cliente successivo' : 'dove termina il viaggio' });
    if (pern == null) { op.fattibile = false; op.motivi.push('compenso pernotto non disponibile in LTS: non stimabile'); }
    if (notti + 1 > c.maxNottiSettimana) { op.fattibile = false; op.motivi.push('troppe notti fuori sede nella settimana'); }
    if (giorniConsecutivi + gap >= 7) { op.fattibile = false; op.motivi.push('riposo settimanale da garantire'); }
    op.costoAzienda = r2(op.carburante + op.pedaggi + (pern ?? 0) + (c.alloggio ?? 0)); out.push(op);
  }
  for (const o of out) if (o.costoAzienda == null && o.carburante != null) o.costoAzienda = r2(o.carburante + o.pedaggi);
  const ok = out.filter(o => o.fattibile && !motivi.length);
  const best = ok.sort((x, y) => x.costoAzienda - y.costoAzienda || x.min - y.min)[0] ?? null;
  const rif = out.find(o => o.schema === 'standard' && o.opzione === 'rientro-base' && o.fattibile) ?? out.find(o => o.schema === 'standard' && o.fattibile) ?? null;
  const risparmio = best && rif ? r2(rif.costoAzienda - best.costoAzienda) : null;
  const vantaggioAutista = best?.opzione === 'pernotto' ? best.compensoPernotto : 0, kmRisp = best && rif ? r2(rif.km - best.km) : null;
  return { a: a.id, b: b.id, compagnia: a.compagnia, giorni: gap, autista: driver.id, fattibile: !!best, scelta: best, riferimento: rif, risparmio, kmRisparmiati: kmRisp, vantaggioAutista, streetTurn: { ammesso: st.ok, motivi: st.motivi }, opzioni: out, motivi, avvisi,
    suggerisciPernotto: !!best && best.opzione === 'pernotto' && (risparmio ?? 0) > c.minRisparmio && vantaggioAutista != null, confermaAmministratore: true, stime: 'costi stimati con parametri modificabili (km da minuti/velocità media, carburante, pedaggi 0 se non configurati)' };
}

/** Coppie candidate IMPORT→EXPORT della stessa compagnia entro 2 giorni (più continuità giorno dopo giorno dello stesso autista). Nessuna intercambiabilità presunta tra container. */
export function proposte(trips, { assign = {}, drivers = [], env, cfg, byNum = {}, carrierAllows, extras, costi, max = 80 } = {}) {
  const T = trips.filter(t => t.esec !== 'completato' && t.data && t.ora).map(t => ({ ...t })), D = Object.fromEntries(drivers.map(d => [d.id, d])), out = [], seen = new Set();
  const days = id => new Set(trips.filter(t => assign[t.id] === id).map(t => t.data));
  const per = {}; for (const t of T) { const id = assign[t.id]; if (id) (per[id] ||= []).push(t); }
  const ult = new Set(), prim = new Set(); for (const L of Object.values(per)) { const g = {}; for (const t of L) (g[t.data] ||= []).push(t); const ds = Object.keys(g).sort(); ds.forEach((d, i) => { g[d].sort((x, y) => startOf(x) - startOf(y)); ult.add(g[d].at(-1).id); prim.add(g[d][0].id); void i; }); }
  for (const a of T) for (const b of T) {
    if (a.id === b.id) continue; const sA = startOf(a), sB = startOf(b); if (sA == null || sB == null || sB <= sA || sB - sA > 3 * 1440) continue;
    const gap = Math.floor(sB / 1440) - Math.floor(sA / 1440), ie = dirOf(a) === 'import' && dirOf(b) === 'export' && nz(a.compagnia) === nz(b.compagnia), cont = assign[a.id] && assign[a.id] === assign[b.id] && gap === 1 && ult.has(a.id) && prim.has(b.id);
    if (!ie && !cont) continue; const k = a.id + '>' + b.id; if (seen.has(k)) continue; seen.add(k);
    const id = assign[a.id] ?? assign[b.id]; const d = D[id]; if (!d) { out.push({ a: a.id, b: b.id, compagnia: a.compagnia, giorni: gap, fattibile: false, motivi: ['nessun autista assegnato: assegnare prima il viaggio'], confermaAmministratore: true, streetTurn: reuseEval(a, b, { byNum, carrierAllows }) }); continue; }
    if (assign[b.id] && assign[b.id] !== id) { /* proposta di assegnare b allo stesso autista */ }
    out.push(valutaCoppia(a, b, { driver: d, env, cfg, byNum, carrierAllows, extras, costi, giorniConsecutivi: days(id).size }));
  }
  return out.sort((x, y) => (y.risparmio ?? -1) - (x.risparmio ?? -1)).slice(0, max);
}

/* ——— apprendimento dalle combinazioni realmente effettuate ——— */
export const chiaveCombo = (azienda, tipo) => `CMB:${nz(azienda)}|${tipo}`;
/** Registra un esito reale (viaggi completati): tipo = street-turn | pernotto | rientro-base | prosecuzione; risparmio stimato dal modello sulle operazioni reali. Idempotente per id. */
export function registraCombo(e, { azienda, tipo, id, risparmio, data }) {
  if (!azienda || !['street-turn', 'pernotto', 'rientro-base', 'prosecuzione', 'pernotto-anticipato', 'pernotto-successivo', 'rientro'].includes(tipo) || !id || !Number.isFinite(risparmio)) return null;
  const cur = e && !e.eliminato ? e : { k: chiaveCombo(azienda, tipo), azienda: nz(azienda), tipo, es: [] };
  if (cur.es.some(x => x.id === id)) return cur;
  return { ...cur, es: [...cur.es, { id, r: r2(risparmio), d: data }].slice(-120) };
}
/** Toglie da una combinazione appresa gli esiti che coinvolgono i viaggi indicati (annullamento/eliminazione/modifica). */
export const dimenticaCombo = (e, ids) => e && e.es?.some(x => String(x.id).split('>').some(i => ids.includes(i))) ? { ...e, es: e.es.filter(x => !String(x.id).split('>').some(i => ids.includes(i))) } : e;
export function statCombo(e) { if (!e?.es?.length) return { n: 0, stato: 'mancante' }; const v = e.es.map(x => x.r).sort((a, b) => a - b), n = v.length, med = n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2; return { n, mediana: r2(med), totale: r2(v.reduce((a, b) => a + b, 0)), affidabilita: n >= 8 ? 'alta' : n >= 4 ? 'media' : n >= 3 ? 'bassa' : 'insufficiente', stato: n >= 3 ? 'confermato' : 'stimato' }; }
/** Ordina le proposte: il risparmio appreso (mediana reale, n≥3) modula la priorità ma non rende mai fattibile ciò che non lo è. */
export function ordinaConApprendimento(props, cat) { const m = Object.fromEntries((cat ?? []).map(e => [e.k, statCombo(e)])); return [...props].sort((x, y) => w(y) - w(x)); function w(p) { if (!p.fattibile) return -1e9; const s = m[chiaveCombo(p.compagnia, p.scelta?.opzione === 'pernotto' ? 'pernotto' : p.scelta?.schema === 'street-turn' ? 'street-turn' : p.scelta?.opzione)]; return (p.risparmio ?? 0) + (s?.n >= 3 ? s.mediana * 0.25 : 0); } }

/** Selezione senza conflitti: ogni viaggio compare in una sola proposta accettabile (priorità al risparmio). */
export function abbina(props) { const usati = new Set(), out = []; for (const p of [...props].sort((x, y) => (y.risparmio ?? -1) - (x.risparmio ?? -1))) { if (!p.fattibile) { out.push(p); continue; } if (usati.has(p.a) || usati.has(p.b)) continue; usati.add(p.a); usati.add(p.b); out.push(p); } return out; }
